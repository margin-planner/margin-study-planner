import { useEffect } from 'react'
import { navigate } from '../lib/router'
import { Button } from '../components/ui'

export function NotFound() {
  useEffect(() => { document.title = 'Page not found · Margin' }, [])
  return (
    <main className="min-h-dvh grid place-items-center px-6 text-center">
      <div><h1 className="font-display text-[44px] leading-none">Nothing on this page.</h1><p className="mt-3 text-muted">The address may be mistyped, or the page has moved.</p>
        <div className="mt-6 flex justify-center gap-2"><Button onClick={() => navigate('overview')}>Open the planner</Button><Button variant="secondary" onClick={() => navigate('home')}>Home</Button></div></div>
    </main>
  )
}
