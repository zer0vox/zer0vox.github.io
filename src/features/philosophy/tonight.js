// The eight phases in order, from a new moon round to the last sliver.
export const PHASES = [
  'New moon',
  'Waxing crescent',
  'First quarter',
  'Waxing gibbous',
  'Full moon',
  'Waning gibbous',
  'Last quarter',
  'Waning crescent',
]

/**
 * Tonight's real moon, from Astronomy Engine. `phase` is the Moon's ecliptic
 * longitude relative to the Sun's as a fraction of a turn (0 new, 0.25 first
 * quarter, 0.5 full), for drawing it as it is right now.
 *
 * The name follows the almanacs: new, first quarter, full and last quarter are
 * instants, so each is named only on the local day it happens. Every other day
 * the moon is a crescent or gibbous, waxing or waning. The library is loaded on
 * demand: it is not needed for the first paint.
 */
export async function tonightsMoon(date = new Date()) {
  const { MoonPhase, SearchMoonQuarter } = await import('astronomy-engine')
  const longitude = MoonPhase(date)
  const dayStart = new Date(date)
  dayStart.setHours(0, 0, 0, 0)
  const dayEnd = new Date(dayStart)
  dayEnd.setDate(dayEnd.getDate() + 1)
  // The first principal phase from the start of today: is it before tonight ends?
  const next = SearchMoonQuarter(dayStart)
  const name = next.time.date < dayEnd ? PHASES[next.quarter * 2] : PHASES[Math.floor(longitude / 90) * 2 + 1]
  return { phase: longitude / 360, name }
}
