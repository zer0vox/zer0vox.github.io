// The About hero's night, drawn as SVG in the photograph's own 1600x1200
// frame. Each piece is used as a CSS background or mask with the same
// --hero-bg-pos / --hero-bg-size as the photo, so it lands on the photo to
// the pixel at any viewport size.

export const FRAME = { width: 1600, height: 1200 }

// Eye level in the photograph: the heads of the people by the hut, who stand
// on the same meadow as the camera.
export const HORIZON_Y = 1075

const svgUrl = (body) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${FRAME.width}" height="${FRAME.height}" ` +
      `viewBox="0 0 ${FRAME.width} ${FRAME.height}" preserveAspectRatio="none">${body}</svg>`
  )}")`

// A moonless sky is darkest overhead and lifts toward the horizon, where
// airglow and distant light sit.
export const NIGHT_SKY = svgUrl(
  `<linearGradient id="g" x1="0" y1="0" x2="0" y2="${HORIZON_Y}" gradientUnits="userSpaceOnUse">` +
    '<stop offset="0" stop-color="#05070e"/><stop offset=".55" stop-color="#080e1a"/><stop offset="1" stop-color="#14233a"/>' +
    `</linearGradient><rect width="${FRAME.width}" height="${FRAME.height}" fill="url(#g)"/>`
)

// Opaque over the sky, clear over the land: the ridgeline is a run of points
// from the left edge of the frame to the right, closed over the top.
export function skyMask(points) {
  const line = points.map(([x, y]) => `L${x} ${y}`).join('')
  return svgUrl(`<path d="M0 0${line}L${FRAME.width} 0Z" fill="#fff"/>`)
}

// Every star as a dot of its own size, colour and brightness.
export function starsImage(stars) {
  const dots = stars
    .map(({ x, y, r, fill, opacity }) =>
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="${fill}" fill-opacity="${opacity.toFixed(2)}"/>`
    )
    .join('')
  return svgUrl(dots)
}
