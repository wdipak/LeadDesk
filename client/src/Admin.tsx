import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  LogOut,
  LockKeyhole,
  Mail,
  Inbox,
} from 'lucide-react'
import { api, get, ApiError, problem } from './api'
import { Dashboard } from './Dashboard'
import { SummaryButton } from './SummaryButton'
import { OperationsButton } from './OperationsButton'
import './admin.css'

export function Admin() {
  const [state, setState] = useState<'checking' | 'signed-in' | 'signed-out'>('checking')
  const [error, setError] = useState('')
  useEffect(() => {
    document.title = 'LeadDesk'
    const abort = new AbortController()
    get('/admin/session', abort.signal)
      .then(() => setState('signed-in'))
      .catch((e) => {
        if (abort.signal.aborted) return
        if (e.status !== 401) setError(problem(e))
        setState('signed-out')
      })
    function restore(event: PageTransitionEvent) {
      if (event.persisted) location.reload()
    }
    window.addEventListener('pageshow', restore)
    return () => {
      abort.abort()
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) setState('signed-out')
    return problem(e)
  }, [])
  async function logout() {
    try {
      await api('/admin/logout', 'POST', {})
      setState('signed-out')
      setError('')
    } catch (e) {
      setError(fail(e))
    }
  }
  if (state === 'checking')
    return (
      <main className="center">
        <LoaderCircle className="spin" aria-label="Checking whether you’re signed in" />
      </main>
    )
  const brand = (
    <a className="brand" href="/admin">
      <img src="/mark.svg" alt="" width="42" height="42" />
      LeadDesk
    </a>
  )
  const website = (
    <a
      className="quiet website"
      aria-label="Lekha website"
      title="Lekha website"
      href="https://lekha-7qd.pages.dev/"
    >
      <span>Lekha website</span> <ArrowUpRight />
    </a>
  )
  const notice = error && (
    <p className="notice" role="alert">
      {error}
    </p>
  )
  if (state === 'signed-out')
    return (
      <main className="welcome">
        <div className="landscape">{brand}</div>
        <div className="login">
          {website}
          <div className="credentials">
            {notice}
            <Login
              onSuccess={() => {
                setState('signed-in')
                setError('')
              }}
            />
          </div>
        </div>
      </main>
    )
  return (
    <Dashboard
      fail={fail}
      header={(view, clear) => (
        <>
          <header>
            <div className="wrap row masthead">
              {brand}
              <nav aria-label="Workspace">
                <a aria-current="page" href="#root" onClick={clear}>
                  <Inbox />
                  Inbox
                </a>
                <SummaryButton fail={fail} view={view} />
                <OperationsButton fail={fail} />
              </nav>
              <div className="account">
                {website}
                <button className="quiet" onClick={logout}>
                  <LogOut />
                  Sign out
                </button>
              </div>
            </div>
          </header>
          {notice}
        </>
      )}
    />
  )
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api('/login', 'POST', Object.fromEntries(new FormData(e.currentTarget)))
      onSuccess()
    } catch (e) {
      setError(problem(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <h1>Welcome back</h1>
      <p>Sign in to check your Lekha enquiries.</p>
      <label htmlFor="email">Email address</label>
      <div className="field">
        <Mail />
        <input
          type="email"
          name="email"
          id="email"
          maxLength={254}
          required
          autoComplete="username"
          placeholder="you@company.com"
        />
      </div>
      <label htmlFor="password">Password</label>
      <div className="field password">
        <LockKeyhole />
        <input
          id="password"
          type={show ? 'text' : 'password'}
          name="password"
          required
          maxLength={1024}
          autoComplete="current-password"
          placeholder="Enter your password"
        />
        <button
          type="button"
          aria-label={show ? 'Hide password' : 'Show password'}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {error && <small role="alert">{error}</small>}
      <button className="primary" disabled={busy}>
        {busy ? (
          <>
            Signing in <LoaderCircle className="spin" />
          </>
        ) : (
          <>
            Sign in <ArrowRight />
          </>
        )}
      </button>
    </form>
  )
}
