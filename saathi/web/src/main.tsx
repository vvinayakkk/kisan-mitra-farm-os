import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { installFitWords } from './lib/fitWords'
import { installTapHaptics } from './lib/haptics'
import { AppProvider } from './state'
import './styles/theme.css'
import './styles/ui.css'
import './styles/voice.css'
import './styles/desktop.css'
import './styles/farm.css'
import './styles/world.css'
import './styles/kit.css'

installTapHaptics()
installFitWords()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
)
