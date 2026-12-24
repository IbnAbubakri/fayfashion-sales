import { useEffect, useState } from 'react'

export function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState(null)
  const [showIosHint, setShowIosHint] = useState(false)
  const [installed, setInstalled] = useState(() =>
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true),
  )

  useEffect(() => {
    if (installed) return
    const onPrompt = (e) => {
      e.preventDefault()
      setPromptEvent(e)
    }
    const onInstalled = () => {
      setInstalled(true)
      setPromptEvent(null)
      setShowIosHint(false)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [installed])

  if (installed) return null

  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent || '')
  if (!promptEvent && !isIos) return null

  const install = async () => {
    if (!promptEvent) return
    promptEvent.prompt()
    const { outcome } = await promptEvent.userChoice
    if (outcome === 'accepted') setPromptEvent(null)
  }

  return (
    <div className="install-app-wrap">
      <button className="button ghost" onClick={promptEvent ? install : () => setShowIosHint((v) => !v)}>
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        Install app
      </button>
      {showIosHint && !promptEvent && (
        <div className="install-app-hint" role="status">
          On iPhone: tap <strong>Share</strong> (bottom bar) → <strong>Add to Home Screen</strong>.
        </div>
      )}
    </div>
  )
}
