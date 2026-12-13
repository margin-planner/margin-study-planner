import { lazy, Suspense } from 'react'
import { MotionConfig } from 'motion/react'
import { useRoute } from './lib/router'
import { useSettings, reducedMotion } from './state/settings'
import { Toaster } from './components/ui/Toast'

const Landing = lazy(() => import('./pages/landing/Landing'))
const AppShell = lazy(() => import('./layouts/AppShell'))

export default function App() {
  const route = useRoute()
  useSettings() // re-render when motion preference changes
  return (
    <MotionConfig reducedMotion={reducedMotion() ? 'always' : 'never'}>
      <Suspense fallback={<div className="boot">Margin</div>}>
        {route === 'home' ? <Landing /> : <AppShell route={route} />}
      </Suspense>
      <Toaster />
    </MotionConfig>
  )
}
