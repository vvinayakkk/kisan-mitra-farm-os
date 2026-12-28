import { RefreshCw } from 'lucide-react'
import { Component, type ReactNode } from 'react'
import { forget } from '../lib/api'
import { useApp } from '../state'
import { Empty } from './Ui'

/** Keeps the rest of the app alive when one page breaks, and drops the saved copies that may have broken it. */
export class Crash extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  componentDidCatch() { forget() }
  render() { return this.state.broken ? <Broken /> : this.props.children }
}

function Broken() {
  const { t } = useApp()
  return <div className="page"><Empty art="cloud" text={t.tryAgain}><button type="button" className="btn" onClick={() => window.location.reload()}><RefreshCw size={17} />{t.refresh}</button></Empty></div>
}
