import { useRef, type ReactNode } from 'react'
import { ArrowRight, ArrowUp, LayoutDashboard, X } from 'lucide-react'

export function Brand() {
  return (
    <span className="brand">
      <img src="/mark.svg" width="35" height="34" alt="" />
      LeadDesk
    </span>
  )
}

export function Landing({ children }: { children: ReactNode }) {
  const form = useRef<HTMLDialogElement>(null)
  return (
    <>
      <header className="mast">
        <div className="wrap row">
          <a href="/" className="home">
            <Brand />
          </a>
          <a href="/admin" className="outline dashboard-link">
            <LayoutDashboard />
            Dashboard
          </a>
        </div>
      </header>
      <main className="showcase">
        <div className="intro wrap">
          <h1>
            Every lead in <span>one place.</span>
          </h1>
          <p>
            LeadDesk gives your sales team one inbox to capture enquiries, track follow‑ups and review daily
            reports.
          </p>
          <button className="primary" aria-haspopup="dialog" onClick={() => form.current?.showModal()}>
            Send an enquiry <ArrowRight />
          </button>
        </div>
        <picture className="product-shot">
          <source media="(max-width: 620px)" srcSet="/inbox-mobile.webp" width="1308" height="3045" />
          <img
            src="/inbox.webp"
            width="2346"
            height="1674"
            alt="LeadDesk inbox showing sample leads with their company, budget, status and time received."
            fetchPriority="high"
          />
        </picture>
      </main>
      <footer className="wrap row">
        <span>© {new Date().getFullYear()} LeadDesk</span>
        <a href="#top">
          Back to top <ArrowUp />
        </a>
      </footer>
      <dialog
        ref={form}
        className="enquiry-dialog"
        aria-label="Enquiry"
        onClick={(e) => {
          if (e.target === form.current) form.current.close()
        }}
      >
        <button
          className="square close-form"
          aria-label="Close enquiry"
          onClick={() => form.current?.close()}
        >
          <X />
        </button>
        {children}
      </dialog>
    </>
  )
}
