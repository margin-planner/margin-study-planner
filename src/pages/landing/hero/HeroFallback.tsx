import { useEffect, useRef } from 'react'

/**
 * CSS-3D version of the study desk. Shown while the WebGL scene loads, and on devices
 * without WebGL or with reduced motion. Same composition, so the swap is seamless.
 */
const C = { calc: '#3445e8', bio: '#0f8f7e', chem: '#d0652a', hist: '#b8407a', lit: '#7458e8', phys: '#2b86c9' }

export function HeroFallback({ still = false }: { still?: boolean }) {
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (still) return
    let raf = 0, tx = 0, ty = 0, x = 0, y = 0
    const move = (e: PointerEvent) => { tx = (e.clientX / innerWidth - 0.5) * 2; ty = (e.clientY / innerHeight - 0.5) * 2 }
    const tick = () => { x += (tx - x) * 0.08; y += (ty - y) * 0.08; if (stage.current) stage.current.style.transform = `rotateX(${52 - y * 5}deg) rotateZ(${-28 + x * 6}deg)`; raf = requestAnimationFrame(tick) }
    addEventListener('pointermove', move); raf = requestAnimationFrame(tick)
    return () => { removeEventListener('pointermove', move); cancelAnimationFrame(raf) }
  }, [still])
  const tile = (day: string, num: string, label: string, color: string, style: React.CSSProperties) => (
    <div className="absolute w-[92px] h-[108px] rounded-[10px] bg-[#fbf8f1] shadow-[0_18px_40px_-14px_rgba(40,30,15,.35)] overflow-hidden" style={style}>
      <div className="h-[22px] px-2 text-[11px] font-semibold text-white flex items-center" style={{ background: color }}>{day}</div>
      <div className="px-2 font-display text-[44px] leading-none text-[#1b1916] mt-1">{num}</div>
      <div className="px-2 text-[10px] font-semibold mt-1" style={{ color }}>{label}</div>
    </div>
  )
  return (
    <div className="absolute inset-0 grid place-items-center pointer-events-none" aria-hidden style={{ perspective: '1600px' }}>
      <div ref={stage} className="relative w-[440px] h-[300px] max-sm:scale-[.72]" style={{ transformStyle: 'preserve-3d', transform: 'rotateX(52deg) rotateZ(-28deg)' }}>
        <div className="absolute inset-0 rounded-[18px] bg-accent shadow-[0_40px_80px_-20px_rgba(40,30,15,.45)]" style={{ transform: 'translateZ(0px)' }} />
        {[0, 1].map(s => (
          <div key={s} className="absolute top-[10px] bottom-[10px] w-[206px] rounded-[10px] bg-[#fbf8f1] p-4" style={{ left: s ? 224 : 10, transform: 'translateZ(10px)' }}>
            {s === 0 ? (
              <>
                <p className="text-[9px] tracking-wide text-[#8d867c]">MONDAY</p><p className="font-display text-[36px] leading-none text-[#1b1916]">14 <i className="text-[18px] text-accent">october</i></p>
                {['Problem set 7', 'Lab report', 'Read ch. 12', 'Essay outline'].map((t, i) => <div key={t} className="flex items-center gap-2 mt-3 text-[11px] text-[#1b1916]"><span className="size-3 rounded-[3px] border border-black/30" style={{ background: i < 2 ? C.calc : 'transparent', borderColor: i < 2 ? C.calc : undefined }} /><span className={i < 2 ? 'line-through text-[#8d867c]' : ''}>{t}</span></div>)}
              </>
            ) : (
              <div className="grid grid-cols-5 gap-1.5 h-full pt-5">
                {[[C.calc, 2], [C.chem, 2], [C.calc, 1], [C.phys, 2], [C.bio, 2]].map(([c, h], i) => <div key={i} className="flex flex-col gap-1.5">{Array.from({ length: 4 }, (_, j) => <div key={j} className="rounded-[4px]" style={{ height: j === 1 ? 18 * (h as number) : 16, background: j === 1 ? c as string : 'rgba(27,25,22,.06)', transform: j === 1 ? 'translateZ(14px)' : undefined }} />)}</div>)}
              </div>
            )}
          </div>
        ))}
        <div className="absolute -right-24 -top-24 size-[120px] rounded-full bg-[#1b1916] grid place-items-center shadow-xl" style={{ transform: 'translateZ(140px) rotateX(-52deg)' }}>
          <div className="size-[104px] rounded-full bg-[#fbf8f1] relative"><span className="absolute left-1/2 bottom-1/2 w-[3px] h-[34px] -ml-[1.5px] origin-bottom rotate-[40deg] rounded bg-[#1b1916]" /><span className="absolute left-1/2 bottom-1/2 w-[2px] h-[44px] -ml-px origin-bottom rotate-[200deg] rounded bg-accent" /></div>
        </div>
        {tile('TUE', '15', 'Calc quiz', C.calc, { left: -150, top: 30, transform: 'translateZ(160px) rotateX(-52deg) rotateY(18deg)' })}
        {tile('THU', '17', 'Lab report', C.bio, { right: -170, bottom: 10, transform: 'translateZ(90px) rotateX(-52deg) rotateY(-16deg)' })}
        {tile('FRI', '18', 'Midterm', C.chem, { left: 160, top: -170, transform: 'translateZ(220px) rotateX(-52deg)' })}
      </div>
    </div>
  )
}
