// Capture beforeinstallprompt as early as possible (on the login page, before
// any React component mounts) so Android's install prompt is never lost.
let deferredEvent = null
let installed = typeof window !== 'undefined' && (
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
)
const listeners = new Set()

function notify() {
  for (const fn of listeners) fn({ event: deferredEvent, installed })
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredEvent = e
    notify()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferredEvent = null
    notify()
  })
}

export function getInstallState() {
  return { event: deferredEvent, installed }
}

export function subscribeInstall(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function triggerInstall() {
  if (!deferredEvent) return 'unavailable'
  deferredEvent.prompt()
  const { outcome } = await deferredEvent.userChoice
  if (outcome === 'accepted') deferredEvent = null
  notify()
  return outcome
}
