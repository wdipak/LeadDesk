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

const businesses = [
  {
    name: 'Freelancers',
    title: 'From the first quote to the final payment',
    steps: [
      'Send your client an estimate for the job.',
      'Turn the estimate into a GST invoice and record any advance.',
      'Check how much your client still owes you.',
    ],
  },
  {
    name: 'Contractors',
    title: 'Keep track of work on site',
    steps: [
      'Send a quote for labour and materials.',
      'Record what you spend on supplies and travel.',
      'Set a reminder for your next client visit.',
    ],
  },
  {
    name: 'Retailers',
    title: 'Keep the queue moving',
    steps: [
      'Scan a barcode or type in an item.',
      'Split the payment and share the receipt.',
      'See what sold today and what needs restocking.',
    ],
  },
  {
    name: 'Wholesalers',
    title: 'Know what’s left to deliver',
    steps: [
      'Enter a customer’s bulk order.',
      'Make a delivery challan for each shipment.',
      'Bill for what you delivered and check what’s left to send.',
    ],
  },
  {
    name: 'Manufacturers',
    title: 'Track what you use and what you make',
    steps: [
      'Record the raw materials you use.',
      'Add the items you make to your stock.',
      'See how much stock you have at each location.',
    ],
  },
  {
    name: 'Pharmacies',
    title: 'Check medicines before you sell them',
    steps: [
      'Enter the batch number and expiry date when stock arrives.',
      'See how many packs are left in each batch.',
      'Block sales once the date you entered has passed.',
    ],
  },
]

const features = [
  {
    icon: ReceiptText,
    title: 'Estimates and GST invoices',
    text: 'Turn a quote into a bill without typing it all again. Add your logo and signature. For unpaid bills, add a UPI QR code so customers can pay. Save the invoice as a PDF or send it on WhatsApp.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Get ready for GSTR-1',
    text: 'Check GST by rate and state, along with the codes for your goods (HSN) and services (SAC). Share the monthly report with your accountant. For supported taxable sales in India, you can export an Excel or GST JSON file. You file the return separately.',
  },
  {
    icon: Landmark,
    title: 'Match payments to your bank statement',
    text: 'See who owes you money and what you owe suppliers. Record part payments and prepare WhatsApp reminders. Compare your records with your bank statement, or paste a bank alert and check the details before saving.',
  },
  {
    icon: ScanLine,
    title: 'Bill scanning and expenses',
    text: 'Take a photo of a supplier’s bill or open a PDF. Lekha can read printed bills in English, even offline. You can also add expenses from receipts, screenshots or messages. Check the details before saving.',
  },
  {
    icon: ChartColumn,
    title: 'Cash flow, profit and loss',
    text: 'See what came in, what you spent and how much you earned. Check your balance sheet or see estimated profit for each invoice, item or customer. Choose any date range.',
  },
  {
    icon: Boxes,
    title: 'Stock and production',
    text: 'See what’s running low and check expiry dates. Find items by batch or serial number. Check where your stock went and which materials you used to make each product.',
  },
  {
    icon: PackageOpen,
    title: 'Orders, deliveries and returns',
    text: 'Track orders from customers and orders you placed with suppliers. Create delivery challans and see what’s left to deliver. Use the original bill to record a return, even if it’s just one item.',
  },
  {
    icon: ClipboardCheck,
    title: 'Repeat work and follow-ups',
    text: 'Keep track of enquiries, visits and service reminders. See which bills and expenses come up every week, month, quarter or year.',
  },
  {
    icon: HardDrive,
    title: 'Manage more than one business',
    text: 'Keep each business’s contacts, stock and accounts separate on the same phone. Import lists from Excel or CSV. Choose a folder and let Lekha save encrypted backups automatically.',
  },
]

export function Features() {
  const [selected, setSelected] = useState(businesses[0])
  if (!selected) return null
  return (
    <section id="features" aria-labelledby="feature-title">
      <div className="wrap content">
        <div className="audience">
          <h2 id="feature-title">How do you work?</h2>
          <div className="choices" role="group" aria-label="Explore Lekha by business type">
            {businesses.map((item) => (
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
