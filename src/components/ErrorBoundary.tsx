import { Component, type ReactNode } from 'react'
import { describe, noteProblem } from '../lib/problems'
import { Button } from './ui'

/** Shows a way out instead of a blank page when a page crashes or its file can't be loaded. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error(error); noteProblem('page', describe(error)) }
  componentDidUpdate(prev: { resetKey?: string }) { if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null }) }
  render() {
    if (!this.state.error) return this.props.children
    const missing = /dynamically imported module|importing a module|module script|Unable to preload/i.test(this.state.error.message)
    return (
      <div className="min-h-[50vh] grid place-items-center px-6 text-center" role="alert">
        <div className="max-w-[40ch]">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{missing ? "This page didn't load" : 'Something went wrong'}</h1>
          <p className="text-muted mt-2 text-[14.5px]">{missing ? 'Your connection may have dropped, or Margin was just updated.' : 'This page hit a problem.'} Your planner is safe: it is saved on this device.</p>
          <div className="mt-5 flex justify-center gap-2"><Button onClick={() => location.reload()}>Reload</Button><Button variant="secondary" onClick={() => { location.hash = 'overview'; this.setState({ error: null }) }}>Go to Overview</Button></div>
        </div>
      </div>
    )
  }
}
