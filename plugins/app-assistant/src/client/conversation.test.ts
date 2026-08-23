import { describe, expect, it } from 'vitest'
import { buildTurns, emptyLiveTurn, reduceLiveEvents } from './conversation'

describe('buildTurns', () => {
  it('groups one exchange into a single turn instead of split messages', () => {
    const turns = buildTurns([
      { type: 'turn/start', seq: 1, time: 1000, data: { turn: 1 } },
      { type: 'user/message', seq: 2, time: 1000, data: { turn: 1, source: { kind: 'user' }, content: [{ type: 'text', text: 'search about it' }] } },
      { type: 'tool/call', seq: 3, time: 1100, data: { turn: 1, callId: 'c1', name: 'web_search', arguments: '{}' } },
      { type: 'tool/result', seq: 4, time: 1200, data: { turn: 1, callId: 'c1', content: [{ type: 'text', text: 'no key' }] } },
      { type: 'assistant/message', seq: 5, time: 1300, data: { turn: 1, message: { content: [{ type: 'reasoning', text: 'Checking the tool.' }, { type: 'text', text: 'The web search tool is unavailable.' }] }, usage: { outputTokens: 99 } } },
      { type: 'turn/end', seq: 6, time: 1400, data: { turn: 1, reason: { kind: 'stop' } } },
    ])
    expect(turns).toHaveLength(1)
    expect(turns[0].user?.text).toBe('search about it')
    expect(turns[0].tools).toHaveLength(1)
    expect(turns[0].tools[0]).toMatchObject({ name: 'web_search', state: 'done' })
    expect(turns[0].reasoning).toBe('Checking the tool.')
    expect(turns[0].text).toBe('The web search tool is unavailable.')
    expect(turns[0].meta).toBe('99 output tokens')
  })

  it('merges multi-step answers into one turn and keeps failures visible', () => {
    const turns = buildTurns([
      { type: 'turn/start', seq: 1, time: 1000, data: { turn: 1 } },
      { type: 'user/message', seq: 2, time: 1000, data: { turn: 1, source: { kind: 'user' }, content: [{ type: 'text', text: 'go' }] } },
      { type: 'assistant/message', seq: 3, time: 1100, data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: 'First part.' }] } } },
      { type: 'assistant/message', seq: 4, time: 1200, data: { turn: 1, step: 2, message: { content: [{ type: 'text', text: 'Second part.' }] } } },
      { type: 'turn/end', seq: 5, time: 1300, data: { turn: 1, reason: { kind: 'error', error: { message: 'no api key' } } } },
    ])
    expect(turns).toHaveLength(1)
    expect(turns[0].text).toBe('First part.\n\nSecond part.')
    expect(turns[0].error).toBe('no api key')
  })

  it('orders reasoning, tools, and prose by when they happened', () => {
    const turns = buildTurns([
      { type: 'turn/start', seq: 1, time: 1000, data: { turn: 1 } },
      { type: 'user/message', seq: 2, time: 1000, data: { turn: 1, source: { kind: 'user' }, content: [{ type: 'text', text: 'find it' }] } },
      { type: 'assistant/message', seq: 3, time: 1100, data: { turn: 1, message: { content: [{ type: 'reasoning', text: 'I should search.' }, { type: 'text', text: 'Searching now.' }] } } },
      { type: 'tool/call', seq: 4, time: 1200, data: { turn: 1, callId: 'c1', name: 'glob', arguments: '{"pattern":"*.md"}' } },
      { type: 'tool/result', seq: 5, time: 1300, data: { turn: 1, callId: 'c1', content: [{ type: 'text', text: 'two files' }] } },
      { type: 'assistant/message', seq: 6, time: 1400, data: { turn: 1, message: { content: [{ type: 'text', text: "Here's what I found." }] } } },
      { type: 'turn/end', seq: 7, time: 1500, data: { turn: 1, reason: { kind: 'stop' } } },
    ])
    expect(turns[0].segments.map((segment) => segment.kind)).toEqual(['reasoning', 'text', 'tool', 'text'])
    expect(turns[0].segments[3]).toMatchObject({ kind: 'text', text: "Here's what I found." })
    expect(turns[0].durationMs).toBe(500)
  })

  it('settles tools whose result carries the callId on the message, not the event', () => {
    const result = (callId: string, text: string, isError = false) => ({
      type: 'tool/result', seq: 4, time: 1300,
      data: {
        turn: 1,
        message: {
          role: 'user',
          source: { kind: 'tool', callId },
          content: [{ type: 'tool-result', toolCallId: callId, isError, content: [{ type: 'text', text }] }],
        },
      },
    })
    const turns = buildTurns([
      { type: 'turn/start', seq: 1, time: 1000, data: { turn: 1 } },
      { type: 'tool/call', seq: 2, time: 1100, data: { turn: 1, callId: 'call_a', name: 'bash', arguments: '{}' } },
      result('call_a', 'ok output'),
      { type: 'tool/call', seq: 5, time: 1400, data: { turn: 1, callId: 'call_b', name: 'bash', arguments: '{}' } },
      { ...result('call_b', 'boom', true), seq: 6 },
      { type: 'turn/end', seq: 7, time: 1500, data: { turn: 1, reason: { kind: 'stop' } } },
    ])
    expect(turns[0].tools[0]).toMatchObject({ state: 'done', result: 'ok output' })
    expect(turns[0].tools[1]).toMatchObject({ state: 'error', result: 'boom' })
  })

  it('leaves an empty tool result empty instead of dumping the raw event', () => {
    const turns = buildTurns([
      { type: 'turn/start', seq: 1, time: 1000, data: { turn: 1 } },
      { type: 'tool/call', seq: 2, time: 1100, data: { turn: 1, callId: 'call_a', name: 'bash', arguments: '{}' } },
      {
        type: 'tool/result', seq: 3, time: 1200,
        data: { turn: 1, message: { source: { kind: 'tool', callId: 'call_a' }, content: [{ type: 'tool-result', toolCallId: 'call_a', isError: true, content: [] }] } },
      },
      { type: 'turn/end', seq: 4, time: 1300, data: { turn: 1, reason: { kind: 'stop' } } },
    ])
    expect(turns[0].tools[0]).toMatchObject({ state: 'error', result: '' })
  })
})

describe('reduceLiveEvents', () => {
  it('accumulates real reasoning and text deltas by block', () => {
    const result = reduceLiveEvents(emptyLiveTurn(100), [
      { type: 'assistant/chunk', data: { chunk: { type: 'block-start', index: 0, blockType: 'reasoning' } } },
      { type: 'assistant/chunk', data: { chunk: { type: 'reasoning-delta', index: 0, text: 'Inspecting ' } } },
      { type: 'assistant/chunk', data: { chunk: { type: 'reasoning-delta', index: 0, text: 'the system.' } } },
      { type: 'assistant/chunk', data: { chunk: { type: 'text-delta', index: 1, text: 'Done.' } } },
    ])
    expect(result.reasoning).toBe('Inspecting the system.')
    expect(result.text).toBe('Done.')
    expect(result.thinking).toBe(false)
  })

  it('uses a complete reasoning block when a provider batches deltas', () => {
    const result = reduceLiveEvents(emptyLiveTurn(), [
      { type: 'assistant/chunk', data: { chunk: { type: 'block-end', index: 2, block: { type: 'reasoning', text: 'Batched thought.' } } } },
    ])
    expect(result.reasoning).toBe('Batched thought.')
  })

  it('pairs tool results and preserves turn failures', () => {
    const result = reduceLiveEvents(emptyLiveTurn(), [
      { type: 'tool/call', data: { callId: 'call-1', name: 'read', arguments: '{"path":"README.md"}' } },
      { type: 'tool/result', data: { callId: 'call-1', content: [{ type: 'text', text: 'ok' }] } },
      { type: 'turn/end', data: { reason: { kind: 'error', error: { message: 'Provider failed' } } } },
    ])
    expect(result.tools[0]).toMatchObject({ name: 'read', state: 'done', result: 'ok' })
    expect(result.error).toBe('Provider failed')
    expect(result.done).toBe(true)
  })

  it('interleaves streamed reasoning, tool calls, and text in arrival order', () => {
    const result = reduceLiveEvents(emptyLiveTurn(100), [
      { type: 'assistant/chunk', data: { chunk: { type: 'reasoning-delta', index: 0, text: 'Let me look.' } } },
      { type: 'tool/call', data: { callId: 'c1', name: 'grep', arguments: '{"pattern":"magna"}' } },
      { type: 'tool/result', data: { callId: 'c1', content: [{ type: 'text', text: 'hit' }] } },
      { type: 'assistant/chunk', data: { chunk: { type: 'reasoning-delta', index: 1, text: 'Now I can answer.' } } },
      { type: 'assistant/chunk', data: { chunk: { type: 'text-delta', index: 2, text: 'Found ' } } },
      { type: 'assistant/chunk', data: { chunk: { type: 'text-delta', index: 2, text: 'it.' } } },
    ])
    expect(result.segments.map((segment) => segment.kind)).toEqual(['reasoning', 'tool', 'reasoning', 'text'])
    expect(result.segments[3]).toMatchObject({ kind: 'text', text: 'Found it.' })
    expect(result.segments[1]).toMatchObject({ kind: 'tool', tool: { state: 'done' } })
  })

  it('marks abandoned tool calls as failed on the timeline too', () => {
    const result = reduceLiveEvents(emptyLiveTurn(), [
      { type: 'tool/call', data: { callId: 'c1', name: 'bash', arguments: '{}' } },
      { type: 'turn/end', data: { reason: { kind: 'stop' } } },
    ])
    expect(result.segments[0]).toMatchObject({ kind: 'tool', tool: { state: 'error' } })
  })

  it('settles a streamed tool from the message-scoped callId', () => {
    const result = reduceLiveEvents(emptyLiveTurn(), [
      { type: 'tool/call', data: { callId: 'call_a', name: 'bash', arguments: '{}' } },
      { type: 'tool/result', data: { message: { source: { kind: 'tool', callId: 'call_a' }, content: [{ type: 'tool-result', toolCallId: 'call_a', content: [{ type: 'text', text: 'listed 3 files' }] }] } } },
      { type: 'turn/end', data: { reason: { kind: 'stop' } } },
    ])
    expect(result.tools[0]).toMatchObject({ state: 'done', result: 'listed 3 files' })
    expect(result.segments[0]).toMatchObject({ kind: 'tool', tool: { state: 'done' } })
  })
})