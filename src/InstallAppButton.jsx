import { useEffect, useState } from 'react'
import { getInstallState, subscribeInstall, triggerInstall } from './installPrompt.js'

const IS_IOS = typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent || '')
    || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1))

export function InstallAppButton() {
  const [state, setState] = useState(getInstallState)
  const [showHint, setShowHint] = useState(false)

  useEffect(() => subscribeInstall(setState), [])

  if (state.installed) return null

  const install = async () => {
    if (state.event) {
      const outcome = await triggerInstall()
      if (outcome !== 'accepted') setShowHint(true)
    } else {
      setShowHint((v) => !v)
    }
  }

  return (
    <div className="install-app-wrap">
      <button className="button ghost" onClick={install}>
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        Install app
      </button>
      {showHint && (
        <div className="install-app-hint" role="status">
          {IS_IOS ? (
            <>On iPhone/iPad: tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.</>
          ) : (
            <>In your browser menu (⋮) tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</>
          )}
        </div>
      )}
    </div>
  )
}
