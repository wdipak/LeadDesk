import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { z } from 'zod'
import { BudgetOptions, Select, SubmitButton } from '../shared/controls'
import { limits } from '../shared/limits'
import { enquiry, type Enquiry } from '../shared/leads'
import './enquiry.css'

type FieldName = keyof Enquiry
type FieldErrors = Partial<Record<FieldName, string[]>>

export function EnquiryForm() {
  const [errors, setErrors] = useState<FieldErrors>({})
  const [failure, setFailure] = useState('')
  const [stage, setStage] = useState<'ready' | 'sending' | 'sent' | 'again'>('ready')
  const sending = stage === 'sending'
  const result = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (stage === 'sent') result.current?.focus()
  }, [stage])

  function field(name: FieldName) {
    return {
      name,
      required: true,
      disabled: sending,
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? name + '-error' : undefined,
    }
  }

  function error(name: FieldName) {
    const message = errors[name]?.[0]
    if (!message) return null
    return (
      <small role="alert" id={name + '-error'}>
        {message}
      </small>
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const form = event.currentTarget
    const input = Object.fromEntries(new FormData(form))
    const parsed = enquiry.safeParse(input)
    setFailure('')
    if (!parsed.success) {
      const fields = z.flattenError(parsed.error).fieldErrors
      setErrors(fields)
      const firstField = Object.keys(fields)[0]
      if (firstField) {
        const input = form.elements.namedItem(firstField)
        if (input instanceof HTMLElement) input.focus()
      }
      return
    }
    setErrors({})
    setStage('sending')
    try {
      const response = await fetch(import.meta.env.ENQUIRY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify(parsed.data),
      })
      const data = await response.json()
      if (!response.ok || !data.ok) {
        setStage('ready')
        setFailure(data.error || 'Could not send your enquiry. Please try again.')
        return
      }
      setStage('sent')
    } catch {
      setStage('ready')
      setFailure('We couldn’t tell if your enquiry went through. Check your connection and try again.')
    }
  }
  return (
    <section className="request" id="enquiry" aria-label="Enquiry form">
      {stage === 'sent' ? (
        <section className="receipt">
          <Check aria-hidden="true" />
          <h2 tabIndex={-1} ref={result}>
            Enquiry received
          </h2>
          <p>Thanks for getting in touch. We’ll call or email you.</p>
          <button className="outline" onClick={() => setStage('again')}>
            Send another enquiry
          </button>
        </section>
      ) : (
        <>
          <div className="request-intro">
            <h2>Enquire about Lekha</h2>
            <p>
              What would you like help with? Tell us a little about your work and we’ll call or email you.
            </p>
            <img src="/ledger.svg" alt="" width="400" height="260" loading="lazy" />
          </div>
          <form
            className="enquiry"
            onSubmit={submit}
            noValidate
            aria-label="Lekha enquiry"
            onInput={(e) => {
              const name = (e.target as HTMLInputElement).name as FieldName
              if (errors[name]) setErrors({ ...errors, [name]: undefined })
            }}
          >
            <label>
              Full name
              <input
                autoFocus={stage === 'again'}
                autoComplete="name"
                maxLength={limits.name}
                placeholder="Your full name"
                {...field('name')}
              />
              {error('name')}
            </label>
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                maxLength={limits.email}
                placeholder="you@example.com"
                {...field('email')}
              />
              {error('email')}
            </label>
            <label>
              Phone number
              <span className="tel">
                <span>+91</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="10 digits"
                  maxLength={limits.phoneInput}
                  {...field('phone')}
                />
              </span>
              {error('phone')}
            </label>
            <label>
              Business name or your own name
              <input
                autoComplete="organization"
                maxLength={limits.name}
                placeholder="Your business or name"
                {...field('company')}
              />
              {error('company')}
            </label>
            <label className="wide">
              Setup budget
              <Select defaultValue="" {...field('budget')}>
                <option value="" disabled>
                  Select a budget range
                </option>
                <BudgetOptions />
              </Select>
              {error('budget')}
            </label>
            <label className="wide">
              Message
              <textarea
                rows={3}
                maxLength={limits.message}
                placeholder="Can I turn a quote into a GST invoice?"
                {...field('message')}
              />
              {error('message')}
            </label>
            <label hidden aria-hidden="true">
              Website
              <input autoComplete="off" tabIndex={-1} name="website" />
            </label>

            {failure && (
              <small role="alert" className="wide">
                {failure}
              </small>
            )}
            <SubmitButton wide busy={sending} label="Send enquiry" busyLabel="Sending…" />
          </form>
        </>
      )}
    </section>
  )
}
