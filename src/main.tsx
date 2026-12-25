import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './utils/pwaInstall'
import { dropSecondTaps } from './utils/oneTap'
import { openStore } from './utils/shopStore'
import { typeOverNumbers } from './utils/typeOver'

dropSecondTaps()
typeOverNumbers()

// PWA service worker — production builds only. In development it would serve
// cached code and hide your latest changes, so remove any that is left over.
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    const registerSW = () => {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((error) => console.warn('ServiceWorker registration failed:', error))
    }
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      registerSW()
    } else {
      window.addEventListener('load', registerSW)
    }
  } else {
    navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister()))
    if ('caches' in window) {
      caches.keys().then((keys) => keys.filter((k) => k.startsWith('rahim-store-pwa') || k.startsWith('haid-pwa')).forEach((k) => caches.delete(k)))
    }
  }
}

// The records are read first: the app starts with them on the screen
openStore().finally(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  ),
)
