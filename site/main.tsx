import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Boxes,
  ChevronDown,
  FileSpreadsheet,
  ReceiptText,
  WifiOff,
} from 'lucide-react'
import '../client/src/styles.css'
import { EnquiryForm } from './EnquiryForm'
import './site.css'

const features = [
  {
    icon: ReceiptText,
    title: 'Billing at the counter',
    text: 'Pick a product or enter a one-time item. Preview the bill, record a payment and share a PDF on WhatsApp.',
  },
  {
    icon: Boxes,
    title: 'Stock and purchases',
    text: 'Keep item prices, quantities and barcodes together. Scan a supplier bill on your phone and review the items before saving.',
  },
  {
    icon: BookOpen,
    title: 'Customer balances',
    text: 'Record a part payment and see what’s still due. Open the original bill when the customer pays the rest.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Moving from Excel',
    text: 'Import your item list and customer details from Excel or CSV. Match the columns and review the rows before you bring them in.',
  },
]

function Lekha() {
  return (
    <>
      <header>
        <nav className="wrap" aria-label="Main navigation">
          <a className="wordmark" href="#top">
            <img src="/lekha.svg" width="46" height="46" alt="" />
            Lekha
          </a>
          <a className="nav-link" href="#features">
            Features
          </a>
          <a className="action" href="#enquiry">
            Enquire now <ArrowRight />
          </a>
        </nav>
      </header>
      <main>
        <section className="hero wrap" aria-labelledby="intro">
          <div className="copy">
            <h1 id="intro">
              Your shop,
              <br />
              in your pocket.
            </h1>
            <p>
              Make bills, track stock and see who owes you money. Lekha keeps your books on your Android
              phone, even when you’re offline.
            </p>
            <div className="actions">
              <a className="action" href="#enquiry">
                Send an enquiry <ArrowRight />
              </a>
              <a className="more" href="#features">
                Explore features <ArrowDown />
              </a>
            </div>
          </div>
          <figure>
            <img
              className="shop"
              src="/shop.webp"
              width="1024"
              height="1024"
              alt="Shopkeeper checking his phone at the counter beside an open ledger"
              fetchPriority="high"
            />
            <svg className="rays" viewBox="0 0 100 90" aria-hidden="true">
              <path
                d="M12 36 Q14 19 12 8 M36 49 Q52 24 63 18 M50 73 Q72 66 90 68"
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                strokeLinecap="round"
              />
            </svg>
            <figcaption>
              <WifiOff />
              Works offline
            </figcaption>
          </figure>
        </section>
        <div className="lower">
          <div className="wrap content">
            <section id="features">
              <h2>At the counter</h2>
              <p>From the first bill of the morning to the last payment of the day.</p>
              <div className="features">
                {features.map(({ icon: Icon, title, text }, i) => (
                  <details key={title} open={i === 0}>
                    <summary>
                      <Icon />
                      {title}
                      <ChevronDown />
                    </summary>
                    <p>{text}</p>
                  </details>
                ))}
              </div>
              <p className="note">Available for Android 10 and above.</p>
            </section>
            <EnquiryForm />
          </div>
        </div>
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
