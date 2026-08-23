import { useEffect, useRef, useState } from 'react'
import type { ApprovalRequest, JsonObject, MuxFrame, QuestionRequest, SessionEvent } from './types'

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

interface MuxHandlers {
  onEvents(events: SessionEvent[]): void
  onApproval?(payload: ApprovalRequest, frame: MuxFrame): void
  onApprovalResolved?(payload: JsonObject): void
  onQuestion?(payload: QuestionRequest, frame: MuxFrame): void
  onQuestionResolved?(payload: JsonObject): void
  onProjection?(key: string, value: unknown): void
}

export function useDshMux(sessionId: string | null, handlers: MuxHandlers): void {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    let frameId = 0
    let lastFlush = 0
    let queue: SessionEvent[] = []
    const flush = (now = performance.now()) => {
      frameId = 0
      if (!queue.length) return
      const batch = queue
      queue = []
      lastFlush = now
      handlersRef.current.onEvents(batch)
    }
    const tick = (now: number) => {
      if (now - lastFlush >= 42) flush(now)
      else frameId = requestAnimationFrame(tick)
    }
    const schedule = () => {
      if (!frameId) frameId = requestAnimationFrame(tick)
    }
    const off = window.MVDsh.on((kind, payload, frame) => {
      if (kind === 'approval/requested') {
        handlersRef.current.onApproval?.(payload as unknown as ApprovalRequest, frame)
        return
      }
      if (kind === 'approval/resolved') {
        handlersRef.current.onApprovalResolved?.(payload)
        return
      }
      if (kind === 'question/requested') {
        handlersRef.current.onQuestion?.(payload as unknown as QuestionRequest, frame)
        return
      }
      if (kind === 'question/resolved') {
        handlersRef.current.onQuestionResolved?.(payload)
        return
      }
      if (kind === 'session/projection') {
        if (payload.sessionId === sessionId && typeof payload.key === 'string') handlersRef.current.onProjection?.(payload.key, payload.value)
        return
      }
      if (kind !== 'session/event' || payload.sessionId !== sessionId) return
      const event = payload.event as SessionEvent | undefined
      if (!event) return
      queue.push(event)
      if (event.type === 'turn/end') { cancelAnimationFrame(frameId); flush() }
      else schedule()
    })
    return () => {
      off()
      cancelAnimationFrame(frameId)
      queue = []
    }
  }, [sessionId])
}

export function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file) { setUrl(null); return }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url
}