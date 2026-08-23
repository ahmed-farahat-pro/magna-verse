import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './Icon'

/** Mirrors dsh CommandDescriptor from the commands/list remote. */
export interface SlashCommand {
  name: string
  description: string
  hint?: string
  /** Handled entirely in the Assistant client; never sent to the harness. */
  clientOnly?: boolean
}

/** Mirrors dsh SkillEntry from the skill.list unary RPC. */
export interface SkillEntry {
  name: string
  description: string
}

export type MenuPick =
  | { kind: 'command'; command: SlashCommand }
  | { kind: 'skill'; skill: SkillEntry }

/**
 * Client-only contributions sit beside the host catalogue: the harness has no
 * /model command because model selection is a UI concern.
 */
export const MODEL_COMMAND: SlashCommand = {
  name: 'model',
  description: 'Select the model for this conversation',
  hint: '<provider/model>',
  clientOnly: true,
}

interface CommandMenuProps {
  filter: string
  commands: SlashCommand[]
  skills: SkillEntry[]
  onPick(pick: MenuPick): void
  onClose(): void
}

interface MenuRow {
  key: string
  group: 'Commands' | 'Skills'
  name: string
  description: string
  hint?: string
  pick: MenuPick
}

export function CommandMenu({ filter, commands, skills, onPick, onClose }: CommandMenuProps) {
  const menu = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)

  const rows = useMemo<MenuRow[]>(() => {
    const needle = filter.trim().toLowerCase()
    const match = (name: string) => !needle || name.toLowerCase().startsWith(needle)
    return [
      ...commands.filter((command) => match(command.name)).map((command): MenuRow => ({
        key: `cmd-${command.name}`, group: 'Commands' as const, name: command.name, description: command.description,
        hint: command.hint, pick: { kind: 'command' as const, command },
      })),
      ...skills.filter((skill) => match(skill.name)).map((skill): MenuRow => ({
        key: `skill-${skill.name}`, group: 'Skills' as const, name: skill.name, description: skill.description,
        pick: { kind: 'skill' as const, skill },
      })),
    ]
  }, [commands, filter, skills])

  useEffect(() => { setActive(0) }, [filter])

  useEffect(() => {
    const away = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) onClose() }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose(); return }
      if (!rows.length) return
      if (event.key === 'ArrowDown') { event.preventDefault(); setActive((at) => (at + 1) % rows.length) }
      if (event.key === 'ArrowUp') { event.preventDefault(); setActive((at) => (at - 1 + rows.length) % rows.length) }
      if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); onPick(rows[active].pick) }
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true) }
  }, [active, onClose, onPick, rows])

  if (!rows.length) return null

  let lastGroup = ''
  return <div ref={menu} className="as-cmd-pop" role="listbox" aria-label="Commands and skills">
    <div className="as-cmd-scroll">
      {rows.map((row, index) => {
        const header = row.group !== lastGroup ? row.group : null
        lastGroup = row.group
        return <div key={row.key}>
          {header && <div className="as-cmd-head" data-group={row.group}>{header}</div>}
          <button
            type="button"
            role="option"
            aria-selected={index === active}
            className="as-cmd-row"
            onPointerEnter={() => setActive(index)}
            onClick={() => onPick(row.pick)}
          >
            <span className="as-cmd-name">{row.name}</span>
            <span className="as-cmd-desc">{row.description}</span>
            {row.hint && <span className="as-cmd-hint">{row.hint}</span>}
          </button>
        </div>
      })}
    </div>
  </div>
}

export interface ContextPressure {
  pressureTokens?: number
  projectedTokens?: number
  contextWindow?: number
}

export interface ContextBreakdown {
  systemTokens: number
  toolsTokens: number
  messageTokens: number
}

/** Same scaling as the dsh status line: 1.2K, 10.7K, 1.1M. */
export function formatTokens(count: number): string {
  const scaled = (value: number) => value >= 100 ? String(Math.round(value)) : String(Math.round(value * 10) / 10)
  if (count < 1_000) return String(count)
  if (count < 1_000_000) return `${scaled(count / 1_000)}K`
  return `${scaled(count / 1_000_000)}M`
}

export function contextOccupancy(pressure: ContextPressure | undefined) {
  const used = pressure?.projectedTokens ?? pressure?.pressureTokens
  if (used === undefined || pressure?.contextWindow === undefined) return null
  return { percent: Math.min(100, Math.round(used / pressure.contextWindow * 100)), used, window: pressure.contextWindow }
}

const SEGMENTS = [
  { key: 'systemTokens', label: 'System prompt', tone: 'system' },
  { key: 'toolsTokens', label: 'Tools', tone: 'tools' },
  { key: 'messageTokens', label: 'Messages', tone: 'messages' },
] as const

interface ContextMeterProps {
  pressure?: ContextPressure
  breakdown?: ContextBreakdown
  onClose(): void
}

export function ContextMeter({ pressure, breakdown, onClose }: ContextMeterProps) {
  const panel = useRef<HTMLDivElement>(null)
  const context = contextOccupancy(pressure)

  useEffect(() => {
    const away = (event: PointerEvent) => { if (!panel.current?.contains(event.target as Node)) onClose() }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key) }
  }, [onClose])

  const total = breakdown ? breakdown.systemTokens + breakdown.toolsTokens + breakdown.messageTokens : 0
  const percent = context?.percent ?? 0

  return <div ref={panel} className="as-ctx-pop">
    {context ? <>
      <div className="as-ctx-top">
        <span className="as-ctx-percent">{percent}%</span>
        <span className="as-ctx-of">of context used</span>
        <span className="as-ctx-count">~{formatTokens(context.used)} / {formatTokens(context.window)}</span>
      </div>
      <div className="as-ctx-bar" role="img" aria-label={`${percent}% of the context window used`}>
        {total > 0
          ? SEGMENTS.map((segment) => <i key={segment.key} data-tone={segment.tone} style={{ width: `${percent * breakdown![segment.key] / total}%` }} />)
          : <i data-tone="messages" style={{ width: `${percent}%` }} />}
      </div>
      {breakdown && total > 0 && <div className="as-ctx-rows">
        {SEGMENTS.map((segment) => <div className="as-ctx-row" key={segment.key}>
          <i data-tone={segment.tone} />
          <span>{segment.label}</span>
          <span className="as-ctx-row-count">~{formatTokens(breakdown[segment.key])}</span>
        </div>)}
      </div>}
      <p className="as-ctx-note">Composition is estimated; the total is anchored to the provider's own count.</p>
    </> : <p className="as-ctx-note">Context usage appears once the model reports its first request.</p>}
  </div>
}

interface ContextButtonProps {
  pressure?: ContextPressure
  open: boolean
  onToggle(): void
}

export function ContextButton({ pressure, open, onToggle }: ContextButtonProps) {
  const context = contextOccupancy(pressure)
  if (!context) return null
  return <button
    type="button"
    className="as-ctx-btn"
    aria-expanded={open}
    aria-label="Context window usage"
    title="Context window usage"
    onClick={onToggle}
  >
    <Icon name="as-i-gauge" />
    <span>{context.percent}%</span>
  </button>
}
