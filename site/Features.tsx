import { useState } from 'react'
import {
  Boxes,
  ChartColumn,
  ChevronDown,
  FileSpreadsheet,
  Landmark,
  PackageOpen,
  ReceiptText,
  ScanLine,
  HardDrive,
  ClipboardCheck,
} from 'lucide-react'

const work = [
  {
    name: 'Freelancers',
    title: 'From the first quote to the final payment',
    steps: [
      'Send an estimate for your services.',
      'Turn it into a GST invoice and record the advance.',
      'Check the balance before following up with your client.',
    ],
  },
  {
    name: 'Contractors',
    title: 'Keep track of work on site',
    steps: [
      'Quote for labour and materials.',
      'Log purchases and travel expenses on site.',
      'Set a reminder for your next client visit.',
    ],
  },
  {
    name: 'Retailers',
    title: 'Keep the queue moving',
    steps: [
      'Scan a barcode or add a one-time item.',
      'Split the payment and share the receipt.',
      'Review the day’s sales and check for low stock.',
    ],
  },
  {
    name: 'Wholesalers',
    title: 'Know what’s left to deliver',
    steps: [
      'Record a bulk order from a customer.',
      'Create a delivery challan for each shipment.',
      'Invoice delivered items and check what’s pending.',
    ],
  },
  {
    name: 'Manufacturers',
    title: 'Follow materials through production',
    steps: [
      'Record the raw materials you use.',
      'Add the finished goods to your inventory.',
      'Track transfers and stock at each location.',
    ],
  },
  {
    name: 'Pharmacies',
    title: 'Check stock by batch and expiry',
    steps: [
      'Enter batch numbers and expiry dates on purchases.',
      'Review quantities by batch.',
      'Block sales of expired batches with known expiry dates.',
    ],
  },
]

const features = [
  {
    icon: ReceiptText,
    title: 'Estimates and GST invoices',
    text: 'Quote for products or services, then turn an accepted estimate into an invoice. Add your logo, signature and a UPI QR code for unpaid bills. Save a PDF or share it on WhatsApp.',
  },
  {
    icon: FileSpreadsheet,
    title: 'GST reports and GSTR-1 preparation',
    text: 'Review GST by rate and state, check HSN and SAC codes, and share a month-end workbook with your accountant. Export supported domestic taxable sales to Excel or GST JSON. You file the return separately.',
  },
  {
    icon: Landmark,
    title: 'Payments and bank reconciliation',
    text: 'Record partial payments, track customer and supplier balances, and prepare WhatsApp reminders. Compare a bank statement with your books or paste a bank alert to review a payment before saving.',
  },
  {
    icon: ScanLine,
    title: 'Bill scanning and expenses',
    text: 'Read printed English supplier bills from photos or PDFs on your phone, even offline. Turn receipts, screenshots or pasted messages into expense entries and check the details before saving.',
  },
  {
    icon: ChartColumn,
    title: 'Cash flow, profit and loss',
    text: 'See money coming in and going out, review your balance sheet and check estimated profit by invoice, item or customer. Choose a day, month, financial year or custom period.',
  },
  {
    icon: Boxes,
    title: 'Inventory and production',
    text: 'Find low stock, trace items by serial number or batch and check expiry dates. See what moved between locations and which materials went into finished goods.',
  },
  {
    icon: PackageOpen,
    title: 'Orders, deliveries and returns',
    text: 'Track customer and purchase orders, create delivery challans and check outstanding quantities. Record a full or partial return against the original bill.',
  },
  {
    icon: ClipboardCheck,
    title: 'Repeat work and follow-ups',
    text: 'Keep leads, visits and service reminders together. Review upcoming bills or expenses on a weekly, monthly, quarterly or yearly schedule.',
  },
  {
    icon: HardDrive,
    title: 'Separate businesses and backups',
    text: 'Switch between businesses on one phone, each with its own contacts, items and accounts. Bring lists in from Excel or CSV and set up automatic encrypted backups in a folder you choose.',
  },
]

export function Features() {
  const [selected, setSelected] = useState(work[0]!)
  return (
    <section id="features" aria-labelledby="feature-title">
      <div className="wrap content">
        <div className="audience">
          <h2 id="feature-title">How do you work?</h2>
          <div className="choices" role="group" aria-label="Explore Lekha by business type">
            {work.map((item) => (
              <button key={item.name} aria-pressed={item === selected} onClick={() => setSelected(item)}>
                {item.name}
              </button>
            ))}
          </div>
          <div aria-live="polite" aria-atomic="true">
            <div className="example" key={selected.name}>
              <h3>{selected.title}</h3>
              <ol>
                {selected.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          </div>
        </div>
        <div className="features">
          {features.map(({ icon: Icon, title, text }, index) => (
            <details key={title} open={index === 0}>
              <summary>
                <Icon />
                {title}
                <ChevronDown />
              </summary>
              <p>{text}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
