import { startTransition, useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion, useMotionValueEvent, useScroll } from 'motion/react'
import { ArrowRight, Menu, Minus, Moon, Plus, Sun, X } from 'lucide-react'
import { navigate } from '../../lib/router'
import { Logo } from '../../components/brand/Logo'
import { Button, cx } from '../../components/ui'
import { ease } from '../../lib/motion'
import { applyAppearance, resolvedTheme, updateSettings, useSettings } from '../../state/settings'
import { Hero } from './Hero'
import { HowItWorks, Manifesto } from './Story'
import { Showcase } from './Showcase'
import { Benefits, FinalCta } from './Closing'
import { Features } from './Features'
import { Eyebrow, ScrollTrigger, Split, gsap, scrollToSection, setLandingMotion, startSmoothScroll, useGsap } from './motion'

const LINKS = [{ id: 'story', label: 'Story' }, { id: 'product', label: 'Product' }, { id: 'features', label: 'Features' }, { id: 'faq', label: 'FAQ' }]

/**
 * The landing page is one continuous, choreographed scroll:
 * 3D desk hero → manifesto → horizontal how-it-works → assembling product → features →
 * ink-mask benefits → FAQ → curtain CTA. Reduced motion gets a calm, static version.
 */
export default function Landing() {
  // The landing page is the showcase: it plays in full for everyone unless the visitor
  // has chosen "Reduce motion" (here or in Settings). The app pages keep following the device setting.
  const settings = useSettings()
  const motionOK = settings.motion !== 'reduced'
  useEffect(() => {
    document.documentElement.dataset.motion = motionOK ? 'full' : 'reduce'
    return () => applyAppearance()
  }, [motionOK, settings])
  // First the part people see; everything below follows as soon as that is on screen (or they start scrolling).
  const [rest, setRest] = useState(false)
  useEffect(() => {
    const show = () => startTransition(() => setRest(true)), t = setTimeout(show, matchMedia('(max-width: 767px)').matches ? 1200 : 300)
    addEventListener('scroll', show, { once: true, passive: true }); addEventListener('pointerdown', show, { once: true }); addEventListener('keydown', show, { once: true })
    return () => { clearTimeout(t); removeEventListener('scroll', show); removeEventListener('pointerdown', show); removeEventListener('keydown', show) }
  }, [])
  useEffect(() => { if (rest) ScrollTrigger.refresh() }, [rest])
  useEffect(() => (motionOK ? startSmoothScroll() : undefined), [motionOK])
  useEffect(() => {
    document.title = 'Margin — the calm study planner'
    window.scrollTo(0, 0)
    // fonts change line lengths; re-measure every trigger once they're in
    void document.fonts?.ready.then(() => ScrollTrigger.refresh())
    return () => { ScrollTrigger.getAll().forEach(t => t.kill()) }
  }, [])
  return (
    <MotionConfig reducedMotion={motionOK ? 'never' : 'always'}>
    <div className="bg-bg text-ink overflow-x-clip">
      <Nav />
      <Hero motionOK={motionOK} />
      {rest && <>
      <Manifesto motionOK={motionOK} />
      <HowItWorks motionOK={motionOK} />
      <Showcase motionOK={motionOK} />
      <div id="features" className="scroll-mt-16"><Features motionOK={motionOK} /></div>
      <Benefits motionOK={motionOK} />
      <Faq motionOK={motionOK} />
      <FinalCta motionOK={motionOK}><Footer motionOK={motionOK} /></FinalCta>
      </>}
    </div>
    </MotionConfig>
  )
}

/* ---------- navigation ---------- */
function Nav() {
  const { scrollY } = useScroll()
  const [scrolled, setScrolled] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const last = useRef(0)
  useMotionValueEvent(scrollY, 'change', v => { setScrolled(v > 12); setHidden(v > last.current && v > 600 && !menu); last.current = v })
  useSettings()
  const dark = resolvedTheme() === 'dark'
  const go = (id: string) => { setMenu(false); scrollToSection(id) }
  return (
    <motion.header initial={{ y: -24, opacity: 0 }} animate={{ y: hidden ? -80 : 0, opacity: 1 }} transition={{ duration: 0.5, ease }}
      className={cx('fixed top-0 inset-x-0 z-50 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] transition-[background,border-color] duration-300', scrolled ? 'bg-bg/95 border-b border-line' : 'border-b border-transparent')}>
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 h-16 flex items-center gap-6">
        <button onClick={() => scrollToSection()} aria-label="Margin, back to top"><Logo /></button>
        <nav aria-label="Sections" className="hidden md:block mx-auto" onMouseLeave={() => setHover(null)}>
          <ul className="flex items-center">
            {LINKS.map(l => (
              <li key={l.id} className="relative">
                <button onMouseEnter={() => setHover(l.id)} onFocus={() => setHover(l.id)} onClick={() => go(l.id)} className="relative z-10 px-4 h-9 text-[14px] text-ink-2 hover:text-ink transition-colors">{l.label}</button>
                {hover === l.id && <motion.span layoutId="nav-hover" className="absolute inset-0 rounded-full bg-surface-2 border border-line" transition={{ type: 'spring', stiffness: 450, damping: 36 }} />}
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto md:ml-0 flex items-center gap-1.5">
          <button aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })} className="size-10 grid place-items-center rounded-full text-muted hover:text-ink hover:bg-surface-2 transition-colors">{dark ? <Moon size={18} /> : <Sun size={18} />}</button>
          <Button size="sm" className="hidden sm:inline-flex h-9 rounded-full px-4" onClick={() => navigate('overview')}>Open planner <ArrowRight size={14} /></Button>
          <button className="md:hidden size-10 grid place-items-center rounded-full hover:bg-surface-2" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>{menu ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
      </div>
      <AnimatePresence>
        {menu && (
          <motion.nav aria-label="Sections" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="md:hidden overflow-hidden bg-bg border-b border-line">
            <ul className="px-5 py-3">
              {LINKS.map((l, i) => <motion.li key={l.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}><button onClick={() => go(l.id)} className="w-full text-left py-3 text-[17px] border-b border-line">{l.label}</button></motion.li>)}
              <li className="pt-4"><Button className="w-full" size="lg" onClick={() => navigate('overview')}>Open the planner</Button></li>
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </motion.header>
  )
}

/* ---------- FAQ ---------- */
const FAQS = [
  ['Is Margin free?', 'Yes. Everything on this page works today, without paying and without an account.'],
  ['Where is my data stored?', 'Without an account, only in this browser: your plans never leave your device. If you choose to sign in, they are also saved in your account, which only you can open. You can download everything from Settings at any time.'],
  ['Will it sync across devices?', 'Yes, if you sign in with your email under Settings. Your planner keeps working offline and catches up when you are back online. Signing in is optional.'],
  ['What’s the sample data?', 'A realistic demo term loads on your first visit so you can explore. Every sample item is labelled, and one button in Settings removes them all.'],
  ['Does it work on my phone?', 'Yes. The app has its own mobile navigation, a touch-friendly timetable and calendar, and readable charts on small screens.'],
  ['Can I turn the animations down?', 'Yes. Press “Reduce motion” at the bottom of the first screen or in the footer, and the 3D scene becomes a still illustration. Inside the planner, animations follow your device’s reduced-motion setting, and you can change that in Settings.'],
]
function Faq({ motionOK }: { motionOK: boolean }) {
  const [open, setOpen] = useState<number | null>(0)
  const root = useRef<HTMLElement>(null)
  useGsap(() => {
    if (!motionOK) return
    gsap.fromTo('.faq-h .ch', { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, stagger: 0.02, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: '.faq-h', start: 'top 80%' } })
    gsap.fromTo('.faq-item', { x: 40, opacity: 0 }, { x: 0, opacity: 1, stagger: 0.07, duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: '.faq-list', start: 'top 80%' } })
  }, root, [motionOK])
  return (
    <section ref={root} id="faq" className="py-28 sm:py-40 scroll-mt-16">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 grid lg:grid-cols-[1fr_1.4fr] gap-12">
        <div><Eyebrow>FAQ</Eyebrow><h2 className="faq-h text-[clamp(36px,4.6vw,64px)] leading-[1] tracking-[-0.04em] font-semibold"><Split lines={['Questions,', '*answered.*']} /></h2></div>
        <ul className="faq-list border-t border-line">
          {FAQS.map(([q, a], i) => { const on = open === i; return (
            <li key={q} className="faq-item border-b border-line">
              <h3><button aria-expanded={on} aria-controls={`faq-${i}`} onClick={() => setOpen(on ? null : i)} className="w-full flex items-center justify-between gap-6 py-6 text-left text-[18px] font-medium hover:text-accent transition-colors">
                {q}<motion.span animate={{ rotate: on ? 180 : 0 }} transition={{ duration: 0.4, ease }} className="size-9 flex-none rounded-full border border-line grid place-items-center">{on ? <Minus size={15} /> : <Plus size={15} />}</motion.span>
              </button></h3>
              <AnimatePresence initial={false}>
                {on && <motion.div id={`faq-${i}`} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden"><p className="pb-7 pr-12 text-[16px] text-ink-2 leading-relaxed">{a}</p></motion.div>}
              </AnimatePresence>
            </li>) })}
        </ul>
      </div>
    </section>
  )
}

/* ---------- footer (sits inside the closing curtain) ---------- */
function Footer({ motionOK }: { motionOK: boolean }) {
  const cols = [
    { title: 'Product', links: [['Overview', 'overview'], ['Tasks', 'tasks'], ['Timetable', 'timetable'], ['Calendar', 'calendar']] },
    { title: 'Study', links: [['Focus sessions', 'sessions'], ['Subjects', 'subjects'], ['Goals', 'goals'], ['Analytics', 'analytics']] },
  ] as const
  return (
    <footer className="border-t border-bg/10 text-bg">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 py-14 grid gap-10 sm:grid-cols-[1.5fr_1fr_1fr]">
        <div><span className="font-display text-[30px]">Margin</span><p className="mt-3 text-[14px] text-bg/60 max-w-[32ch]">A calm, private study planner for students. Made to be opened every morning.</p></div>
        {cols.map(c => (
          <div key={c.title}><p className="text-[13px] font-semibold mb-3">{c.title}</p><ul className="space-y-2">{c.links.map(([l, r]) => <li key={r}><button onClick={() => navigate(r)} className="text-[14px] text-bg/60 hover:text-bg transition-colors">{l}</button></li>)}</ul></div>
        ))}
      </div>
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 py-6 border-t border-bg/10 flex flex-wrap gap-4 justify-between text-[12.5px] text-bg/70">
        <span>© {new Date().getFullYear()} Margin. A student project.</span>
        <span className="flex gap-5">
          <button onClick={() => setLandingMotion(!motionOK)} className="hover:text-bg">{motionOK ? 'Reduce motion' : 'Turn animations on'}</button>
          <button onClick={() => navigate('preferences')} className="min-h-6 hover:text-bg">Settings & data</button>
          <a href="./privacy.html" className="min-h-6 hover:text-bg">Privacy</a>
        </span>
      </div>
    </footer>
  )
}
