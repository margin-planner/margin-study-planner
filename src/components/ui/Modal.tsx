import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { holdBack } from '../../lib/back'
import { ease } from '../../lib/motion'
import { IconButton, cx } from '.'

/** Open dialogs, the newest last. Only that one listens to the keyboard, and the page scrolls again when all are closed. */
const stack: object[] = []
const CHOICE = '[role=radio], [role=switch], [aria-pressed]'

/** Accessible modal: focus moves in on open, Tab is trapped, Escape and backdrop close, focus returns on close. */
export function Modal({ open, onClose, title, description, children, footer, size = 'md' }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg'
}) {
  const panel = useRef<HTMLDivElement>(null), typed = useRef(false), [asking, setAsking] = useState(false)
  /** Closing by accident (outside, Escape, the cross) must not throw away what was typed. "Cancel" is a clear choice and closes at once. */
  const leave = () => { if (typed.current) { setAsking(true); return false } onClose(); return true }
  const close = useRef(leave)
  useEffect(() => { close.current = leave })
  useEffect(() => { if (open) { typed.current = false; setAsking(false) } }, [open])
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    // Not when the person was quicker and is already in another field: their typing would land in the wrong one.
    const t = setTimeout(() => { const p = panel.current; if (!p?.contains(document.activeElement)) (p?.querySelector<HTMLElement>('[data-autofocus]') ?? p?.querySelector<HTMLElement>('input, select, textarea') ?? p?.querySelector<HTMLElement>('button'))?.focus() }, 30)
    const me = {}; stack.push(me); document.body.style.overflow = 'hidden'
    const release = holdBack(() => close.current())
    const onKey = (e: KeyboardEvent) => {
      if (stack.at(-1) !== me) return
      if (e.key === 'Escape') { e.stopImmediatePropagation(); close.current() }
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(x => !x.hasAttribute('disabled'))
        if (!f.length) return
        const first = f[0], last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => { release(); clearTimeout(t); document.removeEventListener('keydown', onKey); stack.splice(stack.indexOf(me), 1); if (!stack.length) document.body.style.overflow = ''; prev?.focus?.() }
  }, [open])   // (not onClose: it changes on every render, and re-running this would steal the focus while typing)

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-6">
          <motion.div className="absolute inset-0 bg-[rgba(20,18,15,.38)] dark:bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={leave} />
          <motion.div ref={panel} role="dialog" aria-modal="true" aria-labelledby="modal-title"
            className={cx('relative w-full bg-surface border border-line shadow-lg rounded-t-[22px] sm:rounded-[20px] max-h-[92dvh] flex flex-col', size === 'sm' ? 'sm:max-w-[420px]' : size === 'lg' ? 'sm:max-w-[680px]' : 'sm:max-w-[520px]')}
            initial={{ opacity: 0, y: 24, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.99 }} transition={{ duration: 0.32, ease }}>
            <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-2">
              <div><h2 id="modal-title" className="text-[18px] font-semibold tracking-[-0.015em]">{title}</h2>{description && <p className="text-[13.5px] text-muted mt-0.5">{description}</p>}</div>
              <IconButton label="Close" size="sm" onClick={leave} className="-mr-2 -mt-1"><X size={18} /></IconButton>
            </div>
            <div className="px-6 py-3 overflow-y-auto scrollbar-thin" onInput={e => { if (!(e.target as Element).closest('form')) return; typed.current = true; if (asking) setAsking(false) }} onClickCapture={e => { if ((e.target as Element).closest(CHOICE)?.closest('form')) typed.current = true }}>{children}</div>
            {asking && <div role="alert" className="flex flex-wrap items-center gap-2 px-6 pb-5 pt-3 border-t border-line mt-2"><p className="flex-1 min-w-[160px] text-[14px] font-medium">Discard what you typed?</p><button className="h-10 px-4 rounded-[10px] text-sm font-medium hover:bg-surface-2" onClick={() => setAsking(false)}>Keep editing</button><button className="h-10 px-4 rounded-[10px] text-sm font-medium bg-danger text-white" onClick={onClose}>Discard</button></div>}
            {footer && !asking && <div className="flex flex-wrap justify-end gap-2 px-6 pb-5 pt-3 border-t border-line mt-2">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Small confirm dialog for destructive actions. */
export function Confirm({ open, onClose, onConfirm, title, body, confirmLabel = 'Delete' }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; body: string; confirmLabel?: string }) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={<><button className="h-10 px-4 rounded-[10px] text-sm font-medium hover:bg-surface-2" onClick={onClose}>Cancel</button><button data-autofocus className="h-10 px-4 rounded-[10px] text-sm font-medium bg-danger text-white" onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</button></>}>
      <p className="text-[14px] text-ink-2">{body}</p>
    </Modal>
  )
}
