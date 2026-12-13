import { useSyncExternalStore } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ease } from '../../lib/motion'

interface Toast { id: number; message: string; action?: { label: string; run: () => void } }
let toasts: Toast[] = []
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(f => f())

/** Show a short message, optionally with an action such as Undo. */
export function toast(message: string, action?: Toast['action'], ms = action ? 7000 : 3500) {
  const t = { id: ++seq, message, action }
  toasts = [...toasts.slice(-2), t]; emit()
  setTimeout(() => { toasts = toasts.filter(x => x.id !== t.id); emit() }, ms)
}
const dismiss = (id: number) => { toasts = toasts.filter(x => x.id !== id); emit() }

export function Toaster() {
  const list = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb) }, () => toasts, () => toasts)
  return (
    <div className="fixed z-[90] bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 w-[min(440px,calc(100%-24px))] pointer-events-none" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {list.map(t => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }} transition={{ duration: 0.28, ease }}
            className="pointer-events-auto w-full flex items-center gap-3 pl-4 pr-2 py-2 rounded-[14px] bg-ink text-bg shadow-lg text-[13.5px]">
            <span className="flex-1">{t.message}</span>
            {t.action && <button className="h-8 px-3 rounded-[9px] font-semibold text-[13px] bg-bg/15 hover:bg-bg/25" onClick={() => { t.action!.run(); dismiss(t.id) }}>{t.action.label}</button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
