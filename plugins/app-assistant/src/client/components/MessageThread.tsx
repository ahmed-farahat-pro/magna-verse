import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { attachedNamesFromContent, fileKind, imageBlocks } from '../content'
import type { RenderedTurn } from '../conversation'
import { buildTurns } from '../conversation'
import { useObjectUrl } from '../hooks'
import { RichContent } from '../RichContent'
import { formatTokens } from './ComposerMenus'
import type { ContentBlock, LiveTurn, SessionEvent } from '../types'
import { ActivityTrace } from './ActivityTrace'
import { Icon } from './Icon'
import { MessageActions } from './MessageActions'

/** Distance from the floor that still counts as reading the newest output. */
const FOLLOW_THRESHOLD = 28

export interface PendingUserMessage {
  id: string
  text: string
  files: File[]
}

function MessageFileList({ names }: { names: string[] }) {
  if (!names.length) return null
  return <div className="as-message-files">{names.map((name) => <span className="as-message-file" key={name}><Icon name="as-i-paperclip" /><span>{name}</span></span>)}</div>
}

function StoredImage({ sessionId, block }: { sessionId: string; block: ContentBlock }) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const attachment = block.attachment
    if (!attachment) return
    let disposed = false
    let objectUrl = ''
    window.MVDsh.rpc<{ data: string }>('session.attachment', { sessionId, attachmentId: attachment.attachmentId }).then((value) => {
      if (disposed) return
      const bytes = Uint8Array.from(atob(value.data), (character) => character.charCodeAt(0))
      objectUrl = URL.createObjectURL(new Blob([bytes], { type: attachment.mediaType }))
      setSrc(objectUrl)
    }).catch(() => { if (!disposed) setFailed(true) })
    return () => { disposed = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [block, sessionId])
  if (failed) return <span className="as-image-missing">{block.attachment?.name || 'Image unavailable'}</span>
  return src ? <img src={src} alt={block.attachment?.name || 'Attached image'} /> : <span className="as-image-loading" aria-label="Loading image" />
}

function PendingImage({ file }: { file: File }) {
  const src = useObjectUrl(file)
  return src ? <img src={src} alt={file.name} /> : null
}

function UserMessage({ text, content, files, sessionId }: { text: string; content?: unknown; files?: File[]; sessionId: string | null }) {
  const stored = imageBlocks(content)
  const images = (files || []).filter((file) => fileKind(file) === 'image')
  const names = files ? files.map((file) => file.name) : attachedNamesFromContent(content)
  return <div className="as-msg" data-role="user">
    <div className="as-user-stack">
      <div className="as-bubble">{text || 'Attached files'}</div>
      <MessageFileList names={names} />
      {(stored.length > 0 || images.length > 0) && <div className="as-image-gallery">
        {sessionId && stored.map((block, index) => <StoredImage key={block.attachment?.attachmentId || index} sessionId={sessionId} block={block} />)}
        {images.map((file) => <PendingImage key={`${file.name}-${file.lastModified}`} file={file} />)}
      </div>}
      {text && <MessageActions text={text} align="end" />}
    </div>
    <span className="as-avatar" aria-hidden="true">YOU</span>
  </div>
}

export function ErrorNotice({ message, onOpenTrajectory }: { message: string; onOpenTrajectory(): void }) {
  return <div className="as-error" role="alert">
    <strong>Response failed</strong>
    <p>{message} Check Trajectory for the full event record.</p>
    <button type="button" onClick={onOpenTrajectory}>Open Trajectory</button>
  </div>
}

/** A harness command run: one compact line while running, outcome after. */
function CommandEntry({ turn }: { turn: RenderedTurn }) {
  const command = turn.command!
  const [expanded, setExpanded] = useState(false)
  return <div className="as-turn">
    <div className="as-msg" data-role="command" data-status={command.status}>
      <span className="as-badge" aria-hidden="true"><Icon name="as-i-slash" /></span>
      <div className="as-body as-command-body">
        <div className="as-command-line">
          <strong>{command.name}</strong>
          {command.args && <code>{command.args}</code>}
          {command.status === 'running' && <span className="as-command-state">Running…</span>}
          {command.status === 'error' && !command.compaction && <span className="as-command-state">Failed</span>}
        </div>
        {command.compaction && <button
          type="button"
          className="as-compaction-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? 'Hide' : 'Show'} compaction · {command.compaction.items} history items (~{formatTokens(command.compaction.tokens)} tokens)
        </button>}
        {expanded && command.compaction?.summary
          ? <div className="as-compaction-summary"><RichContent markdown={command.compaction.summary} /></div>
          : null}
        {!expanded && command.text && !command.compaction && <p className="as-command-text">{command.text}</p>}
      </div>
    </div>
  </div>
}

/** One exchange. Streaming and settled turns share this renderer so they never diverge. */
function Turn({ turn, sessionId, modelLabel, onOpenTrajectory, onBranch }: { turn: RenderedTurn; sessionId: string | null; modelLabel: string; onOpenTrajectory(): void; onBranch(atSeq: number): void }) {
  if (turn.command) return <CommandEntry turn={turn} />
  const last = turn.segments[turn.segments.length - 1]
  // Interim narration stays in the trace: prose only becomes the answer once the
  // turn settles, or when the turn never did any reasoning or tool work at all.
  const working = turn.segments.some((segment) => segment.kind !== 'text')
  const closing = last && last.kind === 'text' && (turn.done || !working) ? last : null
  const answer = closing ? closing.text : (turn.segments.length ? '' : turn.text)
  const trace = closing ? turn.segments.slice(0, -1) : turn.segments
  const facts = [turn.meta, modelLabel].filter(Boolean)
  return <div className="as-turn">
    {turn.user && <UserMessage text={turn.user.text} content={turn.user.content} sessionId={sessionId} />}
    <div className="as-msg" data-role="assistant">
      <span className="as-badge" aria-hidden="true"><Icon name="i-magna" /></span>
      <div className="as-body">
        <ActivityTrace segments={trace} running={!turn.done} phase={turn.phase} startedAt={turn.startedAt} elapsedMs={turn.durationMs} />
        {answer && <RichContent markdown={answer} streaming={!turn.done} />}
        {turn.error && <ErrorNotice message={turn.error} onOpenTrajectory={onOpenTrajectory} />}
        {turn.done && (answer || turn.error) && <MessageActions
          text={answer || turn.error || ''}
          time={turn.startedAt + turn.durationMs}
          runMs={turn.durationMs}
          facts={facts}
          {...turn.anchorSeq === null ? {} : { onBranch: () => onBranch(turn.anchorSeq as number) }}
        />}
      </div>
    </div>
  </div>
}
function Welcome({ ready, markUrl, onStarter }: { ready: boolean; markUrl?: string; onStarter(text: string): void }) {
  const [markBroken, setMarkBroken] = useState(false)
  return <div className="as-welcome"><div className="as-welcome-inner">
    <div className="as-mark-stage">
      {markUrl && !markBroken
        ? <img className="as-mark" src={markUrl} alt="" onError={() => setMarkBroken(true)} />
        : <Icon name="i-magna" className="as-mark" />}
    </div>
    <h2>{ready ? 'This thread is ready' : 'How can Magna help?'}</h2>
    <p>{ready ? 'Choose a model and ask Magna to reason, retrieve, write, or build.' : 'Private models, durable context, and the full harness behind one conversation.'}</p>
    <div className="as-starters">
      <button type="button" onClick={() => onStarter('Summarize the current project and surface the three highest risks.')}>Summarize this project</button>
      <button type="button" onClick={() => onStarter('Create an implementation plan with milestones and owners.')}>Plan the next move</button>
      <button type="button" onClick={() => onStarter('Analyze the available data and show the key relationships as a Mermaid diagram.')}>Map the system</button>
    </div>
  </div></div>
}

interface MessageThreadProps {
  events: SessionEvent[]
  live: LiveTurn | null
  pending: PendingUserMessage | null
  sessionId: string | null
  modelLabel: string
  loading: boolean
  markUrl?: string
  onStarter(text: string): void
  onOpenTrajectory(): void
  onBranch(atSeq: number): void
}

export function MessageThread({ events, live, pending, sessionId, modelLabel, loading, markUrl, onStarter, onOpenTrajectory, onBranch }: MessageThreadProps) {
  const reducedMotion = useReducedMotion()
  const threadRef = useRef<HTMLDivElement>(null)
  const flowRef = useRef<HTMLDivElement>(null)
  const pinnedRef = useRef(true)
  const observedTopRef = useRef(0)
  const [pinned, setPinned] = useState(true)
  const history = useMemo(() => buildTurns(events), [events])

  const turns = useMemo(() => {
    if (!live) return history
    const settled = live.turn === null ? history : history.filter((turn) => turn.turn !== live.turn)
    const carried = live.turn === null ? undefined : history.find((turn) => turn.turn === live.turn)
    const liveTurn: RenderedTurn = {
      key: `live-${live.startedAt}`,
      turn: live.turn,
      user: carried?.user ?? (pending ? { text: pending.text, content: null } : null),
      reasoning: live.reasoning,
      thinking: live.thinking,
      thinkMs: live.thinkMs,
      durationMs: live.durationMs,
      startedAt: live.startedAt,
      anchorSeq: null,
      tools: live.tools,
      segments: live.segments,
      text: live.text,
      error: live.error,
      meta: carried?.meta ?? '',
      phase: live.phase,
      done: live.done,
    }
    return [...settled, liveTurn]
  }, [history, live, pending])

  const showPendingOnly = Boolean(pending && !live)
  const showThread = !loading && (turns.length > 0 || Boolean(pending))

  const toBottom = useCallback(() => {
    const thread = threadRef.current
    if (!thread) return
    thread.scrollTop = thread.scrollHeight
    observedTopRef.current = thread.scrollTop
    pinnedRef.current = true
    setPinned(true)
  }, [])

  // Only a real reader gesture hands over follow ownership; growth from
  // streamed tokens keeps the thread pinned to the newest line.
  const onScroll = useCallback(() => {
    const thread = threadRef.current
    if (!thread) return
    const floor = Math.max(0, thread.scrollHeight - thread.clientHeight)
    const movedByReader = Math.abs(thread.scrollTop - Math.min(observedTopRef.current, floor)) > 0.5
    const next = movedByReader ? floor - thread.scrollTop <= FOLLOW_THRESHOLD : pinnedRef.current
    observedTopRef.current = thread.scrollTop
    if (next === pinnedRef.current) return
    pinnedRef.current = next
    setPinned(next)
  }, [])

  useLayoutEffect(() => {
    const flow = flowRef.current
    if (!showThread || !flow || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => { if (pinnedRef.current) toBottom() })
    observer.observe(flow)
    return () => observer.disconnect()
  }, [showThread, toBottom])

  // A new prompt always wins back the bottom, however far the reader scrolled.
  useLayoutEffect(() => { if (showThread) toBottom() }, [pending?.id, sessionId, showThread, toBottom])

  if (loading) return <div className="as-thread"><div className="as-loading">Loading conversation...</div></div>
  if (!turns.length && !pending) return <div className="as-thread"><Welcome ready={Boolean(sessionId)} markUrl={markUrl} onStarter={onStarter} /></div>

  const entrance = reducedMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 } }
    : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.26, ease: [0.16, 1, 0.3, 1] as const } }

  return <div ref={threadRef} className="as-thread" onScroll={onScroll}>
    <div className="as-flow" ref={flowRef}>
      <AnimatePresence initial={false}>
        {turns.map((turn) => <motion.div key={turn.key} {...entrance}>
          <Turn turn={turn} sessionId={sessionId} modelLabel={modelLabel} onOpenTrajectory={onOpenTrajectory} onBranch={onBranch} />
        </motion.div>)}
        {showPendingOnly && pending && <motion.div key={pending.id} {...entrance}>
          <div className="as-turn"><UserMessage text={pending.text} files={pending.files} sessionId={sessionId} /></div>
        </motion.div>}
      </AnimatePresence>
    </div>
    <AnimatePresence>
      {!pinned && <motion.button
        type="button"
        className="as-jump"
        aria-label="Scroll to the newest message"
        onClick={toBottom}
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.94 }}
        animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.94 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      ><Icon name="as-i-chev-d" /></motion.button>}
    </AnimatePresence>
  </div>
}
