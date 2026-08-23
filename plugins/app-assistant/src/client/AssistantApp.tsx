import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { asObject, contentBlocks, fileKind, LOCAL_PROVIDERS, modelLabel, sessionTitle } from './content'
import { emptyLiveTurn, reduceLiveEvents } from './conversation'
import { useDshMux, useMediaQuery } from './hooks'
import type { ApprovalRequest, AssistantHost, AssistantReviewDriver, AssistantWindow, ContentBlock, JsonObject, LiveTurn, ModelGroup, MuxFrame, QuestionAnswer, QuestionRequest, SelectedModel, SessionEvent, SessionSummary } from './types'
import { Composer } from './components/Composer'
import { CommandMenu, ContextButton, ContextMeter, MODEL_COMMAND, type ContextBreakdown, type ContextPressure, type MenuPick, type SkillEntry, type SlashCommand } from './components/ComposerMenus'
import { Icon } from './components/Icon'
import { MessageThread, type PendingUserMessage } from './components/MessageThread'
import { ModelDropdown } from './components/ModelDropdown'
import { QuestionCard } from './components/QuestionCard'
import { SessionSidebar } from './components/SessionSidebar'
import { Toolbar } from './components/Toolbar'
import { TrajectoryPane } from './components/TrajectoryPane'

interface AssistantAppProps {
  host: AssistantHost
  win?: AssistantWindow
  reviewTarget?: HTMLElement
  logoUrl?: string
  markUrl?: string
}

interface ApprovalState {
  payload: ApprovalRequest
  frame: MuxFrame
}

interface QuestionState {
  payload: QuestionRequest
  frame: MuxFrame
}

/** dsh commands/list row. */
interface CommandDescriptor {
  name: string
  description: string
  input?: { hint?: string; images?: boolean }
}

interface CommandExecution {
  commandId: string
  result: { kind: 'success' | 'error'; text?: string }
}

function encodeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error || new Error(`Could not read ${file.name}`))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
}

async function promptContent(text: string, files: File[]): Promise<ContentBlock[]> {
  const content: ContentBlock[] = text ? [{ type: 'text', text }] : []
  for (const file of files) {
    const kind = fileKind(file)
    if (kind === 'image') content.push({ type: 'image', mediaType: file.type, data: await encodeImage(file), name: file.name })
    else if (kind === 'text' && file.size <= 250_000) content.push({ type: 'text', text: `\n\nAttached file: ${file.name}\n\`\`\`\n${await file.text()}\n\`\`\`` })
    else content.push({ type: 'text', text: `\n\nAttached file metadata: ${file.name} (${file.type || 'unknown type'}, ${file.size} bytes).` })
  }
  return content
}

function LocalIcons() {
  return <svg className="as-local-icons" aria-hidden="true"><defs>
    <symbol id="as-i-paperclip" viewBox="0 0 24 24"><path d="m21.4 11.6-8.9 8.9a6 6 0 0 1-8.5-8.5l9.6-9.6a4 4 0 0 1 5.7 5.7l-9.6 9.6a2 2 0 0 1-2.8-2.8l8.9-8.9" /></symbol>
    <symbol id="as-i-zoom-in" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M11 8v6M8 11h6" /></symbol>
    <symbol id="as-i-zoom-out" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M8 11h6" /></symbol>
    <symbol id="as-i-hand" viewBox="0 0 24 24"><path d="M18 11V6a2 2 0 0 0-4 0v5-7a2 2 0 0 0-4 0v7-5a2 2 0 0 0-4 0v8l-1.5-1.5a2 2 0 0 0-3 2.6l4.8 5.2A5 5 0 0 0 10 22h4a6 6 0 0 0 6-6v-5a2 2 0 0 0-4 0" /></symbol>
    <symbol id="as-i-chev-d" viewBox="0 0 24 24"><path d="m6 9.5 6 6 6-6" /></symbol>
    <symbol id="as-i-chev-r" viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6" /></symbol>
    <symbol id="as-i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5.5 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v.5" /></symbol>
    <symbol id="as-i-check" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></symbol>
    <symbol id="as-i-branch" viewBox="0 0 24 24"><circle cx="7" cy="5.5" r="2.5" /><circle cx="7" cy="18.5" r="2.5" /><circle cx="17" cy="12" r="2.5" /><path d="M7 8v8M7 12h7.5" /></symbol>
    <symbol id="as-i-ask" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .9-1 1.6v.3" /><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none" /></symbol>
    <symbol id="as-i-pencil" viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3z" /></symbol>
    <symbol id="as-i-panel" viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M10 4.5v15" /></symbol>
    <symbol id="as-i-more" viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" /></symbol>
    <symbol id="as-i-archive" viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="4" rx="1.5" /><path d="M5 8.5V18a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18V8.5M10 12h4" /></symbol>
    <symbol id="as-i-slash" viewBox="0 0 24 24"><path d="M14.5 4.5 9.5 19.5" /><rect x="3.5" y="4.5" width="17" height="15" rx="3" /></symbol>
    <symbol id="as-i-gauge" viewBox="0 0 24 24"><path d="M4 17a8 8 0 1 1 16 0" /><path d="m12 17 4-5.5" /></symbol>
  </defs></svg>
}

export function AssistantApp({ host, win, reviewTarget, logoUrl, markUrl }: AssistantAppProps) {
  const rpc = useCallback(<T,>(method: string, payload: JsonObject = {}) => window.MVDsh.rpc<T>(method, payload), [])
  const narrow = useMediaQuery('(max-width: 700px)')
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [events, setEvents] = useState<SessionEvent[]>([])
  const [groups, setGroups] = useState<ModelGroup[]>([])
  const [model, setModel] = useState<SelectedModel>({ provider: null, model: null, label: '' })
  const [live, setLive] = useState<LiveTurn | null>(null)
  const [pending, setPending] = useState<PendingUserMessage | null>(null)
  const [running, setRunning] = useState(false)
  const [loading, setLoading] = useState(false)
  const [value, setValue] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [sideOpen, setSideOpen] = useState(!narrow)
  const [traceOpen, setTraceOpen] = useState(false)
  const [modelsOpen, setModelsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [searchIds, setSearchIds] = useState<Set<string> | null>(null)
  const [link, setLink] = useState(window.MVDsh.link())
  const [globalError, setGlobalError] = useState<string | null>(null)
  const [approvals, setApprovals] = useState<Map<string, ApprovalState>>(new Map())
  const [question, setQuestion] = useState<QuestionState | null>(null)
  const [archived, setArchived] = useState<Set<string>>(new Set())
  const [projections, setProjections] = useState<Record<string, unknown>>({})
  const [commandsOpen, setCommandsOpen] = useState(false)
  const [contextOpen, setContextOpen] = useState(false)
  const [hostCommands, setHostCommands] = useState<CommandDescriptor[]>([])
  const [skills, setSkills] = useState<SkillEntry[]>([])
  const settleTimer = useRef<number>(0)

  const applyModels = useCallback((result: { groups?: ModelGroup[]; current?: { provider: string; model: string } }) => {
    const nextGroups = result.groups || []
    setGroups(nextGroups)
    if (result.current) setModel({ ...result.current, label: modelLabel(nextGroups, result.current.provider, result.current.model) })
    else setModel((current) => {
      if (current.provider) return { ...current, label: modelLabel(nextGroups, current.provider, current.model) }
      const group = nextGroups.find((item) => LOCAL_PROVIDERS.has(item.id) && item.models?.length) || nextGroups.find((item) => item.models?.length)
      const first = group?.models?.[0]
      return group && first ? { provider: group.id, model: first.id, label: first.name || first.id } : current
    })
  }, [])

  const loadModels = useCallback(async (sessionId?: string | null) => {
    const result = sessionId ? await rpc<{ groups?: ModelGroup[]; current?: { provider: string; model: string } }>('session.models', { sessionId }) : await rpc<{ groups?: ModelGroup[]; current?: { provider: string; model: string } }>('llm.models')
    applyModels(result)
  }, [applyModels, rpc])

  const loadSessions = useCallback(async () => {
    const result = await rpc<{ items?: SessionSummary[] }>('session.list')
    setSessions((result.items || []).slice().sort((a, b) => b.updatedAt - a.updatedAt))
  }, [rpc])

  // The same catalogues the dsh web UI uses: commands/list for the host
  // command registry, skill.list for the palette's Skills group. Both RPCs
  // require a session id, so a fresh chat borrows the newest existing one:
  // commands are preset-scoped and skills cwd-scoped, and a same-preset
  // session answers with exactly what a new chat would see.
  const loadCatalog = useCallback(async (sessionId: string) => {
    const [commands, skillList] = await Promise.all([
      rpc<CommandDescriptor[]>('commands/list', { args: { agentId: sessionId } }),
      rpc<{ skills?: SkillEntry[] }>('skill.list', { sessionId }),
    ])
    setHostCommands(commands || [])
    setSkills(skillList.skills || [])
  }, [rpc])

  useEffect(() => {
    if (currentId) return
    const probe = sessions.find((item) => !item.blank && item.agentPreset === 'standard') || sessions[0]
    if (!probe?.sessionId) return
    void loadCatalog(probe.sessionId).catch(() => undefined)
  }, [currentId, loadCatalog, sessions])
  const openSession = useCallback(async (sessionId: string) => {
    setCurrentId(sessionId)
    setLoading(true)
    setLive(null)
    setPending(null)
    setGlobalError(null)
    try {
      const [history] = await Promise.all([
        rpc<{ events?: Array<SessionEvent | { event: SessionEvent }>; projections?: { values?: Record<string, unknown> } }>('session.history', { sessionId, maxMessages: 80 }),
        loadModels(sessionId),
        loadCatalog(sessionId),
      ])
      setProjections(history.projections?.values || {})
      const rawEvents = (history.events || []).map((entry) => 'event' in entry ? entry.event : entry)
      const nextEvents = rawEvents.filter((event) => event.type !== 'assistant/chunk')
      setEvents(nextEvents)
      const summary = sessions.find((item) => item.sessionId === sessionId)
      setRunning(Boolean(summary?.running))
      if (summary?.running) {
        let lastStart = -1
        let lastEnd = -1
        for (let index = rawEvents.length - 1; index >= 0 && (lastStart < 0 || lastEnd < 0); index -= 1) {
          if (lastStart < 0 && rawEvents[index].type === 'turn/start') lastStart = index
          if (lastEnd < 0 && rawEvents[index].type === 'turn/end') lastEnd = index
        }
        if (lastStart > lastEnd) setLive(reduceLiveEvents(emptyLiveTurn(rawEvents[lastStart].time || Date.now()), rawEvents.slice(lastStart)))
      }
    } catch (error) {
      setGlobalError(`Could not open session: ${error instanceof Error ? error.message : String(error)}`)
    } finally { setLoading(false) }
  }, [loadCatalog, loadModels, rpc, sessions])

  useEffect(() => {
    Promise.all([loadSessions(), loadModels()]).catch((error) => setGlobalError(`Assistant could not connect to dsh: ${error instanceof Error ? error.message : String(error)}`))
  }, [loadModels, loadSessions])

  // session.list returns archived sessions too; the workspace registry owns the set.
  useEffect(() => {
    rpc<{ archivedSessionIds?: string[] }>('workspace.list')
      .then((result) => setArchived(new Set(result.archivedSessionIds || [])))
      .catch(() => undefined)
  }, [rpc])

  useEffect(() => {
    const update = (event: Event) => setLink((event as CustomEvent<string>).detail)
    document.addEventListener('mv:link', update)
    return () => document.removeEventListener('mv:link', update)
  }, [])

  useEffect(() => {
    if (narrow) { setSideOpen(false); setTraceOpen(false); setModelsOpen(false) }
  }, [narrow])

  useEffect(() => {
    if (!win?.node) return
    const summary = sessions.find((item) => item.sessionId === currentId)
    const title = summary ? sessionTitle(summary) : 'Assistant'
    win.node.querySelector<HTMLElement>('[data-wtitle]')?.replaceChildren(document.createTextNode('Assistant'))
    win.node.querySelector<HTMLElement>('[data-wsub]')?.replaceChildren(document.createTextNode(title))
  }, [currentId, sessions, win])

  useEffect(() => {
    if (!query.trim()) { setSearchIds(null); return }
    const timer = window.setTimeout(() => {
      rpc<{ items?: Array<{ sessionId: string }> }>('session.search', { query: query.trim() }).then((result) => setSearchIds(new Set((result.items || []).map((item) => item.sessionId)))).catch(() => setSearchIds(null))
    }, 220)
    return () => clearTimeout(timer)
  }, [query, rpc])

  const filteredSessions = useMemo(() => {
    const live = sessions.filter((item) => !archived.has(item.sessionId))
    if (!query.trim()) return live
    if (searchIds) return live.filter((item) => searchIds.has(item.sessionId))
    const lower = query.toLowerCase()
    return live.filter((item) => sessionTitle(item).toLowerCase().includes(lower))
  }, [archived, query, searchIds, sessions])

  useDshMux(currentId, {
    onEvents(batch) {
      const durable = batch.filter((event) => event.type !== 'assistant/chunk')
      if (durable.length) setEvents((current) => [...current, ...durable])
      if (batch.some((event) => event.type === 'user/message' && asObject(event.data?.source).kind === 'user')) setPending(null)
      if (batch.some((event) => event.type === 'turn/start')) setRunning(true)
      if (batch.some((event) => ['turn/start', 'step/start', 'assistant/chunk', 'tool/call', 'tool/result', 'step/end', 'turn/end'].includes(event.type))) {
        setLive((current) => reduceLiveEvents(current || emptyLiveTurn(batch[0]?.time || Date.now()), batch))
      }
      if (batch.some((event) => event.type === 'turn/end')) {
        setRunning(false)
        clearTimeout(settleTimer.current)
        settleTimer.current = window.setTimeout(() => setLive(null), 360)
        void loadSessions()
      }
    },
    onApproval(payload, frame) {
      if (payload.sessionId !== currentId) return
      setApprovals((current) => new Map(current).set(payload.approvalId, { payload, frame }))
    },
    onApprovalResolved(payload) {
      const id = String(payload.approvalId || '')
      setApprovals((current) => { const next = new Map(current); next.delete(id); return next })
    },
    onQuestion(payload, frame) {
      if (payload.sessionId !== currentId || !payload.questions?.length) return
      setQuestion((current) => current?.frame.rpcId === frame.rpcId ? current : { payload, frame })
    },
    onQuestionResolved() {
      setQuestion(null)
    },
    onProjection(key, value) {
      setProjections((current) => ({ ...current, [key]: value }))
    },
  })

  // The Console renders questions as a modal; claim this session so it stands
  // down and the card can live in the thread instead.
  useEffect(() => {
    if (!currentId) return
    return window.MVQuestions?.claim?.(currentId)
  }, [currentId])

  useEffect(() => { setQuestion(null) }, [currentId])

  useEffect(() => () => clearTimeout(settleTimer.current), [])

  const createChat = useCallback(async () => {
    if (!model.provider) await loadModels()
    const result = await rpc<{ sessionId: string }>('session.create', { agentPreset: 'standard' })
    setCurrentId(result.sessionId)
    setEvents([])
    setLive(null)
    if (model.provider && model.model) await rpc('session.selectModel', { sessionId: result.sessionId, provider: model.provider, model: model.model })
    void loadCatalog(result.sessionId).catch(() => undefined)
    await loadSessions()
    return result.sessionId
  }, [loadCatalog, loadModels, loadSessions, model.model, model.provider, rpc])

  const newChat = useCallback(() => {
    // No session.create here: the session is only born once send() has a
    // message to queue, matching the "New chat" no-op-until-you-type feel.
    setCurrentId(null)
    setEvents([])
    setLive(null)
    setPending(null)
    setRunning(false)
    setValue('')
    setFiles([])
    setGlobalError(null)
    setProjections({})
    setContextOpen(false)
  }, [])

  // Slash lines are adjudicated in the client exactly as the dsh web UI does:
  // host commands run through commands/execute, skills go out as ordinary
  // prompts whose leading /<name> the harness resolves server-side.
  const executeSlash = useCallback(async (line: string) => {
    let sessionId = currentId
    try {
      if (!sessionId) sessionId = await createChat()
      setValue('')
      const result = await rpc<CommandExecution>('commands/execute', { args: { agentId: sessionId, line, images: [] } })
      if (result.result.kind === 'success' && line.split(/\s/)[0] === '/export') {
        const anchor = document.createElement('a')
        anchor.href = `/api/session.export?sessionId=${encodeURIComponent(sessionId)}&includeDescendants=true`
        anchor.download = `dsh-session-${sessionId}.zip`
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
      }
      if (result.result.kind === 'error') setGlobalError(result.result.text || 'That command failed.')
      host.observe({ verb: 'run', target: sessionId, summary: `Ran ${line}`, sessionId })
    } catch (error) {
      setGlobalError(`Could not run ${line}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [createChat, currentId, host, rpc])

  const catalog = useMemo<SlashCommand[]>(() => [
    MODEL_COMMAND,
    ...hostCommands.map((command) => ({ name: command.name, description: command.description, hint: command.input?.hint })),
  ], [hostCommands])

  const knownCommandNames = useMemo(() => new Set(catalog.filter((command) => !command.clientOnly).map((command) => command.name)), [catalog])

  const pickFromMenu = useCallback((pick: MenuPick) => {
    setCommandsOpen(false)
    if (pick.kind === 'skill') { setValue(`/${pick.skill.name} `); return }
    const { command } = pick
    if (command.clientOnly && command.name === 'model') { setModelsOpen(true); return }
    if (command.hint) { setValue(`/${command.name} `); return }
    void executeSlash(`/${command.name}`)
  }, [executeSlash, setValue])

  const send = useCallback(async () => {
    if (running) { if (currentId) await rpc('session.cancel', { sessionId: currentId }).catch(() => undefined); return }
    const text = value.trim()
    const selectedFiles = files
    if (!text && !selectedFiles.length) return
    // A bare slash line naming a host command never becomes a model prompt.
    if (!selectedFiles.length && text.startsWith('/')) {
      const token = /^\/([a-z][a-z0-9_-]*)/i.exec(text)?.[1]?.toLowerCase()
      if (token && knownCommandNames.has(token) && !skills.some((skill) => skill.name.toLowerCase() === token)) {
        await executeSlash(text)
        return
      }
    }
    let sessionId = currentId
    try {
      if (!sessionId) sessionId = await createChat()
      setValue('')
      setFiles([])
      setPending({ id: crypto.randomUUID(), text, files: selectedFiles })
      setLive(emptyLiveTurn())
      setRunning(true)
      await rpc('session.prompt', { sessionId, mode: 'queue', content: await promptContent(text, selectedFiles), clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
      host.observe({ verb: 'run', target: sessionId, summary: `Prompted ${model.label}`, sessionId })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setLive((current) => ({ ...(current || emptyLiveTurn()), error: message, done: true, thinking: false, phase: 'Turn stopped' }))
      setRunning(false)
    }
  }, [createChat, currentId, executeSlash, files, host, knownCommandNames, model.label, rpc, running, skills, value])

  const closeModels = useCallback(() => {
    setModelsOpen(false)
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-mv-app="chat"] [data-model-button]')?.focus())
  }, [])

  const branchFrom = useCallback(async (atSeq: number) => {    if (!currentId) return
    try {
      const child = await rpc<{ sessionId: string }>('session.fork', { sessionId: currentId, atSeq })
      await loadSessions()
      await openSession(child.sessionId)
      host.observe({ verb: 'fork', target: child.sessionId, summary: 'Branched the Assistant thread', sessionId: child.sessionId })
    } catch (error) {
      setGlobalError(`Could not branch this chat: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [currentId, host, loadSessions, openSession, rpc])

  const renameSession = useCallback(async (sessionId: string, title: string) => {
    try {
      await rpc('session.rename', { sessionId, title })
      await loadSessions()
    } catch (error) {
      setGlobalError(`Could not rename this chat: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [loadSessions, rpc])

  // No atSeq: the host forks at the source's last completed turn.
  const forkSession = useCallback(async (sessionId: string) => {
    try {
      const child = await rpc<{ sessionId: string }>('session.fork', { sessionId })
      await loadSessions()
      await openSession(child.sessionId)
    } catch (error) {
      setGlobalError(`Could not fork this chat: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [loadSessions, openSession, rpc])

  const archiveSession = useCallback(async (sessionId: string) => {
    const previous = archived
    setArchived((current) => new Set(current).add(sessionId))
    if (sessionId === currentId) { setCurrentId(null); setEvents([]); setLive(null) }
    try {
      const result = await rpc<{ archivedSessionIds?: string[] }>('workspace.archiveSession', { sessionId })
      if (result.archivedSessionIds) setArchived(new Set(result.archivedSessionIds))
    } catch (error) {
      setArchived(previous)
      setGlobalError(`Could not archive this chat: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [archived, currentId, rpc])

  const selectModel = useCallback(async (provider: string, selected: string, label: string) => {
    const previous = model
    setModel({ provider, model: selected, label })
    closeModels()
    try {
      if (currentId) await rpc('session.selectModel', { sessionId: currentId, provider, model: selected })
      host.observe({ verb: 'select', target: `${provider}/${selected}`, summary: `Selected ${label} for Assistant` })
    } catch (error) {
      setModel(previous)
      setGlobalError(`Could not select model: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [closeModels, currentId, host, model, rpc])

  const respondApproval = useCallback((approval: ApprovalState, outcome: 'allowed-once' | 'rejected') => {
    fetch('/api/respond', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-response', rpcId: approval.frame.rpcId, result: { ok: true, value: { sessionId: approval.payload.sessionId, approvalId: approval.payload.approvalId, outcome } } }) }).catch(() => undefined)
  }, [])

  const answerQuestion = useCallback((answers: QuestionAnswer[]) => {
    if (!question) return
    const { frame, payload } = question
    setQuestion(null)
    fetch('/api/respond', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-response', rpcId: frame.rpcId, result: { ok: true, value: { sessionId: payload.sessionId, answer: { answers } } } }) })
      .catch(() => setGlobalError('Your answer could not be delivered to the agent.'))
  }, [question])

  useEffect(() => {
    if (new URLSearchParams(location.search).get('assistant-redesign') !== '1') return
    const event = (type: string, data: JsonObject = {}) => setLive((current) => reduceLiveEvents(current || emptyLiveTurn(), [{ type, data }]))
    const driver: AssistantReviewDriver = {
      begin() { setLive(emptyLiveTurn()); setRunning(true); setEvents([]) },
      reasoning(text) {
        setLive((current) => {
          let next = current || emptyLiveTurn()
          if (!(0 in next.reasoningBlocks)) next = reduceLiveEvents(next, [{ type: 'assistant/chunk', data: { chunk: { type: 'block-start', index: 0, blockType: 'reasoning' } } }])
          return reduceLiveEvents(next, [{ type: 'assistant/chunk', data: { chunk: { type: 'reasoning-delta', index: 0, text } } }])
        })
      },
      text(text) { event('assistant/chunk', { chunk: { type: 'text-delta', index: 1, text } }) },
      event,
      error(message) { setLive((current) => ({ ...(current || emptyLiveTurn()), error: message, done: true, thinking: false, phase: 'Turn stopped' })) },
      finish() { event('turn/end', { reason: { kind: 'stop' } }); setRunning(false) },
    }
    const target = reviewTarget as (HTMLElement & { assistantReview?: AssistantReviewDriver }) | undefined
    if (win) win.assistantReview = driver
    if (target) target.assistantReview = driver
    return () => { if (win) delete win.assistantReview; if (target) delete target.assistantReview }
  }, [reviewTarget, win])

  const summary = sessions.find((item) => item.sessionId === currentId)
  const title = summary ? sessionTitle(summary) : 'Assistant'

  return <div data-mv-app="chat" className="as-react-root">
    <LocalIcons />
    <div className="as-shell" data-side={sideOpen ? 'open' : 'closed'} data-trace={traceOpen ? 'open' : 'closed'}>
      <SessionSidebar
        sessions={filteredSessions}
        currentId={currentId}
        query={query}
        logoUrl={logoUrl}
        open={sideOpen}
        onQuery={setQuery}
        onOpen={(id) => { void openSession(id); if (narrow) setSideOpen(false) }}
        onNew={() => { newChat(); if (narrow) setSideOpen(false) }}
        onClose={() => setSideOpen(false)}
        onRename={(id, title) => void renameSession(id, title)}
        onFork={(id) => void forkSession(id)}
        onArchive={(id) => void archiveSession(id)}
      />
      <main className="as-main">
        <Toolbar title={title} link={link} sideOpen={sideOpen} traceOpen={traceOpen} logoUrl={logoUrl} onToggleSide={() => setSideOpen((open) => !open)} onToggleTrace={() => setTraceOpen((open) => !open)} onRefresh={() => { if (currentId) void openSession(currentId); else void loadSessions() }} />
        <MessageThread events={events} live={live} pending={pending} sessionId={currentId} modelLabel={model.label} loading={loading} markUrl={markUrl} onStarter={(text) => setValue(text)} onOpenTrajectory={() => setTraceOpen(true)} onBranch={(atSeq) => void branchFrom(atSeq)} />
        <div className="as-compose-wrap">
          <div className="as-approvals">{[...approvals.values()].map((approval) => <div className="as-approval" key={approval.payload.approvalId}><div className="as-approval-head">{approval.payload.toolName || 'A tool'} wants to run</div><p>{approval.payload.reason || 'Review this action before the agent continues.'}</p><div className="as-approval-actions"><button type="button" onClick={() => respondApproval(approval, 'allowed-once')}>Allow once</button><button type="button" onClick={() => respondApproval(approval, 'rejected')}>Reject</button></div></div>)}</div>
          {globalError && <div className="as-global-error"><button type="button" onClick={() => setGlobalError(null)} aria-label="Dismiss error"><Icon name="i-x" /></button><span>{globalError}</span></div>}
          {question && <QuestionCard
            key={question.frame.rpcId}
            questions={question.payload.questions || []}
            onAnswer={answerQuestion}
            onSkip={() => answerQuestion((question.payload.questions || []).map((item) => ({ id: item.id, selected: [] })))}
          />}
          <Composer
            value={value}
            files={files}
            model={model}
            modelOpen={modelsOpen}
            running={running}
            modelMenu={<ModelDropdown open={modelsOpen} groups={groups} selected={model} onClose={closeModels} onSelect={(provider, selected, label) => void selectModel(provider, selected, label)} />}
            commandsOpen={commandsOpen}
            commandMenu={commandsOpen && <CommandMenu filter={value.startsWith('/') ? value.slice(1) : ''} commands={catalog} skills={skills} onPick={pickFromMenu} onClose={() => setCommandsOpen(false)} />}
            contextButton={<ContextButton pressure={projections.contextPressure as ContextPressure | undefined} open={contextOpen} onToggle={() => setContextOpen((open) => !open)} />}
            contextPanel={contextOpen && <ContextMeter
              pressure={projections.contextPressure as ContextPressure | undefined}
              breakdown={projections.contextBreakdown as ContextBreakdown | undefined}
              onClose={() => setContextOpen(false)}
            />}
            onValue={(next) => { setValue(next); if (next.startsWith('/') && !next.includes(' ')) setCommandsOpen(true); else if (commandsOpen) setCommandsOpen(false) }}
            onFiles={(next) => setFiles((current) => [...current, ...next])}
            onRemoveFile={(index) => setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}
            onOpenModels={() => setModelsOpen((open) => !open)}
            onOpenCommands={() => setCommandsOpen((open) => !open)}
            onSend={() => void send()}
          />
        </div>
      </main>
      <TrajectoryPane events={events} onClose={() => setTraceOpen(false)} />
    </div>
  </div>
}