/**
 * Margin brand mark: a page with a ruled margin line and a single highlighted stroke —
 * the note you write in the margin. Works at 16px and scales cleanly.
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="var(--ink)" />
      <path d="M11 7v18" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M15.5 11.5h8M15.5 16h6M15.5 20.5h7.5" stroke="var(--bg)" strokeWidth="2.2" strokeLinecap="round" opacity=".92" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ''}`}>
      <LogoMark />
      <span className="font-display text-[25px] leading-none tracking-[-0.01em] translate-y-[1px]">Margin</span>
    </span>
  )
}
