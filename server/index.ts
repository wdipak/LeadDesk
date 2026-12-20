import { fileURLToPath } from 'node:url'
import { MongoClient } from 'mongodb'
import { createApp } from './app.js'
import { readConfig } from './config.js'
import { Store } from './store.js'
import { startWorker } from './delivery.js'

const {
  port,
  lekhaOrigin,
  dev,
  render,
  secure,
  mongoUri,
  adminEmail,
  sessionSecret,
  adminPassword,
  cronSecret,
  webhookUrl,
  receiverSecret,
} = readConfig(process.env)
const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 10000 })
try {
  await client.connect()
} catch {
  console.error('Could not connect to MongoDB. Check MONGODB_URI and database network access.')
  process.exit(1)
}

const db = client.db()
const topology = await db.admin().command({ hello: 1 })
if (!topology.setName && topology.msg !== 'isdbgrid') {
  throw new Error('LeadDesk requires a MongoDB replica set or sharded cluster for transactions.')
}
const store = new Store(db)
await store.init()
let worker: ReturnType<typeof startWorker> | undefined
const app = createApp({
  render,
  settings: {
    store,
    lekhaOrigin,
    secure,
    adminEmail,
    sessionSecret,
    adminPassword,
    cronSecret,
    webhookEnabled: !!webhookUrl,
    receiverSecret,
    workerState: () => worker?.state() ?? 'starting',
  },
  databaseStatus: async () => {
    try {
      await db.command({ ping: 1 }, { timeoutMS: 3000 })
      return 'connected'
    } catch {
      return 'disconnected'
    }
  },
  clientDir: dev ? undefined : fileURLToPath(new URL('../client/', import.meta.url)),
})

const server = app.listen(port, dev ? '127.0.0.1' : '0.0.0.0', () => {
  if (webhookUrl) worker = startWorker(store, webhookUrl, receiverSecret)
  console.log('LeadDesk listening on port', port)
})

function shutdown() {
  worker?.stop()
  server.close(async () => {
    await client.close()
  })
}

process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
