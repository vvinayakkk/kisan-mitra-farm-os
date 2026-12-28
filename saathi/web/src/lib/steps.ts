import type { Overlay, Place } from '../state'

export interface Step { stack: Place[]; overlay: Overlay }

/** A crop or a form is a page of its own; a tab is not. */
const key = (place: Place) => `${place.route}|${place.route === 'crops' || place.route === 'price' ? place.crop ?? '' : place.route === 'forms' ? place.view ?? '' : ''}`

/** Opening a page adds a step. Opening one that is already below goes back down to it, so Back never runs in circles. */
export function climb(stack: Place[], next: Place): Place[] {
  if (next.route === 'home') return [next]
  const at = stack.findIndex((place) => key(place) === key(next))
  return [...stack.slice(0, at < 0 ? stack.length : at), next]
}
