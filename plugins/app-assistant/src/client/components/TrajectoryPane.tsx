import { eventText, relativeTime, TRACE_TYPES } from '../content'
import type { SessionEvent } from '../types'
import { Icon } from './Icon'

function traceKind(event: SessionEvent) {
  if (event.type.startsWith('tool/')) return 'tool'
  if (event.type.startsWith('approval/')) return 'approval'
  if (event.type === 'user/message') return (event.data?.source as { kind?: string } | undefined)?.kind === 'user' ? 'user' : 'context'
  return 'other'
}

export function TrajectoryPane({ events, onClose }: { events: SessionEvent[]; onClose(): void }) {
  const visible = events.filter((event) => TRACE_TYPES.has(event.type))
  return <aside className="as-trace" aria-label="Trajectory">
    <div className="as-trace-head"><Icon name="i-agent" /><span>Trajectory</span><button className="as-trace-close" type="button" onClick={onClose} aria-label="Close trajectory"><Icon name="i-x" /></button></div>
    <div className="as-trace-summary"><div className="as-stat"><b>{visible.filter((event) => event.type === 'turn/start').length}</b><span>turns</span></div><div className="as-stat"><b>{visible.filter((event) => event.type === 'tool/call').length}</b><span>tools</span></div><div className="as-stat"><b>{visible.filter((event) => event.type === 'approval/asked').length}</b><span>approvals</span></div></div>
    <div className="as-trace-list">
      {!visible.length && <p className="as-empty-side">No trajectory records in this session yet.</p>}
      {visible.map((event, index) => {
        const kind = traceKind(event)
        const name = event.type === 'tool/call' && event.data?.name ? String(event.data.name) : kind === 'context' ? 'runtime context' : event.type
        const body = eventText(event)
        return <div className="as-event" data-kind={kind} key={`${event.seq ?? index}-${event.type}`}><div className="as-event-type">{name}</div><div className="as-event-time">{relativeTime(event.time)} ago</div>{body && body !== '{}' && <pre>{body.slice(0, 900)}</pre>}</div>
      })}
    </div>
  </aside>
}