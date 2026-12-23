import { Suspense, useMemo, type ComponentType } from 'react'
import { MotionConfig } from 'motion/react'
import { useRoute, type AppRoute } from './lib/router'
import { page } from './lib/pages'
import { useSettings, reducedMotion } from './state/settings'
import { Toaster } from './components/ui/Toast'
import { ErrorBoundary } from './components/ErrorBoundary'
import { NotFound } from './pages/NotFound'

export default function App() {
  const route = useRoute(), kind = route === 'home' || route === 'missing' ? route : 'app'
  const Frame = useMemo(() => kind === 'home' ? page('landing') : kind === 'app' ? page('shell') : NotFound, [kind]) as ComponentType<{ route?: AppRoute }>
  useSettings() // re-render when motion preference changes
  return (
    <MotionConfig reducedMotion={reducedMotion() ? 'always' : 'never'}>
      <ErrorBoundary resetKey={route}>
        <Suspense fallback={<div className="boot">Margin</div>}>
          {kind === 'app' ? <Frame route={route as AppRoute} /> : <Frame />}
        </Suspense>
      </ErrorBoundary>
      <Toaster />
    </MotionConfig>
  )
}
