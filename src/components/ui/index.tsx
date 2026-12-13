import { forwardRef, memo, useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { ease } from '../../lib/motion'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/* ---------------- Button ---------------- */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle'
type Size = 'sm' | 'md' | 'lg'
const variants: Record<Variant, string> = {
  primary: 'bg-ink text-bg hover:bg-ink-2 shadow-sm dark:bg-accent dark:text-accent-ink dark:hover:bg-accent-hover',
  secondary: 'bg-surface text-ink border border-line-strong hover:border-ink/30 shadow-xs',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  subtle: 'bg-accent-soft text-accent hover:bg-accent/15',
  danger: 'bg-danger text-white hover:opacity-90',
}
const sizes: Record<Size, string> = { sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-[9px]', md: 'h-10 px-4 text-sm gap-2 rounded-[10px]', lg: 'h-12 px-6 text-[15px] gap-2 rounded-xl' }

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: Size; icon?: ReactNode }
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'primary', size = 'md', icon, className, children, ...rest }, ref) {
  return (
    <button ref={ref} className={cx('inline-flex items-center justify-center font-medium whitespace-nowrap select-none transition-[background,color,border-color,transform,box-shadow] duration-200 ease-[var(--ease-out-expo)] active:scale-[.97] disabled:opacity-50 disabled:pointer-events-none', variants[variant], sizes[size], className)} {...rest}>
      {icon}{children}
    </button>
  )
})

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: 'sm' | 'md' }>(function IconButton({ label, size = 'md', className, children, ...rest }, ref) {
  return (
    <button ref={ref} aria-label={label} title={label} className={cx('inline-grid place-items-center rounded-[10px] text-muted hover:text-ink hover:bg-surface-2 transition-colors active:scale-95', size === 'sm' ? 'size-8' : 'size-10', className)} {...rest}>{children}</button>
  )
})

/* ---------------- Badge ---------------- */
export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'; className?: string }) {
  const tones = { neutral: 'bg-surface-2 text-ink-2', accent: 'bg-accent-soft text-accent', success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning', danger: 'bg-danger-soft text-danger' }
  return <span className={cx('inline-flex items-center gap-1 h-6 px-2 rounded-full text-[12px] font-medium whitespace-nowrap', tones[tone], className)}>{children}</span>
}

export function SubjectDot({ color, className }: { color?: string; className?: string }) {
  return <span aria-hidden className={cx('inline-block size-2.5 rounded-full flex-none', className)} style={{ background: color ?? 'var(--faint)' }} />
}

export function SampleTag() {
  return <span className="text-[10.5px] font-medium uppercase tracking-wide text-faint border border-line rounded px-1 py-px" title="Sample data — remove it in Settings">Sample</span>
}

/* ---------------- Progress ---------------- */
export const Progress = memo(function Progress({ value, color, className, label }: { value: number; color?: string; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <div className={cx('h-1.5 rounded-full bg-surface-3 overflow-hidden', className)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}>
      <motion.div className="h-full rounded-full origin-left" style={{ background: color ?? 'var(--accent)' }} initial={{ scaleX: 0 }} animate={{ scaleX: v }} transition={{ duration: 0.9, ease }} />
    </div>
  )
})

export const Ring = memo(function Ring({ value, size = 56, stroke = 6, color, children, label }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode; label?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value || 0))
  return (
    <div className="relative inline-grid place-items-center flex-none" style={{ width: size, height: size }} role="img" aria-label={label ?? `${Math.round(v * 100)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color ?? 'var(--accent)'} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v) }} transition={{ duration: 1.1, ease }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-[12px] font-semibold tabular">{children}</div>
    </div>
  )
})

/* ---------------- Segmented control with sliding indicator ---------------- */
export function Segmented<T extends string>({ value, onChange, options, size = 'md', className, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: 'sm' | 'md'; className?: string; label: string }) {
  const id = useId()
  return (
    <div role="tablist" aria-label={label} className={cx('inline-flex p-0.5 rounded-[11px] bg-surface-2 border border-line', className)}>
      {options.map(o => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cx('relative px-3 rounded-[9px] font-medium transition-colors', size === 'sm' ? 'h-7 text-[12.5px]' : 'h-8 text-[13px]', value === o.value ? 'text-ink' : 'text-muted hover:text-ink')}>
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-[9px] bg-surface shadow-sm border border-line" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

/* ---------------- Layout pieces ---------------- */
export function Card({ children, className, as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' } & Record<string, unknown>) {
  return <Tag className={cx('card', className)} {...rest}>{children}</Tag>
}

export function CardHeader({ title, action, subtitle }: { title: ReactNode; action?: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
      <div className="min-w-0"><h3 className="text-[14px] font-semibold tracking-[-0.01em]">{title}</h3>{subtitle && <p className="text-[12.5px] text-muted mt-0.5">{subtitle}</p>}</div>
      {action}
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        <h1 className="text-[28px] sm:text-[34px] leading-[1.05] tracking-[-0.025em] font-semibold">{title}</h1>
        {description && <p className="text-muted mt-1.5 text-[14.5px]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-10">
      {icon && <div className="size-11 rounded-2xl bg-surface-2 border border-line grid place-items-center text-muted mb-3">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {body && <p className="text-muted text-[13.5px] mt-1 max-w-[34ch]">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) { return <div className={cx('skeleton', className)} aria-hidden /> }

export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-4">
      <Skeleton className="h-9 w-56" /><Skeleton className="h-4 w-80" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 pt-2">{[0, 1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-36" />)}</div>
    </div>
  )
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'accent' | 'danger' | 'success' }) {
  return (
    <div className="min-w-0">
      <p className="text-[12.5px] text-muted">{label}</p>
      <p className={cx('text-[26px] leading-tight font-semibold tracking-[-0.03em] tabular mt-0.5', tone === 'accent' && 'text-accent', tone === 'danger' && 'text-danger', tone === 'success' && 'text-success')}>{value}</p>
      {hint && <p className="text-[12px] text-faint mt-0.5">{hint}</p>}
    </div>
  )
}
