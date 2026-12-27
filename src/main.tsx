import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './utils/pwaInstall'
import CustomerDisplay from './screens/CustomerDisplay'
import { isDisplayPage } from './utils/customerDisplay'
import { dropSecondTaps } from './utils/oneTap'
import { openStore } from './utils/shopStore'
import { startTheme } from './utils/theme'
import { typeOverNumbers } from './utils/typeOver'

startTheme()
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

const show = (page: React.ReactNode) => ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>{page}</React.StrictMode>)

// The screen turned to the customer only follows the till. For the rest the
// records are read first: the app starts with them on the screen
if (isDisplayPage()) show(<CustomerDisplay />)
else openStore().finally(() => show(<App />))
