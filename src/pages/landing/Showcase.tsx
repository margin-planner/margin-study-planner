import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BarChart3, BookOpen, CalendarDays, CircleCheck, LayoutGrid, Table2, Target, Timer } from 'lucide-react'
import { LogoMark } from '../../components/brand/Logo'
import { cx } from '../../components/ui'
import { Eyebrow, gsap, useGsap } from './motion'

/**
 * Dimensional product showcase. The panels are the real planner layout drawn at a fixed
 * design size (1120×660) and scaled to fit. Scroll: exploded → assembled → tasks fly into
 * the timetable → timer and analytics come alive. The cursor tilts the whole workspace.
 */
const W = 1120, H = 660
const C = { calc: '#3445e8', bio: '#0f8f7e', chem: '#d0652a', hist: '#b8407a', lit: '#7458e8' }
const TASKS = [
  { t: 'Problem set 7', s: 'Calculus II', c: C.calc, col: 0, row: 1 },
  { t: 'Lab report', s: 'Cell Biology', c: C.bio, col: 1, row: 0 },
  { t: 'Read ch. 12', s: 'Organic Chemistry', c: C.chem, col: 2, row: 2 },
  { t: 'Essay outline', s: 'Modern History', c: C.hist, col: 3, row: 1 },
  { t: 'Response journal', s: 'World Literature', c: C.lit, col: 4, row: 3 },
]
// panel rects (design px)
const P = { side: [0, 0, 180, 660], head: [196, 0, 924, 70], tasks: [196, 86, 330, 360], table: [542, 86, 578, 360], timer: [196, 462, 330, 198], chart: [542, 462, 578, 198] } as const
const listPos = (i: number) => ({ x: P.tasks[0] + 14, y: P.tasks[1] + 56 + i * 56, w: 302, h: 46 })
const slotPos = (col: number, row: number) => ({ x: P.table[0] + 56 + col * 102 + 3, y: P.table[1] + 82 + row * 52 + 3, w: 96, h: 46 })
// exploded starting transforms per panel (order: side, head, tasks, table, timer, chart)
const EXPLODE = [
  { x: -160, y: 30, z: -260, rotateY: 38, rotateX: 4 },
  { x: 40, y: -170, z: 160, rotateX: -28, rotateY: 0 },
  { x: -120, y: -40, z: 320, rotateY: 22, rotateX: -6 },
  { x: 180, y: -60, z: -120, rotateY: -26, rotateX: 8 },
  { x: -90, y: 170, z: 200, rotateX: 26, rotateY: 14 },
  { x: 160, y: 180, z: -220, rotateX: 22, rotateY: -20 },
]

function Panel({ k, i, children, className }: { k: keyof typeof P; i: number; children: React.ReactNode; className?: string }) {
    const [x, y, w, h] = P[k]
    return (
      <div className="pn absolute" style={{ left: x, top: y, width: w, height: h, transformStyle: 'preserve-3d', zIndex: i }}>
        <div className={cx('group/pn h-full w-full rounded-[18px] bg-surface border border-line shadow-md transition-transform duration-500 ease-[var(--ease-out-expo)] hover:[transform:translateZ(28px)] overflow-hidden', className)}>{children}</div>
      </div>
    )
  }


export function Showcase({ motionOK }: { motionOK: boolean }) {
  const root = useRef<HTMLElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const tilt = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.8)
  const [done, setDone] = useState<number[]>([])

  useLayoutEffect(() => {
    const fit = () => { const el = box.current; if (!el) return; setScale(Math.min(1.05, el.clientWidth / W, (el.clientHeight || 600) / H)) }
    fit(); const ro = new ResizeObserver(fit); if (box.current) ro.observe(box.current); return () => ro.disconnect()
  }, [])

  // cursor tilt (lightweight quickTo, no React renders)
  useEffect(() => {
    if (!motionOK || !tilt.current) return
    const rx = gsap.quickTo(tilt.current, 'rotateX', { duration: 0.8, ease: 'power3' }), ry = gsap.quickTo(tilt.current, 'rotateY', { duration: 0.8, ease: 'power3' })
    const sec = root.current!
    const move = (e: PointerEvent) => { const r = sec.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom) return; ry(((e.clientX / innerWidth) - 0.5) * 10); rx(14 - ((e.clientY / innerHeight) - 0.5) * 8) }
    addEventListener('pointermove', move, { passive: true }); return () => removeEventListener('pointermove', move)
  }, [motionOK])

  useGsap(() => {
    if (!motionOK) { gsap.set('.chip', { autoAlpha: 0 }); gsap.set('.sc-cap', { autoAlpha: 0 }); gsap.set('.sc-cap-0', { autoAlpha: 1 }); return }
    gsap.set(tilt.current, { rotateX: 14, rotateY: -6 })
    gsap.set('.chip', { autoAlpha: 0 })
    gsap.set('.sc-cap', { autoAlpha: 0, y: 20 }); gsap.set('.sc-cap-0', { autoAlpha: 1, y: 0 })
    const tl = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: true } })
    // act 1: assemble
    gsap.utils.toArray<HTMLElement>('.pn').forEach((el, i) => {
      tl.fromTo(el, { ...EXPLODE[i] }, { x: 0, y: 0, z: 0, rotateX: 0, rotateY: 0, duration: 0.32, ease: 'power3.out' }, i * 0.015)
    })
    // act 2: tasks lift out of the list and fly into the week
    tl.to('.sc-cap-0', { autoAlpha: 0, y: -20, duration: 0.05 }, 0.38).to('.sc-cap-1', { autoAlpha: 1, y: 0, duration: 0.06 }, 0.42)
    TASKS.forEach((t, i) => {
      const a = listPos(i), b = slotPos(t.col, t.row), at = 0.42 + i * 0.05
      tl.set(`.chip-${i}`, { autoAlpha: 1 }, at)
        // transform-only flight (no layout or repaint): lift out of the row, then glide into the slot
        .fromTo(`.chip-${i}`, { x: a.x + 8, y: a.y, z: 0 }, { y: a.y - 22, z: 140, duration: 0.04, ease: 'power2.out', immediateRender: false }, at)
        .to(`.chip-${i}`, { x: b.x, y: b.y, z: 0, duration: 0.1, ease: 'power2.inOut' }, at + 0.04)
        .fromTo(`.chip-${i} .chip-color`, { opacity: 0 }, { opacity: 1, duration: 0.08, immediateRender: false }, at + 0.05)
        .to(`.trow-${i}`, { opacity: 0.35, duration: 0.03 }, at)
    })
    // act 3: focus + insights come alive
    tl.to('.sc-cap-1', { autoAlpha: 0, y: -20, duration: 0.05 }, 0.74).to('.sc-cap-2', { autoAlpha: 1, y: 0, duration: 0.06 }, 0.77)
      .fromTo('.sc-ring', { strokeDashoffset: 377 }, { strokeDashoffset: 120, duration: 0.18 }, 0.78)
      .fromTo('.sc-bar', { scaleY: 0.05 }, { scaleY: 1, stagger: 0.012, duration: 0.12 }, 0.8)
      .to(tilt.current, { rotateX: 4, rotateY: 0, duration: 0.2 }, 0.8)
  }, root, [motionOK])

  return (
    <section ref={root} id="product" className="relative scroll-mt-16 mt-24 sm:mt-36" style={{ height: motionOK ? '380vh' : undefined }} aria-label="Product">
      <div className={cx('top-0 overflow-hidden', motionOK ? 'sticky h-[100svh]' : 'py-24')}>
        <div className="h-full mx-auto max-w-[1320px] px-5 sm:px-8 grid lg:grid-cols-[300px_1fr] gap-6 lg:gap-10 pt-20 pb-6">
          <div className="relative lg:self-center min-h-[150px]">
            <Eyebrow>The planner</Eyebrow>
            {[
              ['Your whole day, *one view.*', 'Classes, tasks, focus time and progress, side by side in a workspace that stays out of your way.'],
              ['Tasks become *time.*', 'Drag nothing, plan everything: each task takes a slot in your week, coloured by subject.'],
              ['Focus, *measured.*', 'Every session feeds your analytics, so you see your week as it really was.'],
            ].map(([h, b], i) => (
              <div key={i} className={cx('sc-cap', `sc-cap-${i}`, 'absolute left-0 right-0 top-9')}>
                <h2 className="text-[clamp(30px,3vw,42px)] leading-[1.04] tracking-[-0.03em] font-semibold">{h.split('*').map((s, j) => j % 2 ? <span key={j} className="font-display italic font-normal text-accent">{s}</span> : s)}</h2>
                <p className="mt-4 text-[15.5px] text-ink-2 leading-relaxed">{b}</p>
              </div>
            ))}
          </div>
          <div ref={box} className="relative min-h-[360px] lg:min-h-0 grid place-items-center" style={{ perspective: '2200px' }}>
            <div ref={tilt} style={{ transformStyle: 'preserve-3d' }}>
              <div className="relative" style={{ width: W, height: H, transform: `scale(${scale})`, transformStyle: 'preserve-3d', margin: `${-(H * (1 - scale)) / 2}px ${-(W * (1 - scale)) / 2}px` }}>
                <Panel k="side" i={0} className="bg-bg-elev p-4">
                  <div className="flex items-center gap-2 mb-6"><LogoMark size={24} /><span className="font-display text-[21px]">Margin</span></div>
                  {[[LayoutGrid, 'Overview'], [CircleCheck, 'Tasks'], [Table2, 'Timetable'], [CalendarDays, 'Calendar'], [Timer, 'Sessions'], [BookOpen, 'Subjects'], [Target, 'Goals'], [BarChart3, 'Analytics']].map(([I, l], i) => {
                    const Icon = I as typeof Timer
                    return <div key={l as string} className={cx('flex items-center gap-2.5 h-9 px-2.5 rounded-[9px] text-[13px]', i === 0 ? 'bg-surface border border-line text-ink font-medium shadow-xs' : 'text-muted')}><Icon size={15} className={i === 0 ? 'text-accent' : ''} />{l as string}</div>
                  })}
                </Panel>
                <Panel k="head" i={1} className="px-6 flex items-center justify-between">
                  <div><p className="text-[11.5px] text-muted">Monday, 14 October</p><p className="text-[22px] font-semibold tracking-[-0.03em] leading-tight">Good morning, <span className="font-display italic font-normal">Alex.</span></p></div>
                  <div className="flex gap-6 text-right">{[['Tasks', '7/12'], ['Studied', '1h 35m'], ['Streak', '9 days']].map(([k, v]) => <div key={k}><p className="text-[11px] text-muted">{k}</p><p className="text-[16px] font-semibold tabular">{v}</p></div>)}</div>
                </Panel>
                <Panel k="tasks" i={2}>
                  <div className="flex items-center justify-between px-4 pt-4 pb-2"><p className="text-[13.5px] font-semibold">Due this week</p><p className="text-[11.5px] text-muted">{TASKS.length - done.length} open</p></div>
                  <ul className="px-[14px]">
                    {TASKS.map((t, i) => { const on = done.includes(i); return (
                      <li key={t.t} className={cx(`trow-${i}`, 'h-[46px] mb-[10px] flex items-center gap-3 px-3 rounded-[11px] border border-line bg-bg-elev')}>
                        <button aria-label={`Toggle ${t.t}`} onClick={() => setDone(d => on ? d.filter(x => x !== i) : [...d, i])} className={cx('size-[18px] rounded-[6px] border-[1.5px] grid place-items-center transition-colors', on ? 'bg-accent border-accent' : 'border-line-strong hover:border-accent')}>{on && <svg viewBox="0 0 12 12" className="size-3"><path d="M2.5 6.2l2.3 2.3L9.5 3.8" stroke="white" strokeWidth="1.8" fill="none" strokeLinecap="round" /></svg>}</button>
                        <span className={cx('flex-1 text-[13px] font-medium truncate', on && 'line-through text-faint')}>{t.t}</span>
                        <span className="size-2 rounded-full" style={{ background: t.c }} />
                      </li>) })}
                  </ul>
                </Panel>
                <Panel k="table" i={3}>
                  <div className="flex items-center justify-between px-5 pt-4"><p className="text-[13.5px] font-semibold">This week</p><p className="text-[11.5px] text-muted">5 study blocks</p></div>
                  <div className="absolute left-[56px] right-[14px] top-[56px] grid grid-cols-5 text-[11px] text-muted">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => <span key={d} className="text-center">{d}</span>)}</div>
                  {[0, 1, 2, 3, 4].map(r => <div key={r} className="absolute left-[14px] right-[14px] border-t border-line text-[10.5px] text-faint" style={{ top: 82 + r * 52 }}><span className="relative -top-2 bg-surface pr-1">{9 + r * 2}:00</span></div>)}
                  {[[0, 0, '#2b86c9'], [2, 0, '#3445e8'], [4, 1, '#0f8f7e'], [1, 2, '#3445e8'], [3, 3, '#d0652a']].map(([c, r, col], i) => <div key={i} className="absolute rounded-[9px] px-2 py-1 text-[11px] font-semibold text-ink" style={{ left: 56 + (c as number) * 102 + 3, top: 82 + (r as number) * 52 + 3, width: 96, height: 46, background: `color-mix(in srgb, ${col} 14%, var(--surface))`, borderLeft: `3px solid ${col}` }}>Lecture</div>)}
                </Panel>
                <Panel k="timer" i={4} className="flex items-center gap-5 px-6">
                  <svg viewBox="0 0 140 140" className="size-[130px] -rotate-90 flex-none"><circle cx="70" cy="70" r="60" fill="none" stroke="var(--surface-3)" strokeWidth="8" /><circle className="sc-ring" cx="70" cy="70" r="60" fill="none" stroke="var(--accent)" strokeWidth="8" strokeLinecap="round" strokeDasharray="377" strokeDashoffset={motionOK ? 377 : 120} /></svg>
                  <div><p className="text-[11.5px] text-muted">Focus · Calculus II</p><p className="text-[34px] font-semibold tracking-[-0.04em] tabular leading-none mt-1">34:12</p><p className="text-[11.5px] text-muted mt-1">of 50 min</p></div>
                </Panel>
                <Panel k="chart" i={5} className="px-5 pt-4">
                  <div className="flex justify-between"><p className="text-[13.5px] font-semibold">Study time</p><p className="text-[11.5px] text-muted">last 14 days · 31.6h</p></div>
                  <div className="flex items-end gap-1.5 h-[120px] mt-4">{[40, 70, 95, 55, 120, 100, 66, 112, 130, 84, 140, 150, 118, 160].map((v, i) => <div key={i} className="sc-bar flex-1 rounded-t-[4px] origin-bottom" style={{ height: `${v / 160 * 100}%`, background: i === 13 ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 30%, var(--surface-3))' }} />)}</div>
                </Panel>
                {TASKS.map((t, i) => (
                  <div key={i} aria-hidden className={cx('chip', `chip-${i}`, 'absolute left-0 top-0 w-[96px] h-[46px] rounded-[10px] shadow-lg overflow-hidden pointer-events-none will-change-transform')} style={{ zIndex: 20 }}>
                    <div className="absolute inset-0 px-2.5 flex flex-col justify-center bg-surface text-ink" style={{ borderLeft: `3px solid ${t.c}` }}><span className="text-[11.5px] font-semibold truncate leading-tight">{t.t}</span><span className="text-[10px] opacity-80 truncate">{t.s}</span></div>
                    <div className="chip-color absolute inset-0 px-2.5 flex flex-col justify-center text-white opacity-0" style={{ background: t.c }}><span className="text-[11.5px] font-semibold truncate leading-tight">{t.t}</span><span className="text-[10px] opacity-80 truncate">{t.s}</span></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
