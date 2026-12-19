import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import { ArrowRight, ArrowUp } from 'lucide-react'
import { Features } from './Features'
import '../client/src/styles.css'
import { EnquiryForm } from './EnquiryForm'
import { ShopGallery } from './ShopGallery'
import './site.css'

function Header() {
  const [showLink, setShowLink] = useState(false)
  useEffect(() => {
    const hero = document.querySelector('.hero .action')!
    const enquiry = document.getElementById('enquiry')!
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
        {showLink && (
          <a className="action" href="#enquiry">
            Enquire now <ArrowRight />
          </a>
        )}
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
            <h1 id="intro">
              Your business,
              <br />
              in your pocket.
            </h1>
            <p>
              Create invoices, track expenses and prepare GST reports. Lekha is an offline Android app for
              freelancers and businesses in India.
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

createRoot(document.getElementById('root')!).render(<Lekha />)
