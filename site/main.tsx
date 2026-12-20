import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import { ArrowRight, ArrowUp, Smartphone } from 'lucide-react'
import { Features } from './Features'
import './base.css'
import { EnquiryForm } from './EnquiryForm'
import { ShopGallery } from './ShopGallery'
import './site.css'

function Header() {
  const [showLink, setShowLink] = useState(false)
  useEffect(() => {
    const hero = document.querySelector('.hero .action')
    const enquiry = document.getElementById('enquiry')
    if (!hero || !enquiry) return
    let heroVisible = true
    let formVisible = false
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === hero) heroVisible = entry.isIntersecting
          // Keep the shortcut until the visitor can see the first fields.
          else formVisible = entry.intersectionRatio >= 0.35 || entry.boundingClientRect.top < 0
        }
        setShowLink(!heroVisible && !formVisible)
      },
      { rootMargin: '-70px 0px 0px', threshold: [0, 0.35] },
    )
    observer.observe(hero)
    observer.observe(enquiry)
    return () => observer.disconnect()
  }, [])
  return (
    <header>
      <nav className="wrap" aria-label="Main navigation">
        <a className="wordmark" href="#top">
          <img src="/lekha.svg" width="46" height="46" alt="" />
          Lekha
        </a>
        <a className="action" href="#enquiry" inert={!showLink}>
          Enquire now <ArrowRight />
        </a>
      </nav>
    </header>
  )
}

function Lekha() {
  return (
    <>
      <Header />
      <main>
        <section className="hero wrap" aria-labelledby="intro">
          <div className="copy">
            <span className="platform">
              <Smartphone /> For Android 10 and above
            </span>
            <h1 id="intro">
              Your business,
              <br />
              in your{' '}
              <span className="underline">
                pocket.
                <svg viewBox="0 0 280 22" aria-hidden="true">
                  <path d="M4 17Q113 -5 268 5Q288 9 268 13Q145 7 7 21Q1 21 4 17Z" fill="currentColor" />
                </svg>
              </span>
            </h1>
            <p>
              Lekha helps freelancers and businesses across India send GST invoices, track expenses and see
              who still owes them money. It works offline too.
            </p>
            <a className="action" href="#enquiry">
              Send an enquiry <ArrowRight />
            </a>
          </div>
          <ShopGallery />
        </section>
        <Features />
        <EnquiryForm />
      </main>
      <footer className="wrap">
        <span>© {new Date().getFullYear()} Lekha</span>
        <a href="#top">
          Back to top <ArrowUp />
        </a>
      </footer>
    </>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('The page is missing its root element.')

createRoot(root).render(<Lekha />)
