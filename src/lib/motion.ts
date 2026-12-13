import type { Transition, Variants } from 'motion/react'

/**
 * Motion language. One easing family, three durations.
 * The dashboard uses `calm` (short, small distances); the landing page may use `expressive`.
 */
export const ease = [0.22, 1, 0.36, 1] as const          // expo-out: confident, settles softly
export const easeInOut = [0.65, 0, 0.35, 1] as const
export const dur = { fast: 0.18, base: 0.32, slow: 0.6, story: 0.9 } as const

export const spring: Transition = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }
export const softSpring: Transition = { type: 'spring', stiffness: 260, damping: 30 }

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: dur.base, ease } },
}
export const fadeUpExpressive: Variants = {
  hidden: { opacity: 0, y: 28 },
  show: { opacity: 1, y: 0, transition: { duration: dur.slow, ease } },
}
export const stagger = (step = 0.05, delay = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: step, delayChildren: delay } },
})
export const pageTransition: Variants = {
  initial: { opacity: 0, y: 8 },
  enter: { opacity: 1, y: 0, transition: { duration: dur.base, ease } },
  exit: { opacity: 0, y: -4, transition: { duration: dur.fast, ease } },
}
