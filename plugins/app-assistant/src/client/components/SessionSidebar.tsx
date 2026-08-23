import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { relativeTime, sessionTitle } from '../content'
import type { SessionSummary } from '../types'
import { Icon } from './Icon'

/** Rows shown before the list asks to be expanded, matching the dsh sidebar. */
const COLLAPSED_ROWS = 8

interface RowMenuProps {
  anchor: DOMRect
  base: DOMRect
  onRename(): void
  onFork(): void
  onArchive(): void
  onClose(): void
}

function RowMenu({ anchor, base, onRename, onFork, onArchive, onClose }: RowMenuProps) {
  const menu = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ left: number; top: number } | null>(null)

  // Positioned from rect deltas, not viewport coordinates: the OS window is a
  // transformed ancestor, which would make `fixed` resolve against it instead.
  // Flips above the anchor when the viewport's bottom strip is too tight, since
  // the host's docked widgets (companion, quick-launch) sit fixed there and
  // would otherwise cover the menu even though it stays inside the sidebar.
  useLayoutEffect(() => {
    const node = menu.current
    if (!node) return
    const size = node.getBoundingClientRect()
    const RESERVED_BOTTOM = 140
    const spaceBelow = window.innerHeight - anchor.bottom - RESERVED_BOTTOM
    const openUp = spaceBelow < size.height && anchor.top - base.top > size.height + 16
    setBox({
      left: Math.max(6, Math.min(anchor.right - base.left - 4, base.width - 10)),
      top: openUp
        ? Math.max(6, anchor.top - base.top - size.height - 4)
        : Math.max(6, Math.min(anchor.bottom - base.top + 4, base.height - size.height - 8)),
    })
  }, [anchor, base])

  useEffect(() => {
    const away = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) onClose() }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key) }
  }, [onClose])

  return <div
    ref={menu}
    className="as-row-menu"
    role="menu"
    style={{ left: box?.left ?? -9999, top: box?.top ?? -9999, visibility: box ? 'visible' : 'hidden' }}
  >
    <button type="button" role="menuitem" onClick={onRename}><Icon name="as-i-pencil" /><span>Rename</span></button>
    <button type="button" role="menuitem" onClick={onFork}><Icon name="as-i-branch" /><span>Fork session</span></button>
    <button type="button" role="menuitem" onClick={onArchive}><Icon name="as-i-archive" /><span>Archive session</span></button>
  </div>
}

interface SessionRowProps {
  summary: SessionSummary
  current: boolean
  renaming: boolean
  onOpen(): void
  onMenu(anchor: DOMRect): void
  onRename(title: string): void
  onCancelRename(): void
}

function SessionRow({ summary, current, renaming, onOpen, onMenu, onRename, onCancelRename }: SessionRowProps) {
  const [draft, setDraft] = useState(() => sessionTitle(summary))
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!renaming) return
    setDraft(sessionTitle(summary))
    field.current?.focus()
    field.current?.select()
  }, [renaming, summary])

  if (renaming) {
    return <div className="as-session-row">
      <input
        ref={field}
        className="as-session-rename"
        value={draft}
        aria-label="Session title"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => onRename(draft)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); onRename(draft) }
          if (event.key === 'Escape') { event.preventDefault(); onCancelRename() }
        }}
      />
    </div>
  }

  return <div className="as-session-row">
    <button type="button" className="as-session" aria-current={current} onClick={onOpen}>
      <span className="as-session-title">{sessionTitle(summary)}</span>
      {summary.running ? <i className="as-running as-session-time" /> : <span className="as-session-meta as-session-time">{relativeTime(summary.updatedAt)}</span>}
      <span className="as-session-meta">{summary.sessionId.slice(8, 16)}</span>
    </button>
    <button
      type="button"
      className="as-session-more"
      aria-label={`Actions for ${sessionTitle(summary)}`}
      onClick={(event) => onMenu(event.currentTarget.getBoundingClientRect())}
    ><Icon name="as-i-more" /></button>
  </div>
}

interface SessionSidebarProps {
  sessions: SessionSummary[]
  currentId: string | null
  query: string
  logoUrl?: string
  open: boolean
  onQuery(value: string): void
  onOpen(id: string): void
  onNew(): void
  onClose(): void
  onRename(id: string, title: string): void
  onFork(id: string): void
  onArchive(id: string): void
}

/** Matches the dsh sidebar's resize bounds. */
const MIN_WIDTH = 200
const MAX_WIDTH = 420
const DEFAULT_WIDTH = 260

export function SessionSidebar({ sessions, currentId, query, logoUrl, open, onQuery, onOpen, onNew, onClose, onRename, onFork, onArchive }: SessionSidebarProps) {
  const [showAll, setShowAll] = useState(false)
  const [menu, setMenu] = useState<{ id: string; anchor: DOMRect; base: DOMRect } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [logoBroken, setLogoBroken] = useState(false)
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const aside = useRef<HTMLElement>(null)

  const closeMenu = useCallback(() => setMenu(null), [])

  const startResize = useCallback((event: ReactPointerEvent) => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = aside.current?.getBoundingClientRect().width ?? width
    const move = (moveEvent: PointerEvent) => {
      setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + (moveEvent.clientX - startX))))
    }
    const up = () => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
  }, [width])

  // A search already narrows the list; capping it again would hide matches.
  const capped = !query.trim() && !showAll && sessions.length > COLLAPSED_ROWS
  const visible = capped ? sessions.slice(0, COLLAPSED_ROWS) : sessions
  const hidden = sessions.length - COLLAPSED_ROWS

  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const groups = [
    ['Today', visible.filter((item) => item.updatedAt >= startToday)],
    ['Yesterday', visible.filter((item) => item.updatedAt < startToday && item.updatedAt >= startToday - 86_400_000)],
    ['Earlier', visible.filter((item) => item.updatedAt < startToday - 86_400_000)],
  ] as const

  return <aside className="as-side" aria-label="Sessions" ref={aside} style={open ? { width } : undefined}>
    <div className="as-side-top">
      <div className="as-side-brand">
        {logoUrl && !logoBroken
          ? <img className="as-side-logo" src={logoUrl} alt="MagnaVERSE" onError={() => setLogoBroken(true)} />
          : <><Icon name="i-magna" className="as-side-mark" /><span className="as-side-word">Magna<b>VERSE</b></span></>}
        <button className="as-side-collapse" type="button" onClick={onClose} aria-label="Collapse sidebar" title="Collapse sidebar"><Icon name="as-i-panel" /></button>
      </div>
      <div className="as-side-actions">
        <button className="as-new" type="button" onClick={onNew}><Icon name="i-plus" /><span>New chat</span></button>
      </div>
      <input className="as-search" type="search" value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search sessions" aria-label="Search sessions" />
    </div>
    <div className="as-list">
      {!sessions.length && <p className="as-empty-side">No sessions match. Start a new chat or change the search.</p>}
      {groups.map(([label, rows]) => rows.length > 0 && <div key={label} className="as-session-group">
        <div className="as-group">{label}</div>
        {rows.map((summary) => <SessionRow
          key={summary.sessionId}
          summary={summary}
          current={summary.sessionId === currentId}
          renaming={renaming === summary.sessionId}
          onOpen={() => onOpen(summary.sessionId)}
          onMenu={(anchor) => setMenu({ id: summary.sessionId, anchor, base: aside.current?.getBoundingClientRect() ?? new DOMRect() })}
          onRename={(title) => { setRenaming(null); if (title.trim() && title.trim() !== sessionTitle(summary)) onRename(summary.sessionId, title.trim()) }}
          onCancelRename={() => setRenaming(null)}
        />)}
      </div>)}
      {sessions.length > COLLAPSED_ROWS && !query.trim() && <button type="button" className="as-side-more" onClick={() => setShowAll((open) => !open)}>
        {capped ? `Show ${hidden} more session${hidden === 1 ? '' : 's'}` : 'Show less'}
      </button>}
    </div>
    <div className="as-side-resizer" onPointerDown={startResize} role="separator" aria-orientation="vertical" aria-label="Resize sidebar" />
    {menu && <RowMenu
      anchor={menu.anchor}
      base={menu.base}
      onClose={closeMenu}
      onRename={() => { setRenaming(menu.id); closeMenu() }}
      onFork={() => { onFork(menu.id); closeMenu() }}
      onArchive={() => { onArchive(menu.id); closeMenu() }}
    />}
  </aside>
}