import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'

// Note: StrictMode is intentionally omitted. It double-invokes effects in
// development, which would trigger Margaret's speech synthesis and the
// microphone twice per turn — confusing during a voice-driven demo.
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
)
