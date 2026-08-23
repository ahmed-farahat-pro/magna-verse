import type { ContentBlock, ModelGroup, SessionEvent, SessionSummary } from './types'

export const LOCAL_PROVIDERS = new Set(['ollama', 'llamacpp', 'vllm'])

export const TRACE_TYPES = new Set([
  'user/message', 'assistant/message', 'tool/call', 'tool/result',
  'approval/asked', 'approval/decided', 'turn/start', 'turn/end',
  'step/start', 'step/end', 'llm/retry', 'compaction/start', 'compaction/summary',
])

export function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {}
}

export function contentBlocks(value: unknown): ContentBlock[] {
  return Array.isArray(value) ? value.filter((block): block is ContentBlock => block !== null && typeof block === 'object') : []
}

export function textFromContent(content: unknown): string {
  if (typeof content === 'string') return content
  return contentBlocks(content).flatMap((block) => {
    if (block.type === 'text' && typeof block.text === 'string') return [block.text]
    if (Array.isArray(block.content)) return [textFromContent(block.content)]
    return []
  }).filter(Boolean).join('\n')
}

export function userTextFromContent(content: unknown): string {
  if (!Array.isArray(content)) return textFromContent(content)
  return contentBlocks(content).flatMap((block) => {
    if (block.type !== 'text' || typeof block.text !== 'string') return []
    if (/^\s*Attached file(?: metadata)?:/i.test(block.text)) return []
    return [block.text]
  }).filter(Boolean).join('\n')
}

export function attachedNamesFromContent(content: unknown): string[] {
  return contentBlocks(content).flatMap((block) => {
    if (block.type !== 'text' || typeof block.text !== 'string') return []
    const match = block.text.match(/^\s*Attached file(?: metadata)?:\s*([^\n(]+)/i)
    return match ? [match[1].trim()] : []
  })
}

export function imageBlocks(content: unknown): ContentBlock[] {
  return contentBlocks(content).filter((block) => block.type === 'image' && block.attachment)
}

export function messageContent(event: SessionEvent): unknown {
  const data = asObject(event.data)
  const message = asObject(data.message)
  return message.content ?? data.content
}

export function readableJson(value: unknown): string {
  if (typeof value === 'string') {
    try { return JSON.stringify(JSON.parse(value), null, 2) } catch { return value }
  }
  try { return JSON.stringify(value, null, 2) } catch { return String(value) }
}

/** Harness tool names mapped to the row titles the DSH timeline shows. */
const TOOL_TITLES: Record<string, string> = {
  bash: 'Bash', pwsh: 'Pwsh',
  read: 'Read', read_image: 'Read image', web_fetch: 'Fetch',
  write: 'Write', edit: 'Edit', str_replace_editor: 'Edit',
  grep: 'Search', glob: 'Glob', web_search: 'Search', session_search: 'Search',
  run_code: 'Code', lsp: 'LSP', ralph: 'Ralph',
  ask_user_question: 'Ask question',
  todo_write: 'Update to-do list',
  get_goal: 'Goal', list_agents: 'List agents', send_message: 'Send message', report: 'Report',
  cordis_package_inspect: 'Inspect', cordis_runtime_inspect: 'Inspect',
  cordis_run: 'Run Cordis plugin', cordis_stop: 'Stop Cordis plugin', cordis_undefine: 'Remove Cordis plugin',
}

/** An unmapped tool still reads better as prose than as its wire identifier. */
function humanizeToolName(name: string): string {
  const words = name.replace(/[_-]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Tool call'
}

// `description` first: tools that supply one already wrote the readable summary.
const TOOL_SUBJECT_KEYS = ['description', 'query', 'pattern', 'command', 'cmd', 'path', 'file_path', 'filePath', 'url', 'question', 'name', 'text']

/** Row title, the one argument worth reading, and the input left to show below it. */
export function toolSummary(tool: { name: string; arguments: string }): { title: string; subject: string; input: string } {
  const title = TOOL_TITLES[tool.name] || humanizeToolName(tool.name)
  let args: Record<string, unknown>
  try { args = asObject(JSON.parse(tool.arguments || '{}')) }
  catch { return { title, subject: '', input: tool.arguments } }

  const key = TOOL_SUBJECT_KEYS.find((candidate) => typeof args[candidate] === 'string' && args[candidate])
    ?? Object.keys(args).find((candidate) => typeof args[candidate] === 'string' && args[candidate])
  const subject = key ? String(args[key]).replace(/\s+/g, ' ').trim() : ''

  // The subject is already the row title, so the detail shows what is left; a
  // lone remaining string (a shell command, a path) reads better unquoted.
  const rest = Object.entries(args).filter(([name]) => name !== key)
  const only = rest.length === 1 && typeof rest[0][1] === 'string' ? rest[0][1] : null
  const input = only ?? readableJson(rest.length ? Object.fromEntries(rest) : args)

  return { title, subject: subject.length > 120 ? `${subject.slice(0, 119)}…` : subject, input }
}

export function eventText(event: SessionEvent): string {
  const data = asObject(event.data)
  if (event.type === 'user/message') return userTextFromContent(data.content ?? asObject(data.message).content)
  if (event.type === 'assistant/message') return textFromContent(asObject(data.message).content ?? data.content)
  if (event.type === 'tool/call') return readableJson(data.arguments ?? data.args ?? data.input ?? {})
  if (event.type === 'tool/result') {
    const message = asObject(data.message)
    const content = message.content ?? data.content
    const text = textFromContent(content)
    // A well-formed result that carried nothing reads as empty; only an
    // unrecognized envelope is worth dumping verbatim.
    if (text || content !== undefined) return text
    return readableJson(data.result ?? data)
  }
  if (event.type === 'turn/end') {
    const reason = asObject(data.reason)
    return reason.kind === 'error' ? String(asObject(reason.error).message || 'Turn failed') : String(reason.kind || 'completed')
  }
  if (event.type.startsWith('approval/')) return readableJson(data)
  return ''
}

export function sessionTitle(summary: SessionSummary): string {
  const title = summary.projections?.values?.title
  if (typeof title === 'string' && title.trim()) return title
  if (title && typeof title === 'object' && typeof title.title === 'string' && title.title.trim()) return title.title
  const part = summary.cwd?.split('/').filter(Boolean).at(-1)
  return part || (summary.blank ? 'New session' : 'Untitled session')
}

export function relativeTime(time?: number): string {
  if (!time) return ''
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000))
  if (seconds < 60) return 'now'
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`
  return `${Math.round(seconds / 86400)}d`
}

export function modelLabel(groups: ModelGroup[], provider: string | null, model: string | null): string {
  const found = groups.find((group) => group.id === provider)?.models?.find((item) => item.id === model)
  return found?.name || model || 'Choose model'
}

export function fileKind(file: File): 'image' | 'text' | 'file' {
  if (['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) return 'image'
  if (file.type.startsWith('text/') || ['application/json', 'application/xml'].includes(file.type)) return 'text'
  return 'file'
}