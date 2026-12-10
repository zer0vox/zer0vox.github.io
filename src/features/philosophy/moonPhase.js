// `phase` runs 0 to 1 around one cycle: 0 a new moon, 0.25 first quarter, 0.5
// full, 0.75 last quarter. Kept apart from Moon.jsx so that file only exports
// a component.

/** How much of the disc is lit, 0 to 1, for the glow around it. */
export const lit = (phase) => (1 - Math.cos(2 * Math.PI * phase)) / 2
