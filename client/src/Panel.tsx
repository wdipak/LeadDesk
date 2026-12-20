import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { IconButton } from './InboxControls'

export function Panel({
  title,
  className,
  close,
  busy,
  children,
}: {
  title: string
  className: string
  close: () => void
  busy?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  async function dismiss() {
    const dialog = ref.current
    if (!dialog || busy || dialog.classList.contains('closing')) return
    dialog.classList.add('closing')
    await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished))
    if (dialog.open) close()
  }

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        void dismiss()
      }}
      onClick={(event) => {
        if (event.target === ref.current) void dismiss()
      }}
    >
      <div className={'panel ' + className}>
        <div className="row panel-heading">
          <strong>{title}</strong>
          <IconButton disabled={busy} label={'Close ' + className} onClick={dismiss}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
