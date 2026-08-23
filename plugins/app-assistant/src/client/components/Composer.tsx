import { useEffect, useRef } from 'react'
import { LOCAL_PROVIDERS, fileKind } from '../content'
import type { SelectedModel } from '../types'
import { Icon } from './Icon'

interface ComposerProps {
  value: string
  files: File[]
  model: SelectedModel
  modelOpen: boolean
  running: boolean
  modelMenu?: React.ReactNode
  commandsOpen: boolean
  commandMenu?: React.ReactNode
  contextButton?: React.ReactNode
  contextPanel?: React.ReactNode
  onValue(value: string): void
  onFiles(files: File[]): void
  onRemoveFile(index: number): void
  onOpenModels(): void
  onOpenCommands(): void
  onSend(): void
}

export function Composer({ value, files, model, modelOpen, running, modelMenu, commandsOpen, commandMenu, contextButton, contextPanel, onValue, onFiles, onRemoveFile, onOpenModels, onOpenCommands, onSend }: ComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(input.scrollHeight, 150)}px`
  }, [value])
  const local = model.provider ? LOCAL_PROVIDERS.has(model.provider) : false
  return <div className="as-compose">
    <div className="as-attachment-list">{files.map((file, index) => <div className="as-attachment" key={`${file.name}-${file.lastModified}`}><Icon name={fileKind(file) === 'image' ? 'i-image' : 'as-i-paperclip'} /><span className="as-attachment-name">{file.name}</span><button className="as-attachment-remove" type="button" onClick={() => onRemoveFile(index)} aria-label={`Remove ${file.name}`}><Icon name="i-x" /></button></div>)}</div>
    <textarea ref={inputRef} className="as-input" value={value} onChange={(event) => onValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !commandsOpen) { event.preventDefault(); onSend() } }} rows={1} placeholder="Ask anything, or type / for commands..." aria-label="Message Assistant" />
    <div className="as-compose-foot">
      <button className="as-icon-btn" type="button" onClick={() => fileRef.current?.click()} aria-label="Attach images or files" title="Attach images or files"><Icon name="as-i-paperclip" /></button>
      <input ref={fileRef} type="file" multiple hidden aria-label="Choose attachments" onChange={(event) => { onFiles([...event.target.files || []]); event.target.value = '' }} />
      <button className="as-cmd-btn" type="button" onClick={onOpenCommands} aria-expanded={commandsOpen} aria-label="Commands" title="Commands"><Icon name="as-i-slash" /><span>Commands</span></button>
      <span className="as-compose-gap" />
      <button className="as-model-btn" type="button" data-model-button onClick={onOpenModels} aria-haspopup="dialog" aria-expanded={modelOpen}><i className="as-model-dot" data-local={local} /><span className="as-model-label">{model.label || 'Choose model'}</span><Icon name="i-chev-d" className="as-model-caret" /></button>
      {contextButton}
      <button className="as-send" type="button" onClick={onSend} disabled={!running && !value.trim() && !files.length} aria-label={running ? 'Stop response' : 'Send message'}><Icon name={running ? 'i-x' : 'i-send'} /></button>
    </div>
    {modelMenu}
    {commandMenu}
    {contextPanel}
  </div>
}