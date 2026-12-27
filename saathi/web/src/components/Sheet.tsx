import { useEffect, useId, useRef, type ReactNode } from 'react'
import { holdBack } from '../lib/sheetBack'

export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label?: string }) {
  const sheet = useRef<HTMLDivElement>(null)
  const title = useId()
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    const node = sheet.current
    node?.focus()
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current()
      if (event.key !== 'Tab' || !node) return
      const controls = [...node.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])')]
        .filter(control => control.getClientRects().length > 0)
      const first = controls[0]
      const last = controls.at(-1)
      if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    node?.addEventListener('keydown', handle)
    return () => {
      node?.removeEventListener('keydown', handle)
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [open])
  useEffect(() => (open ? holdBack(() => close.current()) : undefined), [open])
  if (!open) return null
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" ref={sheet} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={label ? title : undefined}>
        {label && <span id={title} hidden>{label}</span>}
        <div className="grab" />
        {children}
      </div>
    </>
  )
}
