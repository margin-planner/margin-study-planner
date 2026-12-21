import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowRight, MousePointer2, Pause, Play } from 'lucide-react'
import { navigate } from '../../lib/router'
import { Button, cx } from '../../components/ui'
import { useMediaQuery } from '../../lib/hooks'
import { HeroFallback } from './hero/HeroFallback'
import { Split, gsap, scrollToSection, setLandingMotion, supportsWebGL, useGsap } from './motion'

const HeroScene = lazy(() => import('./hero/HeroScene'))
const FALLBACK_BOX = 'absolute inset-x-0 top-[10%] h-[52%]'

const STATES = [
  { cls: 'h2', lines: ['Every deadline,', '*arranged.*'], cap: 'Tasks become time blocks that settle into your week.' },
  { cls: 'h3', lines: ['Every hour,', 'accounted *for.*'], cap: 'Focus sessions log themselves against each subject.' },
]

/** Pinned three-act hero: the 3D desk plays while three headline states hand over. */
export function Hero({ motionOK }: { motionOK: boolean }) {
  const root = useRef<HTMLElement>(null)
  const progress = useRef(0)
  const pointer = useRef<{ x: number; y: number; active?: boolean }>({ x: 0, y: 0, active: false })
  const press = useRef({ down: false, t: 0 })
  const [webgl] = useState(() => matchMedia('(min-width: 768px)').matches && supportsWebGL())
  const lite = useMediaQuery('(max-width: 767px)')
  const [sceneReady, setSceneReady] = useState(false)
  const [calm, setCalm] = useState(false)
  // The 3D scene is decoration (900 kB): phones, data-saver and weak devices keep the drawn desk, others get it once the page is idle.
  const able = !lite && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData && (navigator.hardwareConcurrency ?? 4) >= 4
  const use3D = able && calm && webgl && motionOK
  useEffect(() => {
    if (!able || !motionOK) return
    let idle = 0
    const wait = () => { idle = window.setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(() => setCalm(true), { timeout: 2000 }) : setCalm(true)), 600) }
    if (document.readyState === 'complete') wait(); else addEventListener('load', wait, { once: true })
    return () => { clearTimeout(idle); removeEventListener('load', wait) }
  }, [able, motionOK])

  useEffect(() => {
    const move = (e: PointerEvent) => { pointer.current.x = (e.clientX / innerWidth) * 2 - 1; pointer.current.y = -((e.clientY / innerHeight) * 2 - 1); pointer.current.active = true }
    const up = () => { press.current.down = false }
    addEventListener('pointermove', move, { passive: true })
    addEventListener('pointerup', up); addEventListener('pointercancel', up)
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
  }, [])

  useGsap(() => {
    if (!motionOK) return
    // Intro: characters rise from behind their line masks with a 3D tilt.
    const intro = gsap.timeline()
      .fromTo('.h1 .ch', { yPercent: 115, rotateX: -80, opacity: 0 }, { yPercent: 0, rotateX: 0, opacity: 1, duration: 1.2, ease: 'expo.out', stagger: 0.022 }, 0.15)
      .fromTo('.h-fade', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1, ease: 'expo.out', stagger: 0.08 }, 0.75)
      .fromTo('.h-scene', { opacity: 0 }, { opacity: 1, duration: 1.4, ease: 'power2.out' }, 0.1)
    gsap.set('.h2 .ch, .h3 .ch', { yPercent: 115, rotateX: -80, opacity: 0 })
    // Scroll choreography (fractions of the hero's scroll). Each headline fully leaves before the next
    // arrives, and the first state holds for a short scroll so it takes a little effort to begin.
    const HOLD = 0.14
    const out = { yPercent: -115, rotateX: 80, opacity: 0, stagger: { amount: 0.04 }, duration: 0.06, ease: 'power2.in', immediateRender: false }
    const inn = (sel: string, at: number, tl: gsap.core.Timeline) => tl.fromTo(sel, { yPercent: 115, rotateX: -80, opacity: 0 }, { yPercent: 0, rotateX: 0, opacity: 1, stagger: { amount: 0.04 }, duration: 0.06, ease: 'power3.out', immediateRender: false }, at)
    // Captions and whole headline groups are shown/hidden straight from the scroll position on every update,
    // never by reversible tweens, so scrolling back up can't leave a stale caption or headline on screen.
    const q = (sel: string) => root.current!.querySelector<HTMLElement>(sel)!
    const g1 = q('.h1'), g2 = q('.h2-wrap'), g3 = q('.h3-wrap'), cap2 = q('.h2-cap'), cap3 = q('.h3-cap')
    const ramp = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)))
    const applyStates = (p: number) => {
      gsap.set(g1, { autoAlpha: p < 0.25 ? 1 : 0 })                 // act 1 only
      gsap.set(g2, { autoAlpha: p > 0.25 && p < 0.67 ? 1 : 0 })     // act 2 only
      gsap.set(g3, { autoAlpha: p > 0.67 ? 1 : 0 })                 // act 3 only
      const c2 = ramp(p, 0.33, 0.39) * (1 - ramp(p, 0.54, 0.58)), c3 = ramp(p, 0.75, 0.81)
      gsap.set(cap2, { autoAlpha: c2, y: (1 - ramp(p, 0.33, 0.39)) * 18 })
      gsap.set(cap3, { autoAlpha: c3, y: (1 - c3) * 18 })
    }
    applyStates(0)
    const tl = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: true, onRefresh: s => applyStates(s.progress), onUpdate: s => {
      progress.current = s.progress
      applyStates(s.progress)
      // If the visitor scrolls before the intro has finished, finish it now and redraw the scroll state,
      // otherwise the intro would keep pulling the first headline back in.
      if (s.progress > 0 && intro.progress() < 1) { intro.progress(1).kill(); gsap.delayedCall(0, () => { const p = tl.progress(); tl.progress(0, true).progress(p) }) }
    } } })
    // act 1 → 2
    tl.fromTo('.h1 .ch', { yPercent: 0, rotateX: 0, opacity: 1 }, out, HOLD)                       // 0.14 – 0.24
      .to('.h-fade', { autoAlpha: 0, y: -24, duration: 0.06, immediateRender: false }, HOLD)        // 0.14 – 0.20
    inn('.h2 .ch', 0.26, tl)                                                                       // 0.26 – 0.36
    // act 2 → 3
    tl.to('.h2 .ch', out, 0.56)                                                                    // 0.56 – 0.66
    inn('.h3 .ch', 0.68, tl)                                                                       // 0.68 – 0.78
    tl.fromTo('.h-bar', { scaleX: 0 }, { scaleX: 1, duration: 1 }, 0)
      .to('.h-act-1', { color: 'var(--faint)', duration: 0.02 }, 0.25).to('.h-act-2', { color: 'var(--ink)', duration: 0.02 }, 0.25)
      .to('.h-act-2', { color: 'var(--faint)', duration: 0.02 }, 0.67).to('.h-act-3', { color: 'var(--ink)', duration: 0.02 }, 0.67)
      .to('.h-scene', { yPercent: -6, duration: 0.2 }, 0.8)
  }, root, [motionOK])

  const HEAD = 'font-display text-[clamp(46px,min(8.4vw,14svh),156px)] leading-[0.9] tracking-[-0.03em]'
  return (
    <section ref={root} className="relative" style={{ height: motionOK ? '340vh' : undefined }} aria-label="Introduction">
      <div className={cx('top-0 h-[100svh] min-h-[620px] overflow-hidden select-none', motionOK ? 'sticky' : 'relative')}
        // press on a blob to grab it (drag + release throws it); press on empty space to burst them apart
        onPointerDown={e => { if ((e.target as HTMLElement).closest('a,button')) return; press.current = { down: true, t: performance.now() } }}>

        {/* atmosphere: soft light behind the blobs */}
        <div aria-hidden className="absolute inset-0" style={{ background: 'radial-gradient(60% 55% at 50% 40%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 70%), radial-gradient(40% 40% at 80% 85%, color-mix(in srgb, #d0652a 8%, transparent), transparent 70%)' }} />
        {/* the 3D field fills the hero; the blobs live in the middle */}
        <div className="h-scene absolute inset-0 cursor-grab active:cursor-grabbing">
          {use3D ? (
            <>
              {!sceneReady && <div className={FALLBACK_BOX}><HeroFallback still /></div>}
              <Suspense fallback={null}><HeroScene progress={progress} pointer={pointer} press={press} lite={lite} onReady={() => setSceneReady(true)} /></Suspense>
            </>
          ) : <div className={FALLBACK_BOX}><HeroFallback still={!motionOK || lite} /></div>}
        </div>
        {/* soft paper fade along the bottom so the big headline always reads cleanly over the blobs */}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[46%] pointer-events-none" style={{ background: 'linear-gradient(to top, var(--bg) 0%, color-mix(in srgb, var(--bg) 85%, transparent) 38%, color-mix(in srgb, var(--bg) 0%, transparent) 100%)' }} />

        {/* top-left badge */}
        <div className="h-fade absolute left-5 sm:left-8 lg:left-[max(2rem,calc((100vw-1440px)/2+2rem))] top-20 z-10 hidden sm:inline-flex items-center gap-2 h-8 pl-1.5 pr-3.5 rounded-full border border-line bg-surface/70 text-[13px] text-ink-2">
          <span className="h-5 px-2 rounded-full bg-accent-soft text-accent text-[11.5px] font-semibold grid place-items-center">Margin</span>The calm study planner
        </div>

        {/* bottom: huge headline (left) + short copy and buttons (right) */}
        <div className="absolute inset-x-0 bottom-0 z-10 pointer-events-none">
          <div className="mx-auto max-w-[1440px] px-5 sm:px-8 pb-20 sm:pb-16 grid lg:grid-cols-[1fr_330px] gap-6 lg:gap-10 items-end">
            <div className="relative">
              <h1 className={cx('h1', HEAD)}><Split lines={['Your semester,', 'in one *calm* place.']} /></h1>
              {motionOK && STATES.map(s => (
                <div key={s.cls} className={cx(`${s.cls}-wrap`, 'invisible absolute left-0 bottom-0 w-full')} aria-hidden>
                  <p className={cx(s.cls, HEAD)}><Split lines={s.lines} /></p>
                </div>
              ))}
            </div>
            <div className="relative lg:pb-2">
              <p className="h-fade text-[15px] text-ink-2 leading-relaxed max-w-[38ch]">Timetable, deadlines, focus sessions and goals in one planner that shows what matters today and keeps quiet about the rest.</p>
              <div className="h-fade pointer-events-auto mt-5 flex flex-wrap gap-2.5">
                <Button className="rounded-full px-5 group" onClick={() => navigate('overview')}>Open the planner <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" /></Button>
                <Button variant="secondary" className="rounded-full px-5" onClick={() => scrollToSection('story')}>How it works</Button>
              </div>
              {motionOK && STATES.map(s => <p key={s.cls} className={cx(`${s.cls}-cap`, 'invisible absolute left-0 bottom-2 text-[16px] text-ink-2 leading-relaxed max-w-[30ch]')}>{s.cap}</p>)}
            </div>
          </div>
        </div>

        {/* top-right: act indicator + interaction hint */}
        {motionOK && (
          <div className="hidden lg:flex absolute right-8 top-20 z-10 flex-col items-end gap-3" aria-hidden>
            <div className="flex gap-7 text-[12px] font-medium"><span className="h-act-1 text-ink">01 Plan</span><span className="h-act-2 text-faint">02 Arrange</span><span className="h-act-3 text-faint">03 Focus</span></div>
            <div className="relative w-full h-px bg-line-strong"><span className="h-bar absolute inset-0 bg-accent origin-left" /></div>
            {use3D && <p className="h-fade flex items-center gap-2 text-[12px] text-muted"><MousePointer2 size={12} /> Hover to pull · drag to throw · click to burst</p>}
          </div>
        )}
        {/* motion switch */}
        <button onClick={() => setLandingMotion(!motionOK)} aria-label={motionOK ? 'Reduce motion' : 'Turn animations on'}
          className="absolute left-5 sm:left-8 bottom-4 z-20 inline-flex items-center gap-2 h-8 pl-3 pr-3.5 rounded-full border border-line bg-surface text-[12px] font-medium text-ink-2 hover:text-ink hover:border-line-strong transition-colors">
          {motionOK ? <Pause size={12} /> : <Play size={12} />}{motionOK ? 'Reduce motion' : 'Turn animations on'}
        </button>
      </div>
    </section>
  )
}
