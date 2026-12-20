import type { ReactNode } from 'react'
import type { Status } from '../../shared/leads'
import { title } from './format'

type IconButtonProps = {
  label: string
  onClick: () => void
  disabled?: boolean
  showTooltip?: boolean
  children: ReactNode
}

export function IconButton({ label, onClick, disabled, showTooltip, children }: IconButtonProps) {
  return (
    <button
      type="button"
      className="square"
      aria-label={label}
      title={showTooltip ? label : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={'badge ' + status}>{title(status)}</span>
}
