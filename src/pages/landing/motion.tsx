import { useLayoutEffect, type DependencyList, type ReactNode, type RefObject } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { cx } from '../../components/ui'
import { updateSettings } from '../../state/settings'

gsap.registerPlugin(ScrollTrigger)
export { gsap, ScrollTrigger }

/** Run GSAP code scoped to a ref; everything it creates is reverted on unmount. */
export function useGsap(fn: () => void | (() => void), scope: RefObject<HTMLElement | null>, deps: DependencyList = []) {
  useLayoutEffect(() => {
    const ctx = gsap.context(fn, scope.current ?? undefined)
    return () => ctx.revert()
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
}

/** True when the device can render WebGL. */
export function supportsWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
}

/**
 * Split text into masked lines → words → characters for GSAP.
 * Screen readers get the plain text; the pieces are aria-hidden.
 * Wrap a word in *asterisks* to italicise it in the accent colour.
 */
export function Split({ lines, className, lineClass, charClass = 'ch' }: { lines: string[]; className?: string; lineClass?: string; charClass?: string }) {
  const label = lines.join(' ').replace(/\*/g, '')
  return (
    <span className={className}>
      <span className="sr-only">{label}</span>
      {lines.map((line, li) => (
        <span key={li} aria-hidden className={cx('block overflow-hidden pb-[0.12em] -mb-[0.12em]', lineClass)} style={{ perspective: '600px' }}>
          {line.split(' ').map((word, wi, arr) => {
            const em = word.startsWith('*') && word.endsWith('*'), w = word.replace(/\*/g, '')
            return (
              <span key={wi} className={cx('inline-block whitespace-nowrap', em && 'italic text-accent')}>
                {[...w].map((c, ci) => <span key={ci} className={cx('inline-block will-change-transform', charClass)} style={{ transformOrigin: '50% 100%' }}>{c}</span>)}
                {wi < arr.length - 1 && <span className="inline-block">&nbsp;</span>}
              </span>
            )
          })}
        </span>
      ))}
    </span>
  )
}

/** Words that light up one by one as you scroll (used for manifesto copy). */
export function ScrubWords({ text, className }: { text: string; className?: string }) {
  return (
    <p className={className}>
      <span className="sr-only">{text.replace(/\*/g, '')}</span>
      {text.split(' ').map((w, i) => {
        const em = w.startsWith('*'), clean = w.replace(/\*/g, '')
        return <span key={i} aria-hidden className={cx('sw inline-block mr-[0.24em]', em && 'italic font-display text-accent')} style={{ opacity: 0.14 }}>{clean}</span>
      })}
    </p>
  )
}

export function Eyebrow({ children, light }: { children: ReactNode; light?: boolean }) {
  return <p className={cx('inline-flex items-center gap-2 text-[12.5px] font-medium tracking-[0.02em] mb-5', light ? 'text-bg/70' : 'text-muted')}><span className={cx('h-px w-6', light ? 'bg-bg/40' : 'bg-accent')} />{children}</p>
}

/** Switch the landing between the full experience and a calm, still version; reloads to rebuild the scroll scenes. */
export function setLandingMotion(full: boolean) {
  updateSettings({ motion: full ? 'full' : 'reduced' })
  lenis?.scrollTo(0, { immediate: true })
  window.scrollTo(0, 0)
  window.location.reload()
}


/* ---------- smooth scrolling ----------
 * Wheel input on Windows moves the page in ~100px jumps, which reads as stutter even at 144fps.
 * Lenis glides between those steps and drives ScrollTrigger from the same GSAP clock,
 * so every scroll animation is locked to one smooth position each frame. */
let lenis: Lenis | null = null
export function startSmoothScroll() {
  if (lenis) return () => {}
  lenis = new Lenis({ lerp: 0.11, smoothWheel: true, syncTouch: false })
  lenis.on('scroll', ScrollTrigger.update)
  const tick = (time: number) => lenis?.raf(time * 1000)
  gsap.ticker.add(tick)
  gsap.ticker.lagSmoothing(0)
  return () => { gsap.ticker.remove(tick); lenis?.destroy(); lenis = null; gsap.ticker.lagSmoothing(500, 33) }
}
/** Scroll to a section id (or the top) through the smooth scroller when it's running. */
export function scrollToSection(id?: string) {
  const el = id ? document.getElementById(id) : null
  if (lenis) lenis.scrollTo(el ?? 0, { duration: 1.4 })
  else if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  else window.scrollTo({ top: 0, behavior: 'smooth' })
}
