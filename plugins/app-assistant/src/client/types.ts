export type JsonObject = Record<string, unknown>

export interface ContentBlock extends JsonObject {
  type?: string
  text?: string
  content?: ContentBlock[]
  attachment?: {
    attachmentId: string
    mediaType: string
    name?: string
  }
}

export interface SessionEvent {
  type: string
  seq?: number
  time?: number
  data?: JsonObject
}

export interface SessionSummary {
  sessionId: string
  updatedAt: number
  running?: boolean
  blank?: boolean
  agentPreset?: string
  cwd?: string
  projections?: { values?: { title?: string | { title?: string } } }
}

export interface ModelInfo extends JsonObject {
  id: string
  name?: string
  description?: string
  contextWindow?: number
  contextLength?: number
  maxContextTokens?: number
}

export interface ModelGroup extends JsonObject {
  id: string
  name?: string
  models?: ModelInfo[]
}

export interface SelectedModel {
  provider: string | null
  model: string | null
  label: string
}

export interface LiveTool {
  callId: string
  name: string
  arguments: string
  result: string
  state: 'running' | 'done' | 'error'
}

/** One entry of a turn's activity timeline, ordered by when the harness emitted it. */
export type TurnSegment =
  | { kind: 'reasoning'; id: string; text: string }
  | { kind: 'text'; id: string; text: string }
  | { kind: 'tool'; id: string; tool: LiveTool }

export interface LiveTurn {
  turn: number | null
  startedAt: number
  text: string
  reasoning: string
  reasoningBlocks: Record<number, string>
  thinking: boolean
  thinkMs: number
  durationMs: number
  phase: string
  tools: LiveTool[]
  segments: TurnSegment[]
  error: string | null
  done: boolean
}

export interface ApprovalRequest extends JsonObject {
  sessionId: string
  approvalId: string
  toolName?: string
  reason?: string
}

export interface QuestionOption {
  label: string
  description?: string
}

export interface UserQuestion {
  id: string
  question?: string
  detail?: string
  options?: QuestionOption[]
  multiSelect?: boolean
  allowFreeformInput?: boolean
}

export interface QuestionRequest extends JsonObject {
  sessionId: string
  questions?: UserQuestion[]
}

/** One answer per asked question; `selected` carries option labels, not indices. */
export interface QuestionAnswer {
  id: string
  selected: string[]
  custom?: string
}

export interface MuxFrame extends JsonObject {
  rpcId?: string
}

export interface MVDshBridge {
  rpc<T = unknown>(method: string, payload?: JsonObject): Promise<T>
  on(handler: (kind: string, payload: JsonObject, frame: MuxFrame) => void): () => void
  link(): string
}

/** The Console's global question overlay; an app claims a session to render inline instead. */
export interface MVQuestionsBridge {
  claim?(sessionId: string): () => void
}

export interface AssistantHost {
  observe(action: JsonObject): void
}

export interface AssistantWindow {
  node?: HTMLElement
  assistantReview?: AssistantReviewDriver
}

export interface AssistantReviewDriver {
  begin(): void
  reasoning(text: string): void
  text(text: string): void
  event(type: string, data?: JsonObject): void
  error(message: string): void
  finish(): void
}

declare global {
  interface Window {
    MVDsh: MVDshBridge
    MVQuestions?: MVQuestionsBridge
  }
}