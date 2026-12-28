import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Crash } from './components/Crash'
import { installFitWords } from './lib/fitWords'
import { installTapHaptics } from './lib/haptics'
import { labelOf } from './lib/screen'
import { installTrail } from './lib/trail'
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
installTrail(labelOf)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <Crash><App /></Crash>
    </AppProvider>
  </StrictMode>,
)
