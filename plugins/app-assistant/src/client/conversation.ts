import { asObject, contentBlocks, eventText, messageContent, toolSummary, userTextFromContent } from './content'
import type { LiveTool, LiveTurn, SessionEvent, TurnSegment } from './types'

export function emptyLiveTurn(startedAt = Date.now()): LiveTurn {
  return {
    turn: null,
    startedAt,
    text: '',
    reasoning: '',
    reasoningBlocks: {},
    thinking: true,
    thinkMs: 0,
    durationMs: 0,
    phase: 'Preparing the model request',
    tools: [],
    segments: [],
    error: null,
    done: false,
  }
}

/**
 * Append streamed prose to the trailing segment when it is still the open one,
 * otherwise start a new segment. This is what keeps reasoning, tool calls, and
 * text in the order the harness produced them.
 */
function writeSegment(segments: TurnSegment[], kind: 'reasoning' | 'text', text: string, replace = false): TurnSegment[] {
  const last = segments[segments.length - 1]
  if (last && last.kind === kind) {
    const next = segments.slice(0, -1)
    next.push({ ...last, text: replace ? text : last.text + text })
    return next
  }
  return [...segments, { kind, id: `${kind}-${segments.length}`, text }]
}

/**
 * A `tool/result` event carries no top-level callId: the harness puts it on the
 * message source and repeats it on the single tool-result block.
 */
function toolCallId(data: Record<string, unknown>): string {
  const message = asObject(data.message)
  const source = asObject(message.source)
  const block = asObject(contentBlocks(message.content)[0])
  return String(data.callId || source.callId || block.toolCallId || message.toolCallId || message.callId || '')
}

function toolFailed(data: Record<string, unknown>): boolean {
  const message = asObject(data.message)
  const block = asObject(contentBlocks(message.content)[0])
  return Boolean(data.error || data.isError || message.isError || block.isError)
}

function finishThinking(turn: LiveTurn, at = Date.now()): LiveTurn {
  if (!turn.thinking) return turn
  return { ...turn, thinking: false, thinkMs: Math.max(0, at - turn.startedAt) }
}

export function reduceLiveEvent(current: LiveTurn, event: SessionEvent): LiveTurn {
  const data = asObject(event.data)
  if (event.type === 'turn/start') {
    return { ...current, turn: Number(data.turn) || null, phase: 'Preparing the model request' }
  }
  if (event.type === 'step/start') {
    return { ...current, phase: `Starting step ${String(data.step || '')}` }
  }
  if (event.type === 'assistant/chunk') {
    const chunk = asObject(data.chunk)
    const index = Number(chunk.index) || 0
    if (chunk.type === 'block-start' && chunk.blockType === 'reasoning') {
      return { ...current, thinking: true, phase: 'Reasoning through this step', reasoningBlocks: { ...current.reasoningBlocks, [index]: '' } }
    }
    if (chunk.type === 'block-start' && chunk.blockType === 'text') {
      return { ...finishThinking(current), phase: 'Writing the response' }
    }
    if (chunk.type === 'block-start' && chunk.blockType === 'tool-call') {
      return { ...current, phase: 'Preparing a tool call' }
    }
    if (chunk.type === 'reasoning-delta' && typeof chunk.text === 'string') {
      const previous = current.reasoningBlocks[index] || ''
      const blocks = { ...current.reasoningBlocks, [index]: previous + chunk.text }
      return { ...current, reasoningBlocks: blocks, reasoning: Object.keys(blocks).map(Number).sort((a, b) => a - b).map((key) => blocks[key]).join('\n'), segments: writeSegment(current.segments, 'reasoning', chunk.text), thinking: true, phase: 'Reasoning through this step' }
    }
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
      return { ...finishThinking(current), text: current.text + chunk.text, segments: writeSegment(current.segments, 'text', chunk.text), phase: 'Writing the response' }
    }
    if (chunk.type === 'block-end') {
      const block = asObject(chunk.block)
      if (block.type === 'reasoning' && typeof block.text === 'string') {
        const blocks = { ...current.reasoningBlocks, [index]: block.text }
        return { ...current, reasoningBlocks: blocks, reasoning: Object.keys(blocks).map(Number).sort((a, b) => a - b).map((key) => blocks[key]).join('\n'), segments: writeSegment(current.segments, 'reasoning', block.text, true) }
      }
      if (block.type === 'text' && typeof block.text === 'string' && !current.text) {
        return { ...finishThinking(current), text: block.text, segments: writeSegment(current.segments, 'text', block.text, true), phase: 'Writing the response' }
      }
    }
    return current
  }
  if (event.type === 'tool/call') {
    const callId = toolCallId(data)
    const tool: LiveTool = {
      callId,
      name: String(data.name || 'Tool'),
      arguments: typeof data.arguments === 'string' ? data.arguments : '{}',
      result: '',
      state: 'running',
    }
    return {
      ...current,
      tools: [...current.tools.filter((item) => item.callId !== callId), tool],
      segments: [...current.segments.filter((item) => item.kind !== 'tool' || item.tool.callId !== callId), { kind: 'tool', id: `tool-${callId}`, tool }],
      phase: tool.name === 'ask_user_question' ? 'Waiting for your answer' : `Running ${toolSummary(tool).title}`,
    }
  }
  if (event.type === 'tool/result') {
    const callId = toolCallId(data)
    const failed = toolFailed(data)
    const settle = (tool: LiveTool): LiveTool => tool.callId === callId ? { ...tool, result: eventText(event), state: failed ? 'error' : 'done' } : tool
    return {
      ...current,
      tools: current.tools.map(settle),
      segments: current.segments.map((item) => item.kind === 'tool' ? { ...item, tool: settle(item.tool) } : item),
      phase: failed ? 'A tool failed; the agent may recover' : 'Tool completed',
    }
  }
  if (event.type === 'step/end') {
    return { ...current, phase: `Step ${String(data.step || '')} complete` }
  }
  if (event.type === 'turn/end') {
    const reason = asObject(data.reason)
    const failed = reason.kind === 'error'
    const strand = (tool: LiveTool): LiveTool => tool.state === 'running' ? { ...tool, state: 'error' } : tool
    return {
      ...finishThinking(current, event.time || Date.now()),
      tools: current.tools.map(strand),
      segments: current.segments.map((item) => item.kind === 'tool' ? { ...item, tool: strand(item.tool) } : item),
      done: true,
      durationMs: Math.max(0, (event.time || Date.now()) - current.startedAt),
      phase: failed ? 'Turn stopped' : 'Turn complete',
      error: failed ? String(asObject(reason.error).message || 'The turn failed.') : (!current.text.trim() ? 'The model completed without returning visible text.' : null),
    }
  }
  return current
}

export function reduceLiveEvents(current: LiveTurn, events: SessionEvent[]): LiveTurn {
  return events.reduce(reduceLiveEvent, current)
}

/** A slash command the harness ran, with its durable outcome. */
export interface CommandTurn {
  id: string
  name: string
  args: string
  status: 'running' | 'success' | 'error'
  text: string | null
  compaction: { items: number; tokens: number; summary: string } | null
}

/**
 * One rendered exchange. History and the live stream both project into this
 * shape, so a settled turn looks identical to the moment it stopped streaming.
 */
export interface RenderedTurn {
  key: string
  turn: number | null
  user: { text: string; content: unknown } | null
  reasoning: string
  thinking: boolean
  thinkMs: number
  durationMs: number
  startedAt: number
  /** Log sequence a fork cuts at; null while the turn is still open. */
  anchorSeq: number | null
  tools: LiveTool[]
  segments: TurnSegment[]
  text: string
  error: string | null
  meta: string
  phase: string
  done: boolean
  /** Set when this entry is a harness command run rather than a model turn. */
  command?: CommandTurn
}

function emptyRenderedTurn(turn: number | null, key: string, startedAt: number): RenderedTurn {
  return {
    key, turn, user: null, reasoning: '', thinking: false, thinkMs: 0, durationMs: 0, startedAt, anchorSeq: null,
    tools: [], segments: [], text: '', error: null, meta: '', phase: 'Turn complete', done: true,
  }
}

/** Project durable session events into rendered turns, oldest first. */
export function buildTurns(events: SessionEvent[]): RenderedTurn[] {
  const turns: RenderedTurn[] = []
  const byId = new Map<string, LiveTool>()
  let active: RenderedTurn | null = null

  const ensure = (event: SessionEvent): RenderedTurn => {
    const turn = Number(asObject(event.data).turn) || null
    if (active && (turn === null || active.turn === turn)) return active
    const created = emptyRenderedTurn(turn, `turn-${turn ?? 'x'}-${event.seq ?? turns.length}`, event.time || Date.now())
    turns.push(created)
    byId.clear()
    active = created
    return created
  }

  for (const event of events) {
    const data = asObject(event.data)
    if (event.type === 'turn/start') {
      const created = emptyRenderedTurn(Number(data.turn) || null, `turn-${data.turn ?? 'x'}-${event.seq ?? turns.length}`, event.time || Date.now())
      turns.push(created)
      byId.clear()
      active = created
      continue
    }
    if (event.type === 'user/message') {
      if (asObject(data.source).kind !== 'user') continue
      const content = messageContent(event)
      ensure(event).user = { text: userTextFromContent(content), content }
      continue
    }
    if (event.type === 'assistant/message') {
      const current = ensure(event)
      const content = messageContent(event)
      for (const block of contentBlocks(content)) {
        const text = String(block.text || '')
        if (!text) continue
        if (block.type === 'reasoning') {
          current.reasoning = current.reasoning ? `${current.reasoning}\n${text}` : text
          current.segments.push({ kind: 'reasoning', id: `reasoning-${current.segments.length}`, text })
        } else if (block.type === 'text') {
          current.text = current.text ? `${current.text}\n\n${text}` : text
          current.segments.push({ kind: 'text', id: `text-${current.segments.length}`, text })
        }
      }
      const usage = asObject(data.usage ?? asObject(data.message).usage)
      const tokens = usage.outputTokens ?? usage.output
      if (typeof tokens === 'number') current.meta = `${tokens} output tokens`
      if (typeof event.seq === 'number') current.anchorSeq = event.seq
      continue
    }
    if (event.type === 'tool/call') {
      const current = ensure(event)
      const callId = String(data.callId || '') || `call-${event.seq ?? current.tools.length}`
      const tool: LiveTool = {
        callId,
        name: String(data.name || 'Tool'),
        arguments: typeof data.arguments === 'string' ? data.arguments : '{}',
        result: '',
        state: 'running',
      }
      current.tools.push(tool)
      current.segments.push({ kind: 'tool', id: `tool-${callId}`, tool })
      byId.set(callId, tool)
      continue
    }
    if (event.type === 'tool/result') {
      const tool = byId.get(toolCallId(data))
      if (!tool) continue
      tool.result = eventText(event)
      tool.state = toolFailed(data) ? 'error' : 'done'
      continue
    }
    if (event.type === 'command/run') {
      active = null
      turns.push({
        ...emptyRenderedTurn(null, `command-${String(data.commandId || event.seq)}`, event.time || Date.now()),
        command: {
          id: String(data.commandId || ''),
          name: String(data.name || ''),
          args: typeof data.args === 'string' ? data.args.trim() : '',
          status: 'running',
          text: null,
          compaction: null,
        },
      })
      continue
    }
    if (event.type === 'command/done') {
      for (let index = turns.length - 1; index >= 0; index -= 1) {
        const command = turns[index].command
        if (command && command.id === String(data.commandId || '')) {
          command.status = data.kind === 'error' ? 'error' : 'success'
          command.text = typeof data.text === 'string' ? data.text : null
          break
        }
      }
      continue
    }
    // The compact handler reports its evidence through compaction events; the
    // collapsed card shows the counts, the disclosure reveals the summary.
    if (event.type === 'compaction/summary') {
      const source = String(data.sourceCommandId || '')
      for (let index = turns.length - 1; index >= 0; index -= 1) {
        const command = turns[index].command
        if (!command || command.id !== source) continue
        // The harness stores the summary as content blocks, not a string.
        const summary = Array.isArray(data.summary)
          ? data.summary.map((block) => String(asObject(block).text || '')).join('\n\n').trim()
          : typeof data.summary === 'string' ? data.summary : ''
        const seqs = Array.isArray(data.shadowedSeqs) ? data.shadowedSeqs.length : 0
        command.compaction = {
          items: seqs || Number(data.shadowedItemCount) || 0,
          tokens: Number(data.shadowedTokenCount) || 0,
          summary,
        }
        break
      }
      continue
    }
    if (event.type === 'turn/end') {
      const current = ensure(event)
      const reason = asObject(data.reason)
      if (reason.kind === 'error') current.error = String(asObject(reason.error).message || 'The turn failed.')
      current.durationMs = Math.max(0, (event.time || current.startedAt) - current.startedAt)
      if (current.anchorSeq === null && typeof event.seq === 'number') current.anchorSeq = event.seq
      if (current.reasoning) current.thinkMs = current.durationMs
      for (const tool of current.tools) if (tool.state === 'running') tool.state = 'error'
      active = null
    }
  }
  return turns.filter((turn) => turn.user || turn.text || turn.tools.length || turn.reasoning || turn.error || turn.command)
}