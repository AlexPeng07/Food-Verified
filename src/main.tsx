import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/widgets.css'
import './styles/onboarding.css'
import { installPaperPattern } from './lib/assets'
import { cleanupLegacyDemoSeed } from './lib/demoSeed'
import App from './App'

installPaperPattern()
cleanupLegacyDemoSeed()

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
