import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import { Admin } from './Admin'
import { EnquiryForm } from './EnquiryForm'

const admin = location.pathname.replace(/\/$/, '') === '/admin'
if (admin) document.querySelector('link[rel="icon"]')?.setAttribute('href', '/mark.svg')

createRoot(document.getElementById('root')!).render(
  <StrictMode>{admin ? <Admin /> : <EnquiryForm />}</StrictMode>,
)
