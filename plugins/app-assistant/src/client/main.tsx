import { createRoot } from 'react-dom/client'
import assistantCss from './assistant.css?inline'
import { AssistantApp } from './AssistantApp'
import type { AssistantHost, AssistantWindow } from './types'

export const manifest = { id: 'chat', name: 'Assistant' }

export function mount(host: AssistantHost, element: HTMLElement, win?: AssistantWindow) {
  element.replaceChildren()
  const chunkBase = import.meta.url.slice(0, import.meta.url.lastIndexOf('/'))
  const rendererAsset = (path: string) => `${chunkBase}/../vendor/${path}`
  const clientAsset = (path: string) => `${chunkBase}/../${path}`
  const stylesheets = [rendererAsset('katex/katex.min.css'), rendererAsset('highlight.css')].map((href) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    document.head.append(link)
    return link
  })
  const reactRoot = createRoot(element)
  reactRoot.render(<><style>{assistantCss}</style><AssistantApp host={host} win={win} reviewTarget={element} logoUrl={clientAsset('magna-logo.svg')} markUrl={clientAsset('logo.svg')} /></>)
  return () => {
    reactRoot.unmount()
    stylesheets.forEach((link) => link.remove())
    element.replaceChildren()
  }
}