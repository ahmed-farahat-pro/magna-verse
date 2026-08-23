import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { toolSummary } from '../content'
import { RichContent } from '../RichContent'
import type { LiveTool, TurnSegment } from '../types'
import { Icon } from './Icon'

const OUTPUT_LIMIT = 4000

function ToolIo({ label, body, empty }: { label: string; body?: string; empty?: string }) {
  return <div className="as-work-io">
    <span className="as-work-io-label">{label}</span>
    {body === undefined ? <p className="as-work-io-empty">{empty}</p> : <pre className="as-work-io-body">{body}</pre>}
  </div>
}

function ToolRow({ tool }: { tool: LiveTool }) {
  const [open, setOpen] = useState(false)
  const { title, subject, input } = toolSummary(tool)
  const output = tool.result.length > OUTPUT_LIMIT ? `${tool.result.slice(0, OUTPUT_LIMIT)}\n\n… output truncated` : tool.result
  return <div className="as-work-tool" data-state={tool.state}>
    <button type="button" className="as-work-tool-head" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <span className="as-dot" data-state={tool.state} />
      <span className="as-work-tool-name">{title}</span>
      {subject && <span className="as-work-tool-subject">{subject}</span>}
      <span className="as-work-tool-state">{tool.state === 'running' ? (tool.name === 'ask_user_question' ? 'waiting' : 'running') : tool.state === 'error' ? 'failed' : 'done'}</span>
    </button>
    {open && <div className="as-work-tool-body">
      <ToolIo label="Input" body={input} />
      <ToolIo
        label="Output"
        {...output ? { body: output } : { empty: tool.state === 'running' ? 'Still running.' : 'The tool recorded no output.' }}
      />
    </div>}
  </div>
}

function ReasoningRow({ text, streaming }: { text: string; streaming: boolean }) {
  return <div className="as-work-think">
    <span className="as-work-rail" aria-hidden="true" />
    <p className="as-work-think-text">{text}{streaming && <span className="as-reasoning-caret" aria-hidden="true" />}</p>
  </div>
}

interface ActivityTraceProps {
  segments: TurnSegment[]
  running: boolean
  phase: string
  startedAt: number
  elapsedMs: number
}

/**
 * The chronological record of one turn: reasoning, tool calls, and any interim
 * prose in the order the harness emitted them. It opens while the turn streams
 * and folds itself away when the answer lands, unless the reader took control.
 */
export function ActivityTrace({ segments, running, phase, startedAt, elapsedMs }: ActivityTraceProps) {
  const reducedMotion = useReducedMotion()
  const [expanded, setExpanded] = useState(running)
  const [elapsed, setElapsed] = useState(elapsedMs)
  const touched = useRef(false)

  useEffect(() => {
    if (touched.current) return
    setExpanded(running)
  }, [running])

  useEffect(() => {
    if (!running) { setElapsed(elapsedMs); return }
    let frame = 0
    let painted = 0
    const tick = (now: number) => {
      if (now - painted > 80) {
        setElapsed(Math.max(0, Date.now() - startedAt))
        painted = now
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [elapsedMs, running, startedAt])

  if (!segments.length && !running) return null

  const seconds = ((running ? elapsed : elapsedMs) / 1000).toFixed(1)
  const steps = segments.length
  const label = running ? phase || 'Working' : `Worked for ${seconds}s`
  const failures = segments.filter((segment) => segment.kind === 'tool' && segment.tool.state === 'error').length

  return (
    <div className="as-work" data-running={running} data-open={expanded}>
      <button
        type="button"
        className="as-work-head"
        aria-expanded={expanded}
        onClick={() => { touched.current = true; setExpanded((open) => !open) }}
      >
        <motion.span
          className="as-thought-chevron"
          animate={{ rotate: expanded ? 90 : 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          <Icon name="as-i-chev-r" />
        </motion.span>
        <span className="as-dot" data-state={running ? 'running' : 'done'} />
        <span className="as-thought-label">{label}</span>
        {running ? <span className="as-thought-time">{seconds}s</span> : null}
        {steps > 0 && <span className="as-work-count">{steps} step{steps === 1 ? '' : 's'}</span>}
        {failures > 0 && <span className="as-work-count" data-tone="error">{failures} failed</span>}
        <span className="as-reasoning-toggle">{expanded ? 'Hide' : 'Show'}</span>
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            className="as-work-shell"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reducedMotion ? 0.08 : 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="as-work-body" data-running={running}>              {segments.map((segment, index) => {
                if (segment.kind === 'tool') return <ToolRow key={segment.id} tool={segment.tool} />
                if (segment.kind === 'reasoning') return <ReasoningRow key={segment.id} text={segment.text} streaming={running && index === segments.length - 1} />
                return <div className="as-work-note" key={segment.id}><RichContent markdown={segment.text} streaming={false} /></div>
              })}
              {running && !segments.length && <div className="as-work-idle">{phase || 'Preparing the model request'}</div>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
