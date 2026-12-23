import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPE, type ReactNode } from 'react'
import { Check, Pause, Play, RotateCcw } from 'lucide-react'
import { cx } from '../../components/ui'
import { Eyebrow, ScrollTrigger, Split, gsap, useGsap } from './motion'

/**
 * "What's inside": a bento grid where every card is a small interactive 3D scene.
 * Everything that moves uses transform/opacity only (GPU-composited, no repainting).
 * Cards tilt toward the cursor; their scene sits at a different depth from the text, so tilting shows parallax.
 */
const C = { calc: '#3445e8', bio: '#0b7264', chem: '#b04d19', hist: '#b8407a', lit: '#7458e8', phys: '#1f6ca3' }

/* ---------- tilt card ---------- */
function tiltMove(e: RPE<HTMLElement>) {
  const el = e.currentTarget, r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
  el.style.setProperty('--ry', `${(x - 0.5) * 12}deg`); el.style.setProperty('--rx', `${(0.5 - y) * 10}deg`)
  el.style.setProperty('--gx', `${x * 100}%`); el.style.setProperty('--gy', `${y * 100}%`); el.style.setProperty('--lift', '16px')
}
function tiltLeave(e: RPE<HTMLElement>) { const el = e.currentTarget; el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg'); el.style.setProperty('--lift', '0px') }

function Card({ index, span, tone, kicker, title, body, children, motionOK, dark, delay = 0, floor = true }: { floor?: boolean; index: string; span: string; tone: string; kicker: string; title: string; body: string; children: ReactNode; motionOK: boolean; dark?: boolean; delay?: number }) {
  return (
    // the slot never moves, so its scroll trigger sits exactly where the card will land
    <div className={cx('fcard-slot', span)} style={{ transformStyle: 'preserve-3d' }}>
    <div className="fcard group/card relative h-full" style={{ transformStyle: 'preserve-3d' }}>
      {/* coloured drop shadow under the card: deepens on hover (opacity only) */}
      <div aria-hidden className="absolute inset-x-2 -bottom-8 h-20 opacity-40 group-hover/card:opacity-80 transition-opacity duration-500 pointer-events-none" style={{ background: `radial-gradient(closest-side, color-mix(in srgb, ${tone} 45%, transparent), transparent)` }} />
      <article onPointerMove={motionOK ? tiltMove : undefined} onPointerLeave={motionOK ? tiltLeave : undefined}
        className={cx('group relative h-full rounded-[30px] border p-6 sm:p-7 flex flex-col', dark ? 'bg-ink text-bg border-white/5' : 'bg-surface border-line/80')}
        style={{ transform: 'perspective(1100px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg)) translateZ(var(--lift,0px))', transformStyle: 'preserve-3d', transition: 'transform .5s cubic-bezier(.22,1,.36,1)' }}>
        {/* tinted glow in the card's own colour */}
        <div aria-hidden className="absolute inset-0 rounded-[inherit] pointer-events-none" style={{ background: `radial-gradient(90% 70% at 100% 0%, color-mix(in srgb, ${tone} ${dark ? 30 : 13}%, transparent), transparent 62%), radial-gradient(70% 60% at 0% 100%, color-mix(in srgb, ${tone} ${dark ? 14 : 6}%, transparent), transparent 60%)` }} />
        {/* fine inner highlight along the top edge */}
        <div aria-hidden className="absolute inset-0 rounded-[inherit] pointer-events-none" style={{ boxShadow: `inset 0 1px 0 ${dark ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.9)'}, inset 0 0 0 1px ${dark ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.4)'}` }} />
        {/* one-off light sweep when the card arrives */}
        <div aria-hidden className="absolute inset-0 rounded-[inherit] overflow-hidden pointer-events-none"><div className="f-shine absolute inset-y-0 left-[-40%] w-1/3" style={{ background: `linear-gradient(100deg, transparent, ${dark ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.75)'}, transparent)` }} /></div>
        {/* cursor sheen */}
        <div aria-hidden className="absolute inset-0 rounded-[inherit] opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" style={{ background: `radial-gradient(420px circle at var(--gx,50%) var(--gy,50%), color-mix(in srgb, ${tone} ${dark ? 24 : 13}%, transparent), transparent 60%)` }} />
        {/* big outlined index */}
        <span aria-hidden className="absolute top-4 right-6 font-display text-[64px] leading-none select-none pointer-events-none" style={{ color: 'transparent', WebkitTextStroke: `1px color-mix(in srgb, ${tone} ${dark ? 60 : 38}%, transparent)`, transform: 'translateZ(14px)' }}>{index}</span>
        {/* soft floor shadow on the card face, under the floating scene */}
        {floor && <div aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-[38%] w-[58%] h-12 pointer-events-none" style={{ background: `radial-gradient(closest-side, ${dark ? 'rgba(0,0,0,.45)' : `color-mix(in srgb, ${tone} 12%, rgba(27,25,22,.10))`}, transparent)` }} />}
        {/* the scene floats in front of the card face and drifts gently */}
        <div className="relative flex-1 min-h-[230px] py-5 grid place-items-center [--sc:.74] sm:[--sc:.9] md:[--sc:1]" style={{ transform: 'translateZ(46px)', transformStyle: 'preserve-3d' }}>
          <div className="f-float grid place-items-center w-full" style={{ animationDelay: `${-delay}s` }}>{children}</div>
        </div>
        <div className="relative mt-5" style={{ transform: 'translateZ(22px)' }}>
          <p className="flex items-center gap-2 text-[12px] font-semibold tracking-[0.04em] uppercase" style={{ color: tone }}><span className="tabular">{index}</span><span className="h-px w-5 bg-current opacity-50" />{kicker}</p>
          <h3 className="mt-2 text-[20px] font-semibold tracking-[-0.025em] leading-snug">{title}</h3>
          <p className={cx('mt-1.5 text-[14px] leading-relaxed', dark ? 'text-bg/65' : 'text-muted')}>{body}</p>
        </div>
      </article>
    </div>
    </div>
  )
}

/* ---------- 1. Tasks: a 3D stack that fans out; click to tick ---------- */
const TASKS = [
  { t: 'Problem set 7', s: 'Calculus II · due tomorrow', c: C.calc },
  { t: 'Lab report draft', s: 'Cell Biology · due today', c: C.bio },
  { t: 'Read chapter 12', s: 'Organic Chem · Thu', c: C.chem },
  { t: 'Essay outline', s: 'Modern History · Sat', c: C.hist },
]
function TasksScene() {
  const [done, setDone] = useState<number[]>([1])
  const left = TASKS.length - done.length
  return (
    <div className="relative w-full max-w-[330px] h-[220px]" style={{ transformStyle: 'preserve-3d' }}>
      <div className="fx-slide absolute -bottom-2 right-1 text-[12px] font-medium text-muted tabular">{left} of {TASKS.length} left</div>
      {TASKS.map((t, i) => {
        const on = done.includes(i)
        return (
          <div key={t.t} className="fx-drop absolute inset-x-0 top-0" style={{ transformStyle: 'preserve-3d', zIndex: 10 - i }}>
          <button onClick={() => setDone(d => on ? d.filter(x => x !== i) : [...d, i])} aria-pressed={on}
            className="absolute left-0 right-0 top-0 h-[50px] rounded-[14px] border border-line bg-bg-elev shadow-sm flex items-center gap-3 px-3.5 text-left transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] [transform:var(--stack)] group-hover:[transform:var(--fan)]"
            style={{
              // stacked: tucked behind each other in depth; fanned (card hover): spread out and facing you
              '--stack': `translate3d(0, ${12 + i * 26}px, ${-i * 9}px) rotateX(18deg)`,
              '--fan': `translate3d(${i * 8}px, ${i * 54}px, ${8 + i * 14}px) rotateX(0deg)`,
            } as CSSProperties}>
            <span className={cx('size-5 rounded-[7px] grid place-items-center border-[1.5px] transition-colors duration-300', on ? 'border-transparent' : 'border-line-strong')} style={on ? { background: t.c } : undefined}>
              <Check size={12} strokeWidth={3} className={cx('text-white transition-transform duration-300', on ? 'scale-100' : 'scale-0')} />
            </span>
            <span className="flex-1 min-w-0">
              <span className={cx('block text-[13.5px] font-semibold truncate transition-colors', on && 'line-through text-faint')}>{t.t}</span>
              <span className="block text-[11.5px] text-muted truncate">{t.s}</span>
            </span>
            <span className="size-2 rounded-full flex-none" style={{ background: t.c }} />
          </button>
          </div>
        )
      })}
    </div>
  )
}

/* ---------- 2. Timetable: an isometric week with floating blocks; hover lifts; a clash pulses ---------- */
const DAYS = ['M', 'T', 'W', 'T', 'F']
const SLOTS = [
  { d: 0, r: 0, h: 2, c: C.calc, l: 'Calc lecture' }, { d: 1, r: 1, h: 1, c: C.bio, l: 'Bio lab' }, { d: 2, r: 0, h: 1, c: C.hist, l: 'Seminar' },
  { d: 3, r: 2, h: 2, c: C.chem, l: 'Chem' }, { d: 4, r: 0, h: 1, c: C.phys, l: 'Physics' }, { d: 1, r: 3, h: 1, c: C.lit, l: 'Lit' },
  { d: 2, r: 2, h: 1, c: C.calc, l: 'Study block', clash: true }, { d: 2, r: 2, h: 1, c: C.bio, l: 'Study group', clash: true, off: true },
]
function TimetableScene() {
  const cell = 60
  return (
    <div className="relative" style={{ width: cell * 5, height: cell * 4, transformStyle: 'preserve-3d', transform: 'rotateX(52deg) rotateZ(-34deg) scale(calc(var(--sc, 1) * .92))' }}>
      {/* grid floor */}
      <div className="fx-pop absolute inset-0 rounded-[12px] border border-line-strong bg-surface-2 shadow-md" style={{ backgroundImage: `linear-gradient(var(--line-strong) 1px, transparent 1px), linear-gradient(90deg, var(--line-strong) 1px, transparent 1px)`, backgroundSize: `${cell}px ${cell}px` }} />
      {DAYS.map((d, i) => <span key={i} className="absolute -top-7 text-[13px] font-semibold text-muted" style={{ left: i * cell + cell / 2 - 5 }}>{d}</span>)}
      {SLOTS.map((s, i) => (
        <div key={i} className="fx-drop group/blk absolute" style={{ left: s.d * cell + 4 + (s.off ? 10 : 0), top: s.r * cell + 4 + (s.off ? 10 : 0), width: cell - 8, height: s.h * cell - 8, transformStyle: 'preserve-3d' }}>
          {/* shadow on the floor */}
          <div className="absolute inset-0 rounded-[8px] bg-ink/15" />
          {/* the block hovers above it and rises further on hover */}
          <div className="absolute inset-0 rounded-[8px] grid place-items-center text-[10px] font-bold text-white/90 transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] [transform:translateZ(14px)] group-hover/blk:[transform:translateZ(40px)] cursor-default" style={{ background: s.c, boxShadow: `inset 0 -3px 0 color-mix(in srgb, ${s.c} 70%, black)` }} title={s.l}>
            {s.clash && <span className="absolute -inset-1 rounded-[10px] border-2 border-[#e5484d] animate-[clash_1.6s_ease-in-out_infinite]" />}
          </div>
        </div>
      ))}
    </div>
  )
}

/* ---------- 3. Focus: layered rings at different depths; a real start/pause countdown ---------- */
function FocusScene({ dark }: { dark?: boolean }) {
  const TOTAL = 25 * 60
  const [left, setLeft] = useState(TOTAL)
  const [running, setRunning] = useState(false)
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setLeft(s => { if (s <= 1) { setRunning(false); return 0 } return s - 1 }), 1000)
    return () => clearInterval(id)
  }, [running])
  const r = 70, circ = 2 * Math.PI * r, frac = 1 - left / TOTAL
  const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0')
  return (
    <div className="fx-pop relative size-[200px]" style={{ transformStyle: 'preserve-3d' }}>
      <svg viewBox="0 0 200 200" className={cx('absolute inset-0 size-full', running && 'animate-[spin_14s_linear_infinite]')} style={{ transform: 'translateZ(-30px)' }}>
        <circle cx="100" cy="100" r="94" fill="none" stroke={dark ? 'rgba(255,255,255,.18)' : 'var(--line-strong)'} strokeWidth="1.5" strokeDasharray="3 7" />
      </svg>
      <svg viewBox="0 0 200 200" className="absolute inset-0 size-full -rotate-90">
        <circle cx="100" cy="100" r={r} fill="none" stroke={dark ? 'rgba(255,255,255,.12)' : 'var(--surface-3)'} strokeWidth="10" />
        <circle cx="100" cy="100" r={r} fill="none" stroke={C.chem} strokeWidth="10" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - frac)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center" style={{ transform: 'translateZ(36px)' }}>
        <div>
          <p className="text-[34px] font-semibold tracking-[-0.04em] tabular leading-none">{mm}:{ss}</p>
          <p className={cx('text-[11.5px] mt-1', dark ? 'text-bg/60' : 'text-muted')}>Organic Chem</p>
          <div className="mt-3 flex items-center justify-center gap-1.5">
            <button onClick={() => setRunning(v => !v)} aria-label={running ? 'Pause timer' : 'Start timer'} className="size-9 rounded-full grid place-items-center text-white transition-transform active:scale-90" style={{ background: C.chem }}>{running ? <Pause size={15} /> : <Play size={15} className="translate-x-px" />}</button>
            <button onClick={() => { setRunning(false); setLeft(TOTAL) }} aria-label="Reset timer" className={cx('size-9 rounded-full grid place-items-center border transition-transform active:scale-90', dark ? 'border-bg/20 text-bg/80' : 'border-line text-muted')}><RotateCcw size={14} /></button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- 4. Goals: a 3D flip card ---------- */
function GoalsScene() {
  const [flipped, setFlipped] = useState(false)
  const streak = [1, 1, 1, 0, 1, 1, 1]
  return (
    // oxlint-disable-next-line jsx-a11y/control-has-associated-label -- its text is the card itself
    <button onClick={() => setFlipped(f => !f)} aria-pressed={flipped} className="fx-flip relative w-[230px] h-[170px] [perspective:900px] cursor-pointer">
      <div className="absolute inset-0 transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)]" style={{ transformStyle: 'preserve-3d', transform: `rotateY(${flipped ? 180 : 0}deg)` }}>
        <div className="absolute inset-0 rounded-[18px] border border-line bg-bg-elev p-4 text-left [backface-visibility:hidden] shadow-sm">
          <p className="text-[11px] font-semibold" style={{ color: C.phys }}>Daily habit</p>
          <p className="mt-1 text-[16px] font-semibold tracking-[-0.02em]">Read 20 pages</p>
          <div className="mt-4 flex gap-1.5">{streak.map((s, i) => <span key={i} className="size-6 rounded-[7px] grid place-items-center" style={{ background: s ? C.phys : 'var(--surface-3)' }}>{s ? <Check size={12} strokeWidth={3} className="text-white" /> : null}</span>)}</div>
          <p className="mt-3 text-[11.5px] text-muted">6 of 7 days · tap to flip</p>
        </div>
        <div className="absolute inset-0 rounded-[18px] p-4 text-white [backface-visibility:hidden] grid place-items-center" style={{ background: C.phys, transform: 'rotateY(180deg)' }}>
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 80 80" className="size-[84px] -rotate-90"><circle cx="40" cy="40" r="32" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="8" /><circle cx="40" cy="40" r="32" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeDasharray="201" strokeDashoffset={flipped ? 201 * 0.14 : 201} style={{ transition: 'stroke-dashoffset 1s .25s cubic-bezier(.22,1,.36,1)' }} /></svg>
            <div className="text-left"><p className="text-[30px] font-semibold leading-none tabular">86%</p><p className="text-[12px] text-white/95 mt-1">this week</p></div>
          </div>
        </div>
      </div>
    </button>
  )
}

/* ---------- 5. Subjects: book spines on a shelf; hover pulls one out ---------- */
const BOOKS = [
  { n: 'Calculus II', c: C.calc, h: 150, p: 72 }, { n: 'Cell Biology', c: C.bio, h: 132, p: 58 }, { n: 'Organic Chem', c: C.chem, h: 160, p: 41 },
  { n: 'Modern History', c: C.hist, h: 140, p: 66 }, { n: 'World Lit', c: C.lit, h: 124, p: 80 },
]
function SubjectsScene() {
  return (
    <div className="relative flex items-end gap-2.5 h-[180px] pb-3" style={{ transformStyle: 'preserve-3d', transform: 'rotateX(8deg) rotateY(-16deg)' }}>
      <div className="fx-slide absolute -left-3 -right-3 bottom-0 h-3 rounded-[4px] bg-line-strong/70" style={{ transform: 'translateZ(-6px)' }} />
      {BOOKS.map(b => (
        <div key={b.n} className="fx-rise" style={{ transformStyle: 'preserve-3d' }}>
        <div className="group/book relative w-[38px] rounded-[6px] cursor-default transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] [transform:translateZ(0)] hover:[transform:translate3d(0,-14px,34px)_rotateY(10deg)]" style={{ height: b.h, background: b.c, boxShadow: `inset -6px 0 0 color-mix(in srgb, ${b.c} 75%, black), inset 0 6px 0 rgba(255,255,255,.12)` }}>
          <span className="absolute inset-x-0 top-3 mx-auto w-5 h-px bg-white/50" />
          <span className="absolute inset-x-0 top-6 bottom-2 grid place-items-center"><span className="[writing-mode:vertical-rl] rotate-180 whitespace-nowrap text-[10.5px] font-semibold text-white/95">{b.n}</span></span>
          <span className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink text-bg text-[11px] font-semibold px-2 py-0.5 opacity-0 group-hover/book:opacity-100 transition-opacity">{b.p}%</span>
        </div>
        </div>
      ))}
    </div>
  )
}

/** Animated number: counts from 0 when first scrolled into view, then glides between values. */
function useCountUp(target: number, ref: React.RefObject<HTMLElement | null>) {
  const [val, setVal] = useState(0)
  const [seen, setSeen] = useState(false)
  const from = useRef(0)
  useEffect(() => {
    const el = ref.current; if (!el) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold: 0.4 })
    io.observe(el); return () => io.disconnect()
  }, [ref])
  useEffect(() => {
    if (!seen) return
    const start = performance.now(), a = from.current, dur = 900
    let id = 0
    const step = (t: number) => { const k = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - k, 3), v = a + (target - a) * e; setVal(v); from.current = v; if (k < 1) id = requestAnimationFrame(step) }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [target, seen])
  return val
}

/* ---------- 6. Analytics: a real 3D bar chart (front, side and top faces); switch weeks; hover a bar ---------- */
const WEEKS = { 'This week': [2.1, 3.4, 2.6, 4.2, 3.1, 5.0, 1.6], 'Last week': [1.4, 2.2, 3.0, 2.4, 3.6, 2.8, 0.9] }
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
function AnalyticsScene() {
  const [wk, setWk] = useState<keyof typeof WEEKS>('This week')
  const [hover, setHover] = useState<number | null>(null)
  const data = WEEKS[wk], max = 5, H = 150, W = 34, D = 22
  const total = data.reduce((a, b) => a + b, 0)
  const box = useRef<HTMLDivElement>(null)
  const shown = useCountUp(total, box)
  return (
    <div className="w-full flex flex-col md:flex-row items-center gap-8 md:gap-12 md:px-6">
      <div ref={box} className="fx-slide flex-none">
        <div className="inline-flex p-1 rounded-full border border-line bg-bg-elev" style={{ transform: 'translateZ(20px)' }}>
          {(Object.keys(WEEKS) as (keyof typeof WEEKS)[]).map(k => (
            <button key={k} onClick={() => setWk(k)} className={cx('h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-colors', wk === k ? 'bg-ink text-bg' : 'text-muted hover:text-ink')}>{k}</button>
          ))}
        </div>
        <p className="mt-5 text-[44px] font-semibold tracking-[-0.04em] tabular leading-none">{shown.toFixed(1)}h</p>
        <p className="text-[13px] text-muted mt-1">studied · {hover === null ? 'hover a bar' : `${WD[hover]} ${data[hover].toFixed(1)}h`}</p>
      </div>
      <div className="flex-1 grid place-items-center min-h-[220px]" style={{ perspective: '900px' }}>
        <div className="flex items-end gap-4" style={{ transformStyle: 'preserve-3d', transform: 'rotateX(-18deg) rotateY(-28deg)' }}>
          {data.map((v, i) => {
            const h = (v / max) * H, top = i === 5 || hover === i
            const col = top ? '#3445e8' : '#8d97f0'
            return (
              <div key={i} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} className="fx-rise relative cursor-default" style={{ width: W, height: H, transformStyle: 'preserve-3d' }}>
                <div className="absolute inset-x-0 bottom-0 origin-bottom transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)]" style={{ height: H, transformStyle: 'preserve-3d', transform: `scaleY(${h / H})`, transitionDelay: `${i * 45}ms` }}>
                  <div className="absolute inset-0 rounded-[3px] transition-colors" style={{ background: col }} />
                  <div className="absolute top-0 bottom-0 left-full origin-left transition-colors" style={{ width: D, background: `color-mix(in srgb, ${col} 70%, black)`, transform: 'rotateY(90deg)' }} />
                  <div className="absolute left-0 right-0 bottom-full origin-bottom transition-colors" style={{ height: D, background: `color-mix(in srgb, ${col} 82%, white)`, transform: 'rotateX(90deg)' }} />
                </div>
                <span className="absolute -bottom-6 left-0 right-0 text-center text-[10.5px] text-muted">{WD[i][0]}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* ---------- section ---------- */
const TOOLS = ['Overview', 'Tasks', 'Timetable', 'Calendar', 'Focus sessions', 'Subjects', 'Goals', 'Analytics', 'Settings']

export function Features({ motionOK }: { motionOK: boolean }) {
  const root = useRef<HTMLElement>(null)
  const spot = useRef<HTMLDivElement>(null)

  // Idle drifting only runs while the section is on screen.
  useEffect(() => {
    const el = root.current; if (!el) return
    el.classList.add('f-paused')
    const io = new IntersectionObserver(([e]) => el.classList.toggle('f-paused', !e.isIntersecting), { rootMargin: '120px' })
    io.observe(el); return () => io.disconnect()
  }, [])

  useGsap(() => {
    if (!motionOK) return
    gsap.fromTo('.f-title .ch', { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, stagger: 0.015, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: '.f-title', start: 'top 80%' } })
    gsap.fromTo('.f-tool', { y: 18, opacity: 0 }, { y: 0, opacity: 1, stagger: 0.04, duration: 0.8, ease: 'expo.out', scrollTrigger: { trigger: '.f-tools', start: 'top 88%' } })

    // Each card has its own choreography: it swings up out of depth, a light sweeps across it,
    // then its scene assembles piece by piece (drop / rise / pop / flip / slide).
    const timelines: gsap.core.Timeline[] = []
    gsap.utils.toArray<HTMLElement>('.fcard').forEach(card => {
      const q = (sel: string) => gsap.utils.toArray<HTMLElement>(card.querySelectorAll(sel))
      const tl = gsap.timeline({ paused: true })
      tl.fromTo(card, { rotateX: -42, y: 110, z: -220, opacity: 0, transformOrigin: '50% 100%' }, { rotateX: 0, y: 0, z: 0, opacity: 1, duration: 1.15, ease: 'expo.out' }, 0)
      const shine = card.querySelector('.f-shine')
      if (shine) tl.fromTo(shine, { xPercent: 0 }, { xPercent: 470, duration: 1.2, ease: 'power2.inOut' }, 0.4)
      const drop = q('.fx-drop'), rise = q('.fx-rise'), pop = q('.fx-pop'), flip = q('.fx-flip'), slide = q('.fx-slide')
      if (pop.length) tl.fromTo(pop, { scale: 0.55, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.9, ease: 'back.out(1.7)', stagger: 0.08 }, 0.3)
      if (drop.length) tl.fromTo(drop, { z: 240, y: -60, opacity: 0 }, { z: 0, y: 0, opacity: 1, duration: 0.85, ease: 'back.out(1.4)', stagger: 0.07 }, 0.42)
      if (rise.length) tl.fromTo(rise, { scaleY: 0, transformOrigin: '50% 100%' }, { scaleY: 1, duration: 0.85, ease: 'expo.out', stagger: 0.07 }, 0.4)
      if (flip.length) tl.fromTo(flip, { rotateY: -110, opacity: 0 }, { rotateY: 0, opacity: 1, duration: 1.2, ease: 'expo.out' }, 0.35)
      if (slide.length) tl.fromTo(slide, { x: -40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.8, ease: 'expo.out', stagger: 0.08 }, 0.5)
      ScrollTrigger.create({ trigger: card.parentElement, start: 'top 90%', once: true, onEnter: () => tl.play() })
      timelines.push(tl)
    })
    // safety net: jumping past the section still leaves every card fully assembled
    ScrollTrigger.create({ trigger: root.current, start: 'bottom bottom', onEnter: () => timelines.forEach(t => t.progress() < 1 && t.timeScale(3).play()) })

    // cursor spotlight drifting behind the cards (transform only)
    if (spot.current && root.current) {
      const sec = root.current, xTo = gsap.quickTo(spot.current, 'x', { duration: 0.9, ease: 'power3' }), yTo = gsap.quickTo(spot.current, 'y', { duration: 0.9, ease: 'power3' })
      const move = (e: PointerEvent) => { const r = sec.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom) return; xTo(e.clientX - r.left); yTo(e.clientY - r.top) }
      addEventListener('pointermove', move, { passive: true })
      return () => removeEventListener('pointermove', move)
    }
  }, root, [motionOK])

  return (
    <section ref={root} className="relative py-28 sm:py-40 overflow-hidden" aria-label="Features">
      {/* dotted backdrop that fades out toward the edges */}
      <div aria-hidden className="absolute inset-0 pointer-events-none opacity-70" style={{ backgroundImage: 'radial-gradient(var(--line-strong) 1px, transparent 1.2px)', backgroundSize: '24px 24px', maskImage: 'radial-gradient(ellipse 70% 60% at 50% 45%, black, transparent 75%)', WebkitMaskImage: 'radial-gradient(ellipse 70% 60% at 50% 45%, black, transparent 75%)' }} />
      {motionOK && <div ref={spot} aria-hidden className="absolute left-0 top-0 size-[620px] -ml-[310px] -mt-[310px] rounded-full pointer-events-none will-change-transform" style={{ background: 'radial-gradient(closest-side, color-mix(in srgb, var(--accent) 10%, transparent), transparent)' }} />}
      <div className="relative mx-auto max-w-[1280px] px-5 sm:px-8">
        <Eyebrow>What’s inside</Eyebrow>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="f-title text-[clamp(36px,5vw,72px)] leading-[0.98] tracking-[-0.04em] font-semibold max-w-[14ch]"><Split lines={['Nine tools that', 'work like *one.*']} /></h2>
          <p className="text-[15px] text-muted max-w-[34ch]">Every card below is live. Tilt it, tick it, flip it, start the timer.</p>
        </div>
        <ul className="f-tools mt-8 flex flex-wrap gap-2">
          {TOOLS.map((t, i) => <li key={t} className="f-tool inline-flex items-center gap-2 h-8 pl-2 pr-3.5 rounded-full border border-line bg-surface/80 text-[13px] text-ink-2"><span className="size-5 rounded-full grid place-items-center text-[10px] font-semibold tabular text-white" style={{ background: Object.values(C)[i % 6] }}>{i + 1}</span>{t}</li>)}
        </ul>
        <div className="mt-12" style={{ perspective: '1800px' }}>
          <div className="f-grid grid grid-cols-1 md:grid-cols-6 gap-5" style={{ transformStyle: 'preserve-3d' }}>
            <Card index="01" delay={0} span="md:col-span-3" tone={C.calc} kicker="Tasks" title="Tasks that know what’s urgent" body="Priorities, due dates and subjects, grouped into overdue, today and this week. Tick them off here." motionOK={motionOK}><TasksScene /></Card>
            <Card index="02" delay={1.5} span="md:col-span-3" tone={C.bio} kicker="Timetable" title="A week that spots clashes" body="Classes, labs and study blocks on one grid. Hover a block to lift it; overlaps pulse red." motionOK={motionOK}><TimetableScene /></Card>
            <Card index="03" delay={3} span="md:col-span-2" tone={C.chem} kicker="Focus" title="A real focus timer" body="Start, pause, reset. It keeps running across the app." motionOK={motionOK} dark><FocusScene dark /></Card>
            <Card index="04" delay={4.2} span="md:col-span-2" tone={C.phys} kicker="Goals" title="Goals for every horizon" body="Daily habits to term-long targets. Tap the card to flip it." motionOK={motionOK}><GoalsScene /></Card>
            <Card index="05" delay={2.2} span="md:col-span-2" tone={C.hist} kicker="Subjects" title="Subjects as the backbone" body="Every task and session belongs to a course. Pull a book to see its progress." motionOK={motionOK}><SubjectsScene /></Card>
            <Card index="06" delay={0.8} floor={false} span="md:col-span-6" tone={C.lit} kicker="Analytics" title="Analytics without the noise" body="Daily study time, subject balance and completion trends. Switch weeks or hover a bar." motionOK={motionOK}><AnalyticsScene /></Card>
          </div>
        </div>
      </div>
    </section>
  )
}
