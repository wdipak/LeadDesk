import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import { createApp } from './app.js'
import { readConfig } from './config.js'
import { Store } from './store.js'
import { startWorker } from './delivery.js'

const {
  port,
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
try {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 })
} catch {
  console.error('Could not connect to MongoDB. Check MONGODB_URI and database network access.')
  process.exit(1)
}

const db = mongoose.connection.db!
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
    secure,
    adminEmail,
    sessionSecret,
    adminPassword,
    cronSecret,
    webhookEnabled: !!webhookUrl,
    receiverSecret,
    workerState: () => worker?.state() ?? 'starting',
  },
  databaseStatus: () => (mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'),
  clientDir: dev ? undefined : fileURLToPath(new URL('../client/', import.meta.url)),
})

const server = app.listen(port, dev ? '127.0.0.1' : '0.0.0.0', () => {
  if (webhookUrl) worker = startWorker(store, webhookUrl, receiverSecret)
  console.log('LeadDesk listening on port', port)
})

function shutdown() {
  worker?.stop()
  server.close(async () => {
    await mongoose.disconnect()
  })
}

process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
