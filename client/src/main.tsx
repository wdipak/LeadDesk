import '@fontsource-variable/dm-sans'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Admin } from './Admin'

const root = document.getElementById('root')
if (!root) throw new Error('The page is missing its root element.')

createRoot(root).render(
  <StrictMode>
    <Admin />
  </StrictMode>,
)
