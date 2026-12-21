import { useRef } from 'react'
import { cx } from '../../components/ui'
import { Eyebrow, ScrubWords, gsap, useGsap } from './motion'

const C = { calc: '#3445e8', bio: '#0f8f7e', chem: '#d0652a', hist: '#b8407a', lit: '#7458e8', phys: '#2b86c9' }

/* ------------------------------------------------------------------ */
/* Manifesto: scroll-lit words + a line that unfolds in perspective     */
/* ------------------------------------------------------------------ */
export function Manifesto({ motionOK }: { motionOK: boolean }) {
  const root = useRef<HTMLElement>(null)
  useGsap(() => {
    if (!motionOK) { gsap.set('.sw', { opacity: 1 }); return }
    gsap.to('.sw', { opacity: 1, stagger: 0.05, ease: 'none', scrollTrigger: { trigger: '.sw-wrap', start: 'top 78%', end: 'bottom 55%', scrub: true } })
    gsap.fromTo('.persp-line', { rotateX: 78, z: -200, opacity: 0.2 }, { rotateX: 0, z: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: '.persp-line', start: 'top bottom', end: 'center 55%', scrub: true } })
    gsap.fromTo('.row-a', { xPercent: 0 }, { xPercent: -28, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom top', scrub: true } })
    gsap.fromTo('.row-b', { xPercent: -28 }, { xPercent: 0, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top bottom', end: 'bottom top', scrub: true } })
  }, root, [motionOK])
  return (
    <section ref={root} id="story" className="relative py-32 sm:py-48 overflow-hidden scroll-mt-16">
      <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
        <Eyebrow>The idea</Eyebrow>
        <div className="sw-wrap"><ScrubWords className="text-[clamp(28px,4.2vw,56px)] leading-[1.12] tracking-[-0.025em] font-medium" text="Every term is the same puzzle: lectures, labs, deadlines, exams and the hours in between. Margin turns the puzzle into a *plan* you can actually follow, one *calm* day at a time." /></div>
      </div>
      <div className="mt-28 sm:mt-40" style={{ perspective: '900px' }}>
        <p className="persp-line font-display text-center text-[clamp(44px,8.5vw,140px)] leading-[0.95] tracking-[-0.02em] px-4" style={{ transformOrigin: '50% 100%' }}>Time is the one thing<br /><em className="text-accent">you can’t reschedule.</em></p>
      </div>
      <div className="mt-24 space-y-2 select-none" aria-hidden>
        <div className="row-a will-change-transform flex gap-10 whitespace-nowrap font-display text-[clamp(56px,10vw,160px)] leading-none text-transparent" style={{ WebkitTextStroke: '1.2px var(--line-strong)' }}>{'Plan · Arrange · Focus · Review · Plan · Arrange · Focus · Review ·'}</div>
        <div className="row-b will-change-transform flex gap-10 whitespace-nowrap font-display italic text-[clamp(56px,10vw,160px)] leading-none text-ink/[.06]">{'Lectures · Labs · Essays · Exams · Lectures · Labs · Essays · Exams ·'}</div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* How it works: pinned horizontal journey, each panel its own motion   */
/* ------------------------------------------------------------------ */
const STEPS = [
  { key: 'capture', eyebrow: 'Capture', title: 'Get it all out of your head.', body: 'Assignments, readings, exam prep. Add them in seconds with a subject, a due date and a priority.' },
  { key: 'plan', eyebrow: 'Plan', title: 'Give every task a place in the week.', body: 'Your recurring classes form the frame. Study blocks fill the gaps, and clashes get flagged before they happen.' },
  { key: 'focus', eyebrow: 'Focus', title: 'Work in deliberate sessions.', body: 'Start a timer for a subject. It keeps running while you move around the app, and logs itself when you finish.' },
  { key: 'review', eyebrow: 'Review', title: 'See where the hours went.', body: 'Daily and weekly study time, the balance between subjects, and how reliably you finish what’s due.' },
]

export function HowItWorks({ motionOK }: { motionOK: boolean }) {
  const root = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  useGsap(() => {
    if (!motionOK || !track.current) { gsap.set('.ring-fill', { strokeDashoffset: 90 }); return }
    const t = track.current
    const cards = gsap.utils.toArray<HTMLElement>('.hw-panel', t)
    // x that puts card i in the centre of the screen (re-measured on resize)
    const centre = (i: number) => () => -(cards[i].offsetLeft + cards[i].offsetWidth / 2 - innerWidth / 2)
    // Step-through: each card glides to the centre, holds fully in view while its own animation plays, then moves on.
    const HOLD = 0.7, MOVE = 1
    const tl = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: true, invalidateOnRefresh: true } })
    tl.fromTo(t, { x: centre(0) }, { x: centre(0), duration: HOLD })
      .fromTo('.fan-card', { rotate: 0, x: 0, y: 0 }, { rotate: (i: number) => (i - 2) * 9, x: (i: number) => (i - 2) * 46, y: (i: number) => Math.abs(i - 2) * 14, stagger: 0.04, duration: HOLD * 0.8, ease: 'power2.out' }, 0)
    gsap.set(cards.slice(1), { rotateY: -16, opacity: 0.45, transformOrigin: '0% 50%' })
    const arrive: Array<(at: number) => void> = [
      () => {},
      at => { tl.fromTo('.drop-block', { y: -120, opacity: 0, rotateX: -60 }, { y: 0, opacity: 1, rotateX: 0, stagger: 0.03, duration: 0.6, ease: 'power3.out' }, at) },
      at => { tl.fromTo('.ring-fill', { strokeDashoffset: 597 }, { strokeDashoffset: 90, duration: 0.8, ease: 'power2.out' }, at) },
      at => { tl.fromTo('.grow-bar', { scaleY: 0 }, { scaleY: 1, stagger: 0.04, duration: 0.6, ease: 'power3.out' }, at) },
    ]
    for (let i = 1; i < cards.length; i++) {
      const start = tl.duration()
      tl.to(t, { x: centre(i), duration: MOVE, ease: 'power2.inOut' }, start)
        .to(cards[i], { rotateY: 0, opacity: 1, duration: MOVE * 0.9, ease: 'power2.out' }, start)
      arrive[i](start + MOVE * 0.55)
      tl.to({}, { duration: HOLD }, start + MOVE)
    }
    tl.fromTo('.hw-progress', { scaleX: 0 }, { scaleX: 1, duration: tl.duration() }, 0)
  }, root, [motionOK])

  return (
    <section ref={root} className="relative bg-bg-elev border-y border-line" style={{ height: motionOK ? '430vh' : undefined }} aria-label="How it works">
      <div className={cx('top-0 overflow-hidden flex flex-col', motionOK ? 'sticky h-[100svh]' : 'py-24')}>
        <div className="flex-none mx-auto w-full max-w-[1280px] px-5 sm:px-8 pt-20 sm:pt-24 pb-4">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="text-[clamp(28px,3.3vw,50px)] leading-[1.04] tracking-[-0.035em] font-semibold max-w-[16ch] lg:max-w-none">From a pile of tasks to a week that <span className="font-display italic font-normal text-accent">works.</span></h2>
        </div>
        <div ref={track} className={cx('flex gap-6 sm:gap-8 px-5 sm:px-[8vw]', motionOK ? 'flex-1 min-h-0 items-center py-4 will-change-transform' : 'flex-col pb-10')} style={{ perspective: '1400px' }}>
          {STEPS.map((s, i) => (
            <article key={s.key} className={cx('hw-panel relative flex-none rounded-[28px] overflow-hidden grid md:grid-cols-[1fr_1.1fr] gap-6 p-7 sm:p-10', motionOK ? 'w-[min(86vw,940px)] h-[min(100%,540px)]' : 'w-full',
              i === 1 ? 'bg-ink text-bg' : i === 2 ? 'bg-accent text-white' : 'bg-surface border border-line')}>
              <div className="flex flex-col justify-between gap-6">
                <p className={cx('text-[13px] font-semibold', i === 1 ? 'text-bg/60' : i === 2 ? 'text-white/90' : 'text-accent')}>{s.eyebrow}</p>
                <div><h3 className="font-display text-[clamp(28px,3.1vw,46px)] leading-[1] tracking-[-0.015em]">{s.title}</h3><p className={cx('mt-4 text-[15.5px] leading-relaxed max-w-[38ch]', i === 1 ? 'text-bg/70' : i === 2 ? 'text-white/80' : 'text-ink-2')}>{s.body}</p></div>
              </div>
              <div className="relative min-h-[200px] md:min-h-0 grid place-items-center" aria-hidden>
                {s.key === 'capture' && <div className="relative w-[260px] h-[200px]">{[['Problem set 7', C.calc], ['Lab report', C.bio], ['Read ch. 12', C.chem], ['Essay outline', C.hist], ['Journal', C.lit]].map(([t, c], j) => (
                  <div key={t} className="fan-card absolute left-[20px] top-[40px] w-[220px] h-[120px] rounded-[16px] bg-bg border border-line shadow-md p-4" style={{ transformOrigin: '50% 140%', zIndex: j }}>
                    <div className="h-1.5 w-10 rounded-full" style={{ background: c }} /><p className="mt-3 text-[15px] font-semibold text-ink">{t}</p><p className="text-[12px] text-muted mt-1">Due {['tomorrow', 'today', 'Thu', 'Sat', 'Mon'][j]}</p>
                  </div>))}</div>}
                {s.key === 'plan' && <div className="grid grid-cols-5 gap-2 w-full max-w-[360px]" style={{ perspective: '600px' }}>{[0, 1, 2, 3, 4].map(col => (
                  <div key={col} className="flex flex-col gap-2">{[0, 1, 2, 3, 4].map(row => { const on = (col * 3 + row) % 4 === 0 || (col + row) % 5 === 1; const c = [C.calc, C.bio, C.chem, C.phys, C.hist][(col + row) % 5]; return on
                    ? <div key={row} className="drop-block h-11 rounded-[8px]" style={{ background: c }} />
                    : <div key={row} className="h-11 rounded-[8px] bg-bg/10" /> })}</div>))}</div>}
                {s.key === 'focus' && <div className="relative size-[230px]"><svg viewBox="0 0 220 220" className="-rotate-90 size-full"><circle cx="110" cy="110" r="95" fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="10" /><circle className="ring-fill" cx="110" cy="110" r="95" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeDasharray="597" strokeDashoffset="597" /></svg><div className="absolute inset-0 grid place-items-center text-center"><div><p className="text-[46px] font-semibold tabular tracking-[-0.04em]">42:18</p><p className="text-[13px] text-white/90">Calculus II</p></div></div></div>}
                {s.key === 'review' && <div className="w-full max-w-[380px]"><div className="flex items-end gap-2 h-[170px]">{[40, 75, 55, 90, 70, 100, 62].map((h, j) => <div key={j} className="grow-bar flex-1 rounded-t-[6px] origin-bottom" style={{ height: `${h}%`, background: j === 5 ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 30%, var(--surface-3))' }} />)}</div>
                  <div className="mt-4 space-y-2">{[['Calculus II', 34, C.calc], ['Cell Biology', 24, C.bio], ['Organic Chem', 22, C.chem]].map(([n, p, c]) => <div key={n as string} className="flex items-center gap-3 text-[12.5px]"><span className="w-[100px] text-ink-2">{n}</span><div className="flex-1 h-1.5 rounded-full bg-surface-3"><div className="h-full rounded-full" style={{ width: `${p}%`, background: c as string }} /></div><span className="w-8 text-right text-muted tabular">{p}%</span></div>)}</div></div>}
              </div>
            </article>
          ))}
          {motionOK && <div className="flex-none w-[8vw]" />}
        </div>
        {motionOK && <div className="flex-none mx-auto w-full max-w-[1280px] px-5 sm:px-8 pb-6"><div className="h-px bg-line-strong"><div className="hw-progress h-px bg-ink origin-left" /></div></div>}
      </div>
    </section>
  )
}

