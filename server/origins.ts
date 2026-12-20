import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// Vite and Express use the same public defaults. Only these two settings are public.
const defaults = parseEnv(readFileSync('public.env', 'utf8'))

export function readOrigin(env: NodeJS.ProcessEnv, key: 'LEKHA_ORIGIN' | 'LEADDESK_ORIGIN') {
  const value = env[key] ?? defaults[key]
  const url = value && URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.href !== url.origin + '/' || url.hostname.includes('*')) {
    throw new Error('Set ' + key + ' to an HTTPS origin without a path, e.g. https://example.com')
  }
  return url.origin
}
