// The black hole's GPU work, independent of where it runs. The browser
// renderer passes in `vgpu` and shaders prepared by the Vite loader; the
// headless poster render passes `vgpu/node` and shaders it prepared itself.
//
// Per frame:      [sky] -> shade -> bloom pyramid (5 down, 4 up) -> composite
// After a bake:   bake (light paths, 4 MRT) -> refine (edge coverage)
//
// The bake is the only expensive pass, and it depends on nothing but the
// camera and the canvas size, so a still camera renders for the cost of the
// shade pass plus post. The sky pass (stars and photon ring) runs only when
// what it draws changed: the scene's yaw, the ring's fade, the star gain, or
// the paths.

import { createNoiseSampler, createNoiseVolume } from './noiseVolume.js'

const GBUFFER = ['rg32float', 'rg32float', 'rg32float', 'rgba16float']
const REFINE = ['rgba8unorm', 'rgba16float', 'rgba16float']
const HDR = 'rgba16float'
const BLOOM_LEVELS = 5

/**
 * @param {typeof import('vgpu')} vgpu
 * @param {import('vgpu').Gpu} gpu
 * @param {Record<string, unknown>} shaders prepared ShaderSources by name
 */
export function createPipeline(vgpu, gpu, shaders) {
  const linear = vgpu.sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  })
  const noise = createNoiseVolume(vgpu, gpu)
  const noiseSampler = createNoiseSampler(vgpu, gpu)

  const fx = {
    bake: vgpu.effect(gpu, shaders.bake, { label: 'blackhole-bake' }),
    refine: vgpu.effect(gpu, shaders.refine, { label: 'blackhole-refine' }),
    sky: vgpu.effect(gpu, shaders.sky, { label: 'blackhole-sky' }),
    shade: vgpu.effect(gpu, shaders.shade, { label: 'blackhole-shade' }),
    down: Array.from({ length: BLOOM_LEVELS }, (_, i) =>
      vgpu.effect(gpu, shaders.bloomDown, { label: `blackhole-down-${i}` }),
    ),
    up: Array.from({ length: BLOOM_LEVELS - 1 }, (_, i) =>
      vgpu.effect(gpu, shaders.bloomUp, { label: `blackhole-up-${i}` }),
    ),
    composite: vgpu.effect(gpu, shaders.composite, { label: 'blackhole-composite' }),
  }

  let targets = null
  let frameIndex = 0
  // What the cached sky was drawn with; null forces a redraw.
  let skyKey = null
  let lookNow = null
  // The sky reads ignite only through smoothstep(0.1, 0.6) (sky.wgsl), so a
  // disk dimming or lighting above 0.6 keeps the cached sky.
  const skyKeyOf = (look) =>
    `${look.yaw}|${Math.min(Math.max(look.ignite, 0.1), 0.6)}|${look.ringHold}|${look.stars}|${look.ring}|${look.doppler}|${look.spin}`

  function createTargets(size) {
    const full = [Math.max(1, Math.floor(size[0])), Math.max(1, Math.floor(size[1]))]
    const made = []
    const own = (t) => {
      made.push(t)
      return t
    }
    try {
      const gbuffer = own(
        vgpu.target(gpu, { size: full, colors: GBUFFER.map((format) => ({ format })), label: 'blackhole-gbuffer' }),
      )
      // Refine's outputs: edge coverage, then per-crossing footprints and
      // slant/shift (see refine.wgsl).
      const cover = own(
        vgpu.target(gpu, { size: full, colors: REFINE.map((format) => ({ format })), label: 'blackhole-refine' }),
      )
      const sky = own(vgpu.target(gpu, { size: full, format: HDR, label: 'blackhole-sky' }))
      const scene = own(vgpu.target(gpu, { size: full, format: HDR, label: 'blackhole-scene' }))
      const down = []
      const up = []
      let level = full
      for (let i = 0; i < BLOOM_LEVELS; i++) {
        level = [Math.max(1, level[0] >> 1), Math.max(1, level[1] >> 1)]
        down.push(own(vgpu.target(gpu, { size: level, format: HDR, label: `blackhole-down-${i}` })))
        if (i < BLOOM_LEVELS - 1) {
          up.push(own(vgpu.target(gpu, { size: level, format: HDR, label: `blackhole-up-${i}` })))
        }
      }
      return { size: full, gbuffer, cover, sky, scene, down, up, all: made }
    } catch (error) {
      for (const t of made) t.destroy?.()
      throw error
    }
  }

  function bindTargets(t) {
    const [hit0, hit1, sky, dirs] = t.gbuffer.colors
    const [cover, foot, light] = t.cover.colors
    fx.refine.set({ gHit0: hit0, gHit1: hit1, gSky: sky, gDirs: dirs })
    fx.sky.set({ gSky: sky, gCover: cover })
    fx.shade.set({
      gHit0: hit0,
      gHit1: hit1,
      gCover: cover,
      gFoot: foot,
      gLight: light,
      noiseTex: noise,
      noiseSampler,
      skyTex: t.sky.color,
    })

    // down[0] reads the scene; down[i] reads down[i - 1].
    fx.down.forEach((effect, i) => {
      const source = i === 0 ? t.scene : t.down[i - 1]
      effect.set({ source: source.color, linearSampler: linear })
    })
    // up[i] widens the level below it and adds onto down[i]. The deepest
    // up reads the last down level; the rest read the up level beneath.
    fx.up.forEach((effect, i) => {
      const deepest = i === BLOOM_LEVELS - 2
      const source = deepest ? t.down[i + 1] : t.up[i + 1]
      effect.set({ source: source.color, base: t.down[i].color, linearSampler: linear })
    })
    fx.composite.set({ scene: t.scene.color, bloomTex: t.up[0].color, linearSampler: linear })
  }

  function setBloom(t, grade) {
    fx.down.forEach((effect, i) => {
      const source = i === 0 ? t.scene : t.down[i - 1]
      effect.set({
        down: {
          texel: [1 / source.size[0], 1 / source.size[1]],
          prefilter: i === 0 ? 1 : 0,
          threshold: grade.bloomThreshold,
          knee: grade.bloomKnee,
        },
      })
    })
    fx.up.forEach((effect, i) => {
      const deepest = i === BLOOM_LEVELS - 2
      const source = deepest ? t.down[i + 1] : t.up[i + 1]
      effect.set({
        up: {
          texel: [1 / source.size[0], 1 / source.size[1]],
          radius: grade.bloomRadius,
          weight: 1,
        },
      })
    })
  }

  return {
    get targets() {
      return targets
    },

    /** (Re)allocate every target at a new pixel size. Requires a re-bake. */
    resize(size, grade) {
      const next = createTargets(size)
      try {
        bindTargets(next)
        setBloom(next, grade)
      } catch (error) {
        for (const t of next.all) t.destroy?.()
        throw error
      }
      const previous = targets
      targets = next
      skyKey = null
      if (previous) for (const t of previous.all) t.destroy?.()
    },

    setView(view) {
      fx.bake.set({ view })
      fx.refine.set({ view })
      fx.sky.set({ view })
      fx.shade.set({ view })
      skyKey = null
    },

    setLook(look) {
      fx.shade.set({ look })
      fx.sky.set({ look })
      lookNow = look
    },

    setGrade(grade) {
      if (targets) setBloom(targets, grade)
      this.setGradeFrame(grade)
    },

    setGradeFrame(grade) {
      if (!targets) return
      fx.composite.set({
        grade: {
          resolution: targets.size,
          exposure: grade.exposure,
          bloom: grade.bloom / BLOOM_LEVELS,
          aberration: grade.aberration,
          vignette: grade.vignette,
          grain: grade.grain,
          saturation: grade.saturation,
          frame: frameIndex % 4096,
        },
      })
    },

    /** Compile every pipeline up front so the first visible frame has no hitch. */
    async prewarm(outputFormat) {
      if (!targets) throw new Error('blackhole: resize() before prewarm()')
      const hdr = { colors: [HDR] }
      await Promise.all([
        fx.bake.compile(targets.gbuffer),
        fx.refine.compile(targets.cover),
        fx.sky.compile(targets.sky),
        fx.shade.compile(targets.scene),
        ...fx.down.map((e) => e.compile(hdr)),
        ...fx.up.map((e) => e.compile(hdr)),
        fx.composite.compile({ colors: [outputFormat] }),
      ])
    },

    /**
     * Encode one frame into `frame`, presenting to `output`.
     *
     * `trace` re-traces every light path and `refine` re-measures the edges
     * from them; both are needed after a resize or a camera change, in that
     * order. They are separate so a caller can spread the one-off cost over
     * frames the viewer does not see, with `present: false` on all but the
     * last.
     */
    encode(frame, output, { trace = false, refine = false, present = true, timer = null } = {}) {
      if (!targets) return
      // Optional GPU timing (scripts/render-blackhole.mjs --profile).
      const span = (name) => (timer ? { timer: timer.span(name) } : null)
      if (trace) frame.pass({ target: targets.gbuffer, ...span('bake') }, fx.bake)
      if (refine) frame.pass({ target: targets.cover, ...span('refine') }, fx.refine)
      if (trace || refine) skyKey = null
      if (!present) return
      const key = lookNow ? skyKeyOf(lookNow) : null
      if (key === null || key !== skyKey) {
        frame.pass({ target: targets.sky, ...span('sky') }, fx.sky)
        skyKey = key
      }
      frame.pass({ target: targets.scene, ...span('shade') }, fx.shade)
      fx.down.forEach((effect, i) => frame.pass({ target: targets.down[i], ...span(`down${i}`) }, effect))
      for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
        frame.pass({ target: targets.up[i], ...span(`up${i}`) }, fx.up[i])
      }
      frame.pass({ target: output, ...span('composite') }, fx.composite)
      frameIndex++
    },

    destroy() {
      if (targets) for (const t of targets.all) t.destroy?.()
      targets = null
      noise.destroy?.()
    },
  }
}
