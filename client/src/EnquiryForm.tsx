import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Check, ChevronDown, LoaderCircle } from 'lucide-react'
import { z } from 'zod'
import { budgets, enquiry, type Enquiry } from '../../shared/leads'
import { api, problem } from './api'
import './enquiry.css'

export function EnquiryForm() {
  const [errors, setErrors] = useState<Partial<Record<keyof Enquiry, string[]>>>({})
  const [failure, setFailure] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const result = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (sent) result.current?.focus()
  }, [sent])
  function field(name: keyof Enquiry) {
    return {
      name,
      required: true,
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? name + '-error' : undefined,
    }
  }
  function error(name: keyof Enquiry) {
    return (
      errors[name] && (
        <small role="alert" id={name + '-error'}>
          {errors[name][0]}
        </small>
      )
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
      form.querySelector<HTMLInputElement>('[name="' + Object.keys(fields)[0] + '"]')?.focus()
      return
    }
    setErrors({})
    setSending(true)
    try {
      await api('/enquiries', 'POST', parsed.data)
      setSent(true)
    } catch (e) {
      setFailure(problem(e))
    } finally {
      setSending(false)
    }
  }
  return (
    <main className="lekha">
      <img className="shop" src="/shop.webp" width="1024" height="1024" alt="" />
      <div className="request">
        <div className="wordmark">
          <img src="/lekha.svg" width="44" height="44" alt="" />
          Lekha
        </div>
        {sent ? (
          <section className="receipt">
            <Check aria-hidden="true" />
            <h1 tabIndex={-1} ref={result}>
              Request received
            </h1>
            <p>Thanks for telling us about your business. We’ll get in touch to arrange your demo.</p>
            <button
              className="outline"
              onClick={() => {
                setSent(false)
                requestAnimationFrame(() =>
                  document.querySelector<HTMLInputElement>('.enquiry input')?.focus(),
                )
              }}
            >
              Send another request
            </button>
          </section>
        ) : (
          <>
            <h1>Request a demo</h1>
            <p>See how Lekha handles billing, stock and customer dues on your Android phone.</p>
            <form
              className="enquiry"
              onSubmit={submit}
              noValidate
              aria-label="Lekha demo request"
              onInput={(e) => {
                const name = (e.target as HTMLInputElement).name
                setErrors({ ...errors, [name]: undefined })
              }}
            >
              <label>
                Full name
                <input autoComplete="name" maxLength={100} placeholder="Your full name" {...field('name')} />
                {error('name')}
              </label>
              <label>
                Email address
                <input
                  type="email"
                  autoComplete="email"
                  maxLength={254}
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
                    maxLength={16}
                    {...field('phone')}
                  />
                </span>
                {error('phone')}
              </label>
              <label>
                Business name
                <input
                  autoComplete="organization"
                  maxLength={100}
                  placeholder="Shop or company"
                  {...field('company')}
                />
                {error('company')}
              </label>
              <label className="wide">
                Setup budget
                <span className="select">
                  <select defaultValue="" {...field('budget')}>
                    <option value="" disabled>
                      Select a budget range
                    </option>
                    {budgets.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </span>
                {error('budget')}
              </label>
              <label className="wide">
                What would you like to see?
                <textarea
                  rows={3}
                  maxLength={2000}
                  placeholder="For example, how can I track unpaid bills for regular customers?"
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
              <button className="primary wide" disabled={sending}>
                {sending ? (
                  <>
                    Sending… <LoaderCircle className="spin" />
                  </>
                ) : (
                  <>
                    Request demo <ArrowRight />
                  </>
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  )
}
