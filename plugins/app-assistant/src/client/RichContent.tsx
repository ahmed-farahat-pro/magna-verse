import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/common'
import katex from 'katex'
import { marked } from 'marked'
import { memo, useEffect, useMemo, useRef } from 'react'

let mermaidPromise: Promise<(typeof import('mermaid'))['default']> | null = null

function loadMermaid() {
  if (!mermaidPromise) mermaidPromise = import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'dark',
      securityLevel: 'strict',
      themeVariables: {
        darkMode: true,
        background: '#0a1018',
        primaryColor: '#123148',
        primaryTextColor: '#edf8ff',
        primaryBorderColor: '#38bdf8',
        lineColor: '#91a9bd',
        secondaryColor: '#153b32',
        secondaryTextColor: '#d9fff2',
        secondaryBorderColor: '#45d6a1',
        tertiaryColor: '#392c18',
        tertiaryTextColor: '#fff0c7',
        tertiaryBorderColor: '#e7ad4f',
        noteBkgColor: '#202b3a',
        noteTextColor: '#f2f3f6',
        noteBorderColor: '#7f8da3',
        clusterBkg: '#101722',
        clusterBorder: '#38465b',
        edgeLabelBackground: '#0b111a',
        fontFamily: '"Segoe UI Variable", "Segoe UI", sans-serif',
      },
    })
    return mermaid
  })
  return mermaidPromise
}

const mermaidCache = new Map<string, string>()

function hasCompleteMermaidFence(markdown: string, source: string): boolean {
  const normalized = source.trim()
  return [...markdown.matchAll(/```mermaid[^\n]*\n([\s\S]*?)```/gi)].some((match) => match[1].trim() === normalized)
}

function renderMath(node: HTMLElement) {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
    acceptNode(textNode) {
      const parent = textNode.parentElement
      if (!parent || parent.closest('pre, code, .katex, script, style')) return NodeFilter.FILTER_REJECT
      return /\\\[|\\\(|\$\$|(?<!\\)\$[^$\n]+\$/.test((textNode as Text).data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
    },
  })
  const targets: Text[] = []
  while (walker.nextNode()) targets.push(walker.currentNode as Text)
  const expression = /\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\\\(([\s\S]+?)\\\)|(?<!\\)\$([^$\n]+?)\$/g
  for (const textNode of targets) {
    const text = textNode.data
    expression.lastIndex = 0
    let match: RegExpExecArray | null
    let offset = 0
    const fragment = document.createDocumentFragment()
    while ((match = expression.exec(text))) {
      if (match.index > offset) fragment.append(document.createTextNode(text.slice(offset, match.index)))
      const displayMode = Boolean(match[1] || match[2])
      const math = document.createElement(displayMode ? 'div' : 'span')
      math.className = displayMode ? 'as-math-display' : 'as-math-inline'
      math.innerHTML = katex.renderToString(match[1] || match[2] || match[3] || match[4] || '', { displayMode, throwOnError: false, strict: 'ignore' })
      fragment.append(math)
      offset = expression.lastIndex
    }
    if (!offset) continue
    if (offset < text.length) fragment.append(document.createTextNode(text.slice(offset)))
    textNode.parentNode?.replaceChild(fragment, textNode)
  }
}

function controlsMarkup() {
  return '<div class="as-diagram-controls"><button type="button" data-diagram-action="pan" aria-label="Toggle pan mode" aria-pressed="false" title="Pan mode"><svg class="as-ico"><use href="#as-i-hand"></use></svg></button><button type="button" data-diagram-action="zoom-out" aria-label="Zoom out" title="Zoom out"><svg class="as-ico"><use href="#as-i-zoom-out"></use></svg></button><button type="button" data-diagram-action="zoom-in" aria-label="Zoom in" title="Zoom in"><svg class="as-ico"><use href="#as-i-zoom-in"></use></svg></button></div>'
}

function makeDiagramInteractive(diagram: HTMLElement, canvas: HTMLElement) {
  const svg = canvas.querySelector('svg')
  if (!svg) return
  svg.removeAttribute('width')
  svg.removeAttribute('height')
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')
  const viewport = { scale: 1, x: 0, y: 0, pan: false, pointerId: null as number | null, startX: 0, startY: 0 }
  const status = diagram.querySelector<HTMLElement>('.as-diagram-status')
  const apply = () => {
    svg.style.transform = `translate(${viewport.x}px,${viewport.y}px) scale(${viewport.scale})`
    if (status) status.textContent = `${Math.round(viewport.scale * 100)}%`
  }
  const zoom = (direction: number) => {
    viewport.scale = Math.min(3, Math.max(0.45, viewport.scale + direction * 0.2))
    if (viewport.scale === 1) { viewport.x = 0; viewport.y = 0 }
    apply()
  }
  const pan = diagram.querySelector<HTMLButtonElement>('[data-diagram-action="pan"]')
  pan?.addEventListener('click', () => {
    viewport.pan = !viewport.pan
    canvas.dataset.pan = String(viewport.pan)
    pan.setAttribute('aria-pressed', String(viewport.pan))
  })
  diagram.querySelector('[data-diagram-action="zoom-out"]')?.addEventListener('click', () => zoom(-1))
  diagram.querySelector('[data-diagram-action="zoom-in"]')?.addEventListener('click', () => zoom(1))
  canvas.addEventListener('dblclick', () => { viewport.scale = 1; viewport.x = 0; viewport.y = 0; apply() })
  canvas.addEventListener('wheel', (event) => { if (viewport.pan) { event.preventDefault(); zoom(event.deltaY < 0 ? 1 : -1) } }, { passive: false })
  canvas.addEventListener('pointerdown', (event) => {
    if (!viewport.pan) return
    viewport.pointerId = event.pointerId
    viewport.startX = event.clientX - viewport.x
    viewport.startY = event.clientY - viewport.y
    canvas.dataset.dragging = 'true'
    canvas.setPointerCapture(event.pointerId)
  })
  canvas.addEventListener('pointermove', (event) => {
    if (viewport.pointerId !== event.pointerId) return
    viewport.x = event.clientX - viewport.startX
    viewport.y = event.clientY - viewport.startY
    apply()
  })
  const stop = (event: PointerEvent) => { if (viewport.pointerId === event.pointerId) { viewport.pointerId = null; canvas.dataset.dragging = 'false' } }
  canvas.addEventListener('pointerup', stop)
  canvas.addEventListener('pointercancel', stop)
  apply()
}

async function decorate(root: HTMLElement, markdown: string, streaming: boolean, cancelled: () => boolean) {
  for (const link of root.querySelectorAll('a')) { link.target = '_blank'; link.rel = 'noreferrer noopener' }
  renderMath(root)
  for (const pre of root.querySelectorAll('pre')) {
    const code = pre.querySelector('code')
    const languageClass = code ? [...code.classList].find((name) => name.startsWith('language-')) : undefined
    const language = languageClass?.slice(9) || 'text'
    if (language === 'mermaid' && code) {
      const source = code.textContent || ''
      const diagram = document.createElement('section')
      diagram.className = 'as-diagram'
      diagram.innerHTML = `<div class="as-diagram-head"><span class="as-diagram-kind">DIAGRAM</span><span>Mermaid</span><span class="as-diagram-status">rendering</span>${controlsMarkup()}</div><div class="as-diagram-canvas"><div class="as-diagram-pending"><i></i><span>Building diagram from the stream</span></div></div>`
      pre.replaceWith(diagram)
      const canvas = diagram.querySelector<HTMLElement>('.as-diagram-canvas')!
      if (streaming && !hasCompleteMermaidFence(markdown, source)) {
        diagram.querySelector<HTMLElement>('.as-diagram-status')!.textContent = 'receiving source'
        canvas.innerHTML = '<pre class="as-diagram-source"></pre>'
        canvas.querySelector('pre')!.textContent = source
        continue
      }
      try {
        const mermaid = await loadMermaid()
        let svg = mermaidCache.get(source)
        if (!svg) {
          svg = (await mermaid.render(`magna-diagram-${crypto.randomUUID()}`, source)).svg
          mermaidCache.set(source, svg)
          if (mermaidCache.size > 24) mermaidCache.delete(mermaidCache.keys().next().value!)
        }
        if (cancelled() || !diagram.isConnected) continue
        canvas.innerHTML = svg
        makeDiagramInteractive(diagram, canvas)
      } catch (error) {
        if (cancelled() || !diagram.isConnected) continue
        canvas.innerHTML = `<div class="as-diagram-error"></div>`
        canvas.querySelector('.as-diagram-error')!.textContent = `Diagram could not render: ${error instanceof Error ? error.message : String(error)}`
        diagram.querySelector<HTMLElement>('.as-diagram-status')!.textContent = 'needs correction'
      }
      continue
    }
    if (!code) continue
    try { hljs.highlightElement(code) } catch { /* Keep readable source. */ }
    const wrapper = document.createElement('div')
    wrapper.className = 'as-code'
    const header = document.createElement('div')
    header.className = 'as-code-head'
    header.innerHTML = `<span class="as-code-kind">CODE</span><span></span><span class="as-code-live">rendered</span><button class="as-code-copy" type="button" aria-label="Copy code"><svg class="as-ico"><use href="#i-copy"></use></svg><span>Copy</span></button>`
    header.querySelectorAll('span')[1].textContent = language
    header.querySelector('button')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(pre.textContent || ''); header.querySelectorAll('span')[3].textContent = 'Copied' } catch { header.querySelectorAll('span')[3].textContent = 'Select code' }
    })
    pre.parentNode?.insertBefore(wrapper, pre)
    wrapper.append(header, pre)
  }
  if (streaming) root.append(Object.assign(document.createElement('span'), { className: 'as-stream-caret' }))
}

interface RichContentProps {
  markdown: string
  streaming?: boolean
}

export const RichContent = memo(function RichContent({ markdown, streaming = false }: RichContentProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(markdown, { gfm: true, breaks: true }) as string), [markdown])
  useEffect(() => {
    let disposed = false
    const root = rootRef.current
    if (root) void decorate(root, markdown, streaming, () => disposed)
    return () => { disposed = true }
  }, [html, markdown, streaming])
  return <div ref={rootRef} className="as-rich" dangerouslySetInnerHTML={{ __html: html }} />
})