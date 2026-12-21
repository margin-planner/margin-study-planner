import { useRef } from 'react'
import { ArrowUpRight, Moon, ShieldCheck, Timer, UserRoundX } from 'lucide-react'
import { navigate } from '../../lib/router'
import { cx } from '../../components/ui'
import { Eyebrow, Split, gsap, useGsap } from './motion'

/* ------------------------------------------------------------------ */
/* Benefits: circular ink mask opens, statements travel through depth  */
/* ------------------------------------------------------------------ */
const BENEFITS = [
  { icon: UserRoundX, title: 'No account needed.', body: 'Open it and start planning. Everything runs in your browser.' },
  { icon: ShieldCheck, title: 'Private by default.', body: 'Your plans stay on your device unless you choose to sign in and sync.' },
  { icon: Moon, title: 'Light and dark.', body: 'Warm paper for the daytime, a deep midnight for late sessions.' },
  { icon: Timer, title: 'Calm by design.', body: 'Motion where it helps, stillness where you work. Reduced-motion settings are respected.' },
]
export function Benefits({ motionOK }: { motionOK: boolean }) {
  const root = useRef<HTMLElement>(null)
  useGsap(() => {
    if (!motionOK) return
    const tl = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: true } })
    // The ink disc grows with a GPU transform; nothing is repainted while it expands.
    gsap.set('.b-disc', { xPercent: -50, yPercent: -50 })
    tl.fromTo('.b-disc', { scale: 0 }, { scale: 1.7, duration: 0.18, ease: 'power2.in' }, 0)
      .fromTo('.b-content', { opacity: 0 }, { opacity: 1, duration: 0.08 }, 0.08)
      .fromTo('.b-head .ch', { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, stagger: 0.004, duration: 0.08, immediateRender: false }, 0.1)
      .fromTo('.b-back', { xPercent: 10 }, { xPercent: -30, duration: 1 }, 0)
    BENEFITS.forEach((_, i) => {
      const at = 0.24 + i * 0.16
      tl.fromTo(`.b-item-${i}`, { z: -700, opacity: 0, rotateX: 30, y: 60 }, { z: 0, opacity: 1, rotateX: 0, y: 0, duration: 0.08, ease: 'power3.out', immediateRender: false }, at)
      if (i < BENEFITS.length - 1) tl.to(`.b-item-${i}`, { z: 500, opacity: 0, y: -40, duration: 0.08, ease: 'power2.in' }, at + 0.13)
    })
    tl.to('.b-content', { opacity: 0, duration: 0.05 }, 0.86)
      .to('.b-disc', { scale: 0, duration: 0.12, ease: 'power2.out' }, 0.88)
    gsap.set('.b-item', { opacity: 0 })
  }, root, [motionOK])
  return (
    <section ref={root} className="relative" style={{ height: motionOK ? '420vh' : undefined }} aria-label="Benefits">
      <div className={cx('top-0 overflow-hidden', motionOK ? 'sticky h-[100svh]' : '')}>
        {motionOK && <div className="b-disc absolute left-1/2 top-[55%] size-[100vmax] rounded-full bg-ink" aria-hidden />}
        <div className={cx('b-content relative h-full text-bg overflow-hidden', motionOK ? 'will-change-[opacity]' : 'bg-ink py-24')}>
          <div className="b-back will-change-transform absolute top-[12%] left-0 whitespace-nowrap font-display italic text-[clamp(120px,22vw,340px)] leading-none text-bg/[.04] select-none" aria-hidden>focus · calm · focus · calm</div>
          <div className="relative h-full mx-auto max-w-[1280px] px-5 sm:px-8 grid lg:grid-cols-2 gap-10 items-center">
            <div>
              <Eyebrow light>Why Margin</Eyebrow>
              <h2 className="b-head font-display text-[clamp(44px,6.4vw,96px)] leading-[0.95] tracking-[-0.02em]"><Split lines={['Built for focus,', '*not for features.*']} /></h2>
            </div>
            <div className={cx('relative', motionOK ? 'h-[280px]' : 'grid gap-8')} style={{ perspective: '1000px' }}>
              {BENEFITS.map((b, i) => (
                <div key={b.title} className={cx('b-item', `b-item-${i}`, motionOK && 'absolute inset-0 flex flex-col justify-center')}>
                  <b.icon size={34} strokeWidth={1.4} className="text-bg/70" />
                  <h3 className="mt-6 text-[clamp(32px,3.6vw,52px)] font-semibold tracking-[-0.035em] leading-[1.02]">{b.title}</h3>
                  <p className="mt-3 text-[17px] text-bg/65 max-w-[36ch] leading-relaxed">{b.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Final CTA: an ink curtain rises; the line assembles; magnetic button */
/* ------------------------------------------------------------------ */
export function FinalCta({ motionOK, children }: { motionOK: boolean; children?: React.ReactNode }) {
  const root = useRef<HTMLElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useGsap(() => {
    if (!motionOK) return
    const tl = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'top top', scrub: true } })
    tl.fromTo('.cta-curtain', { yPercent: 30 }, { yPercent: 0, duration: 1 }, 0)
      .fromTo('.cta-lip', { scaleY: 1 }, { scaleY: 0, duration: 1 }, 0)
    gsap.fromTo('.cta-line .ch', { yPercent: 120, rotateX: -90, opacity: 0 }, { yPercent: 0, rotateX: 0, opacity: 1, stagger: 0.025, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.cta-line', start: 'top 80%' } })
    gsap.fromTo('.cta-sub', { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: '.cta-line', start: 'top 70%' } })
    if (btn.current) {
      const xTo = gsap.quickTo(btn.current, 'x', { duration: 0.6, ease: 'elastic.out(1,0.4)' }), yTo = gsap.quickTo(btn.current, 'y', { duration: 0.6, ease: 'elastic.out(1,0.4)' })
      const b = btn.current
      const move = (e: PointerEvent) => { const r = b.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); if (Math.hypot(dx, dy) < 160) { xTo(dx * 0.35); yTo(dy * 0.35) } else { xTo(0); yTo(0) } }
      addEventListener('pointermove', move, { passive: true })
      return () => removeEventListener('pointermove', move)
    }
  }, root, [motionOK])
  return (
    <section ref={root} className="relative" aria-label="Get started">
      <div className="cta-curtain relative bg-ink text-bg will-change-transform">
        {motionOK && <div className="cta-lip absolute left-0 right-0 -top-[110px] h-[220px] rounded-[50%] bg-ink pointer-events-none" aria-hidden />}
        <div className="relative overflow-hidden">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 pt-32 sm:pt-44 pb-20 text-center">
          <h2 className="cta-line font-display text-[clamp(56px,11vw,190px)] leading-[0.9] tracking-[-0.03em]"><Split lines={['Start this week', '*on purpose.*']} /></h2>
          <p className="cta-sub mt-8 text-[18px] text-bg/70 max-w-[42ch] mx-auto">Open the planner, look around the demo term, then make it yours.</p>
          <button ref={btn} onClick={() => navigate('overview')} className="cta-sub mt-12 inline-flex items-center gap-3 h-16 px-9 rounded-full bg-bg text-ink text-[17px] font-semibold hover:bg-accent hover:text-white transition-colors">
            Open the planner <ArrowUpRight size={20} />
          </button>
        </div>
        {children}
        </div>
      </div>
    </section>
  )
}
