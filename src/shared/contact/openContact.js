// Opens the contact drawer from anywhere: the home finale, the closing banner
// on Philosophy and About, the menu. The drawer (ContactDrawer, mounted once
// in App) listens; callers pass the element focus should go back to.

const listeners = new Set()

/** Open the drawer. `returnFocus`: where focus goes when it closes. */
export function openContact({ returnFocus } = {}) {
  const target = returnFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
  listeners.forEach((listener) => listener(target))
}

/** For the drawer: called with the return-focus element on every open. */
export function onOpenContact(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
