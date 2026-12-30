/// <reference types="vite/client" />
import './base.css'

import React from 'react'
import { createRoot } from 'react-dom/client'
import Atlas from './Atlas'

// Used only for a reader-requested refresh or explicit form submission.
// Routine reads (including following a case) use the local Pages edition.
const apiOrigin = 'https://siden-sidst-beta.doriansorian.chatgpt.site'
const root = document.getElementById('root')
if (!root) throw new Error('Siden sidst could not find its application root.')

createRoot(root).render(
  <React.StrictMode>
    <Atlas basePath={import.meta.env.BASE_URL} apiOrigin={apiOrigin} />
  </React.StrictMode>,
)
