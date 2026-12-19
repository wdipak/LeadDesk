import '@fontsource-variable/dm-sans'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronDown, LoaderCircle, ArrowRight, Check } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { budgets, enquiry, type Enquiry } from '../../shared/leads'
import { api, problem } from './api'
import { Brand, Landing } from './Landing'
import { Admin } from './Admin'

export function App() {
  const admin = /^\/admin\/?$/.test(location.pathname)
  useEffect(() => {
    document.title = admin ? 'Dashboard · LeadDesk' : 'LeadDesk'
  }, [admin])
  return (
    <div id="top" className={admin ? 'site admin' : 'site landing'}>
      {admin ? (
        <>
          <header className="mast">
            <div className="wrap row">
              <a href="/">
                <Brand />
              </a>
              <a className="outline" href="/">
                <ArrowLeft />
                Back to home
              </a>
            </div>
          </header>
          <Admin />
        </>
      ) : (
        <Landing>
          <EnquiryForm />
        </Landing>
      )}
    </div>
  )
}

function EnquiryForm() {
  const [sent, setSent] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Enquiry>({ resolver: zodResolver(enquiry), mode: 'onTouched' })
  const result = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const dialog = result.current?.closest('dialog')
    if (!sent || !dialog) return
    result.current?.focus()
    const clearSuccess = () => setSent(false)
    dialog.addEventListener('close', clearSuccess)
    return () => dialog.removeEventListener('close', clearSuccess)
  }, [sent])
  const field = (key: keyof Enquiry) => ({
    ...register(key),
    required: true,
    'aria-invalid': !!errors[key],
    'aria-describedby': errors[key] ? key + '-error' : undefined,
  })
  const error = (key: keyof Enquiry) =>
    errors[key] && (
      <small role="alert" id={key + '-error'}>
        {errors[key].message}
      </small>
    )
  async function submit(input: Enquiry) {
    try {
      await api('/enquiries', 'POST', input)
      reset()
      setSent(true)
    } catch (e) {
      setError('root', { message: problem(e) })
    }
  }
  if (sent)
    return (
      <section className="card sent">
        <div className="seal">
          <Check size={36} />
        </div>
        <h2 ref={result} tabIndex={-1}>
          Enquiry sent!
        </h2>
        <p>Thanks for getting in touch. Our team will follow up by email or phone.</p>
        <button
          className="outline"
          onClick={() => {
            setSent(false)
            requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.enquiry input')?.focus())
          }}
        >
          Send another enquiry
        </button>
      </section>
    )
  return (
    <form className="card enquiry" onSubmit={handleSubmit(submit)} noValidate>
      <h2>Send an enquiry</h2>
      <label>
        Full name
        <input autoComplete="name" placeholder="Your name" {...field('name')} />
        {error('name')}
      </label>
      <label>
        Email address
        <input type="email" autoComplete="email" placeholder="you@company.com" {...field('email')} />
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
            placeholder="10-digit number"
            {...field('phone')}
          />
        </span>
        {error('phone')}
      </label>
      <label>
        Company
        <input autoComplete="organization" placeholder="Company name" {...field('company')} />
        {error('company')}
      </label>
      <label className="wide">
        Estimated budget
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
        Message
        <textarea rows={4} placeholder="What would you like to do with LeadDesk?" {...field('message')} />
        {error('message')}
      </label>
      <label hidden aria-hidden="true">
        Website
        <input autoComplete="off" tabIndex={-1} {...register('website')} />
      </label>
      {errors.root && (
        <small className="wide" role="alert">
          {errors.root.message}
        </small>
      )}
      <button className="primary wide" disabled={isSubmitting}>
        {isSubmitting ? (
          <>
            Sending… <LoaderCircle className="spin" />
          </>
        ) : (
          <>
            Send enquiry <ArrowRight />
          </>
        )}
      </button>
    </form>
  )
}
