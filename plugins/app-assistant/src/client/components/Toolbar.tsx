import { useState } from 'react'
import { Icon } from './Icon'

interface ToolbarProps {
  title: string
  link: string
  sideOpen: boolean
  traceOpen: boolean
  logoUrl?: string
  onToggleSide(): void
  onToggleTrace(): void
  onRefresh(): void
}

export function Toolbar({ title, link, sideOpen, traceOpen, logoUrl, onToggleSide, onToggleTrace, onRefresh }: ToolbarProps) {
  const [logoBroken, setLogoBroken] = useState(false)
  return <header className="as-toolbar">
    {!sideOpen && <button className="as-icon-btn" type="button" onClick={onToggleSide} aria-label="Show session sidebar" aria-pressed={sideOpen}><Icon name="as-i-panel" /></button>}
    <div className="as-title">{title}</div>
    <div className="as-toolbar-brand" aria-hidden="true">
      {logoUrl && !logoBroken
        ? <img className="as-toolbar-logo" src={logoUrl} alt="" onError={() => setLogoBroken(true)} />
        : <><Icon name="i-magna" /><span>MAGNA</span></>}
    </div>
    <div className="as-status" data-state={link === 'live' ? 'live' : 'reconnecting'}><i /><span>{link === 'live' ? 'connected' : 'reconnecting'}</span></div>
    <button className="as-icon-btn" type="button" onClick={onRefresh} aria-label="Refresh session"><Icon name="i-reload" /></button>
    <button className="as-icon-btn" type="button" onClick={onToggleTrace} aria-label="Toggle trajectory" aria-pressed={traceOpen}><Icon name="i-agent" /></button>
  </header>
}