import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { LOCAL_PROVIDERS } from '../content'
import type { ModelGroup, SelectedModel } from '../types'
import { Icon } from './Icon'

interface ModelDropdownProps {
  open: boolean
  groups: ModelGroup[]
  selected: SelectedModel
  onClose(): void
  onSelect(provider: string, model: string, label: string): void
}

export function ModelDropdown({ open, groups, selected, onClose, onSelect }: ModelDropdownProps) {
  const reducedMotion = useReducedMotion()
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query.trim().toLowerCase())
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const total = groups.reduce((count, group) => count + (group.models?.length || 0), 0)
  const ordered = useMemo(
    () => groups.slice().sort((a, b) => Number(LOCAL_PROVIDERS.has(b.id)) - Number(LOCAL_PROVIDERS.has(a.id))),
    [groups],
  )
  const filtered = useMemo(() => ordered.map((group) => ({
    ...group,
    models: (group.models || []).filter((model) => !deferred
      || `${model.name || model.id} ${model.id} ${group.id} ${group.name || ''}`.toLowerCase().includes(deferred)),
  })).filter((group) => group.models.length), [deferred, ordered])
  const visible = filtered.reduce((count, group) => count + group.models.length, 0)

  useEffect(() => {
    if (!open) { setQuery(''); return }
    requestAnimationFrame(() => inputRef.current?.focus())
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (event.key !== 'Tab' || !panelRef.current) return
      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>('input, button:not([disabled])')]
      if (!focusable.length) return
      const index = focusable.indexOf(document.activeElement as HTMLElement)
      const next = event.shiftKey
        ? focusable[(index <= 0 ? focusable.length : index) - 1]
        : focusable[(index + 1) % focusable.length]
      event.preventDefault()
      next.focus()
    }
    const pointer = (event: PointerEvent) => {
      const target = event.target as HTMLElement
      if (panelRef.current?.contains(target) || target.closest('[data-model-button]')) return
      onClose()
    }
    document.addEventListener('keydown', keydown)
    document.addEventListener('pointerdown', pointer)
    return () => {
      document.removeEventListener('keydown', keydown)
      document.removeEventListener('pointerdown', pointer)
    }
  }, [onClose, open])

  const moveFocus = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const rows = [...panelRef.current!.querySelectorAll<HTMLButtonElement>('.as-model-row')]
    const index = rows.indexOf(event.currentTarget)
    const next = event.key === 'Home' ? rows[0]
      : event.key === 'End' ? rows.at(-1)
      : rows[Math.max(0, Math.min(rows.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]
    if (next) { event.preventDefault(); next.focus() }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          className="as-model-pop"
          role="dialog"
          aria-label="Choose model"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
          transition={{ duration: reducedMotion ? 0.08 : 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="as-model-find">
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search models"
              aria-label="Filter models"
              onKeyDown={(event) => {
                if (event.key !== 'ArrowDown') return
                event.preventDefault()
                panelRef.current?.querySelector<HTMLButtonElement>('.as-model-row')?.focus()
              }}
            />
            <span className="as-model-count">{deferred ? `${visible}/${total}` : total}</span>
          </div>
          <div className="as-model-scroll">
            {!filtered.length && <div className="as-model-empty">No models match this search.</div>}
            {filtered.map((group) => (
              <div key={group.id}>
                <div className="as-model-group">{group.name || group.id}</div>
                {group.models.map((model) => {
                  const local = LOCAL_PROVIDERS.has(group.id)
                  const active = group.id === selected.provider && model.id === selected.model
                  return (
                    <button
                      key={`${group.id}/${model.id}`}
                      type="button"
                      className="as-model-row"
                      aria-pressed={active}
                      tabIndex={active ? 0 : -1}
                      onKeyDown={moveFocus}
                      onClick={() => onSelect(group.id, model.id, model.name || model.id)}
                    >
                      <span className="as-dot" data-state={local ? 'done' : 'cloud'} />
                      <span className="as-model-name">{model.name || model.id}</span>
                      <span className="as-model-res">{local ? 'local' : 'cloud'}</span>
                      <span className="as-check">{active && <Icon name="i-check" />}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
