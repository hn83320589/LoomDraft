import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerOffline } from './pwa/register'
import { App } from './ui/App'
import './ui/styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
registerOffline()
