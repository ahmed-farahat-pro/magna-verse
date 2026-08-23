import { describe, expect, it } from 'vitest'
import { attachedNamesFromContent, toolSummary, userTextFromContent } from './content'

describe('attachment presentation', () => {
  const content = [
    { type: 'text', text: 'Summarize this file' },
    { type: 'text', text: '\n\nAttached file: activity.md\n```\n# Private payload\n```' },
  ]

  it('keeps attachment payloads out of the visible user message', () => {
    expect(userTextFromContent(content)).toBe('Summarize this file')
  })

  it('retains the attachment name for a compact chip', () => {
    expect(attachedNamesFromContent(content)).toEqual(['activity.md'])
  })
})

describe('toolSummary', () => {
  it('reads a shell call by its description and leaves the command as the input', () => {
    expect(toolSummary({ name: 'bash', arguments: '{"command":"cd /home/saad/work && firecrawl search x -o out.json","description":"Re-run search for latest MagnaVERSE news"}' }))
      .toEqual({
        title: 'Bash',
        subject: 'Re-run search for latest MagnaVERSE news',
        input: 'cd /home/saad/work && firecrawl search x -o out.json',
      })
  })

  it('keeps the remaining arguments as JSON when more than one is left', () => {
    expect(toolSummary({ name: 'read', arguments: '{"description":"Read the manifest","path":"package.json","limit":40}' }))
      .toEqual({ title: 'Read', subject: 'Read the manifest', input: '{\n  "path": "package.json",\n  "limit": 40\n}' })
  })

  it('falls back to the primary argument when a tool describes nothing', () => {
    expect(toolSummary({ name: 'glob', arguments: '{"pattern":"*.md"}' }))
      .toEqual({ title: 'Glob', subject: '*.md', input: '{\n  "pattern": "*.md"\n}' })
  })

  it('titles known harness tools the way dsh does', () => {
    expect(toolSummary({ name: 'ask_user_question', arguments: '{}' }).title).toBe('Ask question')
    expect(toolSummary({ name: 'todo_write', arguments: '{}' }).title).toBe('Update to-do list')
  })

  it('reads an unmapped tool as prose rather than a wire identifier', () => {
    expect(toolSummary({ name: 'firecrawl_search', arguments: '{}' }).title).toBe('Firecrawl search')
  })
})