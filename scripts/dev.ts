import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'
import concurrently from 'concurrently'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'

// Development stays local even when .env holds production credentials.
if (existsSync('.env.local')) process.loadEnvFile('.env.local')

const secret = () => randomBytes(32).toString('base64url')
const defaults = {
  ADMIN_EMAIL: () => 'admin@leaddesk.test',
  ADMIN_PASSWORD: secret,
  CRON_SECRET: secret,
  SESSION_SECRET: secret,
}
const path = '.local/dev.env'
const saved = existsSync(path) ? parseEnv(await readFile(path, 'utf8')) : {}
const additions: string[] = []
for (const [key, generate] of Object.entries(defaults)) {
  if (process.env[key]) continue
  if (!saved[key]) {
    saved[key] = generate()
    additions.push(key + '=' + saved[key])
  }
  process.env[key] = saved[key]
}
if (additions.length) {
  await mkdir('.local', { recursive: true })
  await appendFile(path, '\n' + additions.join('\n') + '\n', { mode: 0o600 })
}
if (Object.keys(saved).length) console.log('Local credentials available in', path)

async function startLocalDatabase() {
  const dbPath = resolve('.local/mongodb')
  await mkdir(dbPath, { recursive: true })
  const mongo = await MongoMemoryReplSet.create({
    instanceOpts: [{ dbPath, port: 27019 }],
    replSet: {
      name: 'leaddesk',
      ip: '127.0.0.1',
      storageEngine: 'wiredTiger',
      spawn: { detached: true }, // Avoid a second shutdown from terminal Ctrl+C.
    },
  })
  console.log('Local MongoDB ready. Data is stored in .local/mongodb')
  return mongo
}

const uri = process.env.MONGODB_URI?.trim()
const mongo = uri ? undefined : await startLocalDatabase()
const { result } = concurrently(
  [
    {
      name: 'api',
      command: 'node --watch --import tsx server/index.ts',
      env: { NODE_ENV: 'development', MONGODB_URI: uri || mongo?.getUri('leaddesk') },
    },
    { name: 'web', command: 'vite --port 5173 --strictPort' },
    { name: 'site', command: 'vite --mode pages --port 5174 --strictPort' },
  ],
  { killOthersOn: ['failure', 'success'] },
)

try {
  await result
} catch {
  process.exitCode = 1
} finally {
  await mongo?.stop({ doCleanup: false, force: false })
}
