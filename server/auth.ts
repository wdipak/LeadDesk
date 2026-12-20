import { createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto'
import type { RequestHandler, Router } from 'express'
import session from 'express-session'
import passport from 'passport'
import { Strategy } from 'passport-local'
import { z } from 'zod'
import { limits } from '../shared/limits.js'
import { hour, type Store } from './store.js'

export interface AuthSettings {
  store: Store
  adminEmail: string
  adminPassword: string
  sessionSecret: string
  secure: boolean
}

const credentials = z
  .object({
    email: z.string().trim().max(limits.email).email().toLowerCase(),
    password: z.string().min(1).max(limits.password),
  })
  .strict()
const maxAge = 8 * hour
const invalid = { error: 'Incorrect email or password.' }

export function registerAuthentication(
  router: Router,
  { store, adminEmail, adminPassword, sessionSecret, secure }: AuthSettings,
  clock: () => Date,
  limit: RequestHandler,
  body: RequestHandler,
) {
  const auth = new passport.Passport()
  const salt = randomBytes(16)
  const expected = scryptSync(adminPassword, salt, 64)
  auth.use(
    new Strategy({ usernameField: 'email' }, (email, password, done) => {
      scrypt(password, salt, expected.length, (error, key) => {
        if (error) return done(error)
        if (!timingSafeEqual(key, expected) || email !== adminEmail) return done(null, false)
        done(null, { email: adminEmail })
      })
    }),
  )

  // Enforce the same absolute lifetime even when requests touch the MongoDB session.
  auth.serializeUser((_user, done) =>
    done(null, { email: adminEmail, expiresAt: clock().getTime() + maxAge }),
  )
  auth.deserializeUser((record: { email: string; expiresAt: number }, done) => {
    const stillValid = record.email === adminEmail && record.expiresAt > clock().getTime()
    if (!stillValid) return done(null, false)
    done(null, { email: adminEmail })
  })

  const name = secure ? '__Host-ld' : 'ld_session'
  const cookie = { secure, httpOnly: true, sameSite: 'strict', path: '/' } as const
  // Rotating either credential invalidates previously signed session cookies.
  const secret = createHmac('sha256', sessionSecret)
    .update(JSON.stringify([adminEmail, adminPassword]))
    .digest('hex')
  router.use(
    ['/login', '/admin'],
    session({
      name,
      secret,
      store: store.sessionStore(),
      resave: false,
      saveUninitialized: false,
      cookie: { ...cookie, maxAge },
    }),
    auth.initialize(),
    auth.session(),
  )

  router.post('/login', limit, body, (req, res, next) => {
    const parsed = credentials.safeParse(req.body)
    if (!parsed.success) return res.status(401).json(invalid)
    req.body = parsed.data
    auth.authenticate('local', (err: unknown, user: Express.User | false) => {
      if (err) return next(err)
      if (!user) return res.status(401).json(invalid)
      req.logIn(user, (error) => {
        if (error) return next(error)
        res.json({ ok: true })
      })
    })(req, res, next)
  })
  router.use('/admin', (req, res, next) => {
    if (!req.isAuthenticated()) return res.status(401).json({ error: 'Please sign in again.' })
    next()
  })
  router.get('/admin/session', (_req, res) => res.json({ ok: true }))
  router.post('/admin/logout', (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error)
      res.clearCookie(name, cookie).json({ ok: true })
    })
  })
}
