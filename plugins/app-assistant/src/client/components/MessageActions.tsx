import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

/** Best-effort clipboard write; insecure contexts and iframes fall back to a hidden textarea. */
async function writeClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch { /* denied permission or frame policy — fall through */ }
  }
  const field = document.createElement('textarea')
  field.value = text
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;pointer-events:none'
  document.body.append(field)
  field.select()
  try { return document.execCommand('copy') }
  catch { return false }
  finally { field.remove() }
}

function clockLabel(time: number): string {
  const at = new Date(time)
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}`
  if (at.toDateString() === now.toDateString()) return clock
  return `${pad(at.getMonth() + 1)}/${pad(at.getDate())} ${clock}`
}

function runLabel(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  return total >= 60 ? `${Math.floor(total / 60)}m ${pad2(total % 60)}s` : `${total}s`
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

interface MessageActionsProps {
  text: string
  time?: number
  runMs?: number
  facts?: string[]
  onBranch?(): void
  align?: 'start' | 'end'
}

/** Copy, branch, and the run facts that sit under a settled message. */
export function MessageActions({ text, time, runMs, facts = [], onBranch, align = 'start' }: MessageActionsProps) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(0)
  const pending = useRef(false)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = useCallback(() => {
    if (copied || pending.current) return
    pending.current = true
    void writeClipboard(text).then((ok) => {
      pending.current = false
      if (!ok) return
      setCopied(true)
      timer.current = window.setTimeout(() => setCopied(false), 1000)
    })
  }, [copied, text])

  const parts = [
    ...(time === undefined ? [] : [clockLabel(time)]),
    ...(runMs === undefined ? [] : [`Ran for ${runLabel(runMs)}`]),
    ...facts,
  ]

  return <div className="as-actions" data-align={align}>
    <button type="button" className="as-action" aria-label={copied ? 'Copied' : 'Copy message'} title={copied ? 'Copied' : 'Copy'} onClick={copy}>
      <Icon name={copied ? 'as-i-check' : 'as-i-copy'} />
    </button>
    {onBranch && <button type="button" className="as-action" aria-label="Branch to a new chat from here" title="Branch to a new chat" onClick={onBranch}>
      <Icon name="as-i-branch" />
    </button>}
    {parts.length > 0 && <span className="as-action-facts">{parts.join(' · ')}</span>}
  </div>
}
