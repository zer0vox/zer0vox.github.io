// The black hole's shaders, prepared at build time by @vgpu/wgsl's Vite
// plugin (see vite.config.js): each import is a reflected ShaderSource, so the
// browser never ships the WGSL parser. The headless render prepares the same
// files itself (scripts/render-blackhole.mjs).

import bake from './shaders/bake.wgsl'
import refine from './shaders/refine.wgsl'
import sky from './shaders/sky.wgsl'
import shade from './shaders/shade.wgsl'
import bloomDown from './shaders/bloomDown.wgsl'
import bloomUp from './shaders/bloomUp.wgsl'
import composite from './shaders/composite.wgsl'

export const shaders = { bake, refine, sky, shade, bloomDown, bloomUp, composite }
