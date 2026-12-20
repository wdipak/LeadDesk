import type { ComponentProps, ReactNode } from 'react'
import { ArrowRight, ChevronDown, LoaderCircle } from 'lucide-react'
import { budgets } from './leads.js'

type SubmitProps = {
  busy: boolean
  label: string
  busyLabel: string
  wide?: boolean
}

export function SubmitButton({ busy, label, busyLabel, wide }: SubmitProps) {
  return (
    <button type="submit" className={wide ? 'primary wide' : 'primary'} disabled={busy}>
      {busy ? busyLabel : label} {busy ? <LoaderCircle className="spin" /> : <ArrowRight />}
    </button>
  )
}

type SelectProps = ComponentProps<'select'> & {
  wrapperClass?: string
  icon?: ReactNode
}

export function Select({ wrapperClass, icon, ...props }: SelectProps) {
  return (
    <span className={wrapperClass ? 'select ' + wrapperClass : 'select'}>
      {icon}
      <select {...props} />
      <ChevronDown />
    </span>
  )
}

export function BudgetOptions() {
  return budgets.map((budget) => <option key={budget}>{budget}</option>)
}
