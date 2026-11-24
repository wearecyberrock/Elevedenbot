// Assimilis browser host implementation of `@hermes/plugin-sdk` for the real
// `grokbot-override` GUI (from thomasbek3/hermes-bot-kit, MIT + Apache-2.0).
// Routes every `host.request` / `host.requestProfile` call through Assimilis's
// owner-authenticated `/api/world/botkit/rpc` endpoint and emits real-time
// reducer events (`message.start`, `message.delta`, `message.complete`) back
// into the unmodified Grokbot Override React UI.
import * as React from 'react'

type Listener = (val: any) => void

function atom<T>(initial: T) {
  let value = initial
  const subs = new Set<Listener>()
  return {
    get: () => value,
    set: (next: T) => {
      if (Object.is(value, next)) return
      value = next
      subs.forEach(fn => {
        try { fn(value) } catch {}
      })
    },
    subscribe: (fn: Listener) => {
      subs.add(fn)
      try { fn(value) } catch {}
      return () => { subs.delete(fn) }
    }
  }
}

// Event bus shared with assimilis-main.tsx (`ctx.onEvent`)
const eventListeners = new Map<string, Set<(ev: any) => void>>()

export function emitPluginEvent(type: string, payload: any) {
  const ev = { ...(payload || {}), type }
  const exact = eventListeners.get(type)
  if (exact) exact.forEach(fn => { try { fn(ev) } catch {} })
  const wild = eventListeners.get('*')
  if (wild) wild.forEach(fn => { try { fn(ev) } catch {} })
}

export function subscribePluginEvent(type: string, listener: (ev: any) => void) {
  let set = eventListeners.get(type)
  if (!set) {
    set = new Set()
    eventListeners.set(type, set)
  }
  set.add(listener)
  return () => { set?.delete(listener) }
}

function getCsrfToken(): string {
  try {
    const cfg = (window as any).__HERMES_CONFIG__ || {}
    return String(cfg.csrfToken || '')
  } catch {
    return ''
  }
}

function apiUrl(path: string): string {
  const base = (typeof document !== 'undefined' && document.baseURI) ? document.baseURI : window.location.href
  return new URL(path, base).href
}

async function rpcCall(method: string, params: any, route?: any): Promise<any> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const csrf = getCsrfToken()
  if (csrf) headers['X-Hermes-CSRF-Token'] = csrf
  const res = await fetch(apiUrl('/api/world/botkit/rpc'), {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify({ method, params: params || {}, route: route || null })
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(String(data?.error || `RPC ${method} failed (HTTP ${res.status})`))
  }
  // If the server returned events to feed into Grokbot Override's reducer (e.g. prompt.submit),
  // dispatch them asynchronously right after the RPC resolves so the optimistic user bubble lands first.
  if (Array.isArray(data?.events) && data.events.length) {
    const events = data.events
    setTimeout(() => {
      events.forEach((ev: any) => {
        if (ev && ev.type) emitPluginEvent(ev.type, ev)
      })
    }, 30)
  }
  return data?.result !== undefined ? data.result : data
}

const toastListeners = new Set<(t: { kind: 'info' | 'error'; text: string }) => void>()
export function subscribeToasts(fn: (t: { kind: 'info' | 'error'; text: string }) => void) {
  toastListeners.add(fn)
  return () => { toastListeners.delete(fn) }
}
function pushToast(kind: 'info' | 'error', text: any) {
  let msg = ''
  if (typeof text === 'string') msg = text.trim()
  else if (text && typeof text === 'object') {
    msg = [text.title, text.message || text.body || text.text].filter(Boolean).join(' — ').trim()
  }
  if (!msg) return
  toastListeners.forEach(fn => { try { fn({ kind, text: msg }) } catch {} })
}

export const host: any = {
  state: {
    connectionId: atom<string | null>(null),
    profile: atom<string>('default')
  },
  activeConnectionId: () => null,
  request: async (method: string, params?: any) => rpcCall(method, params),
  requestProfile: async (route: any, method: string, params?: any) => rpcCall(method, params, route),
  onEvent: (type: string, listener: (ev: any) => void) => subscribePluginEvent(type, listener),
  openWorkspace: (id: string, opts?: any) => {
    emitPluginEvent('assimilis.workspace.open', { id, opts })
    return () => { emitPluginEvent('assimilis.workspace.close', { id }) }
  },
  openSession: () => undefined,
  focusOpenWorkspaceSession: () => false,
  undismissPane: () => undefined,
  connections: () => [],
  agents: async () => {
    const res = await rpcCall('profiles.list', { include_sessions: true })
    return {
      agents: Array.isArray(res?.profiles) ? res.profiles : [],
      sources: [{ id: 'local', name: 'This device', local: true, reachable: true }]
    }
  },
  revealPane: (_id: string) => undefined,
  paneVisibility: () => atom(true),
  notify: (msg: any) => pushToast(msg?.kind === 'error' ? 'error' : 'info', msg),
  notifyError: (msg: any) => pushToast('error', msg),
  warmAgent: () => undefined,
  fetch: async (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    const csrf = getCsrfToken()
    if (csrf && init?.method && init.method.toUpperCase() !== 'GET') {
      headers.set('X-Hermes-CSRF-Token', csrf)
    }
    return fetch(apiUrl(path), { ...init, headers, credentials: 'same-origin' })
  }
}

export const PALETTE_AREA = 'palette'
export const PANES_AREA = 'panes'
export const STATUSBAR_AREAS = { left: 'statusBar.left', right: 'statusBar.right' }
export const BOT_CHAT_SESSION_HYDRATION_TIMEOUT_MS = 60_000
export const queryClient = {
  getQueryCache: () => ({ findAll: () => [] }),
  invalidateQueries: () => Promise.resolve()
}

const COLORS = ['#00b894', '#e84393', '#fd9644', '#3b82f6', '#22c55e', '#a855f7', '#06b6d4', '#f43f5e']
export function profileColor(name: string): string {
  let h = 0
  for (const ch of String(name || 'bot')) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]
}

// Crisp SVG blobatar avatar matching Grokbot Override's playful face style
export function blobatarSvg(seed: string, opts?: { size?: number; traits?: { shape?: number } }): string {
  const size = opts?.size || 40
  const col = profileColor(seed)
  let h = 0
  for (const ch of String(seed || 'bot')) h = (h * 33 + ch.charCodeAt(0)) >>> 0
  const shape = opts?.traits?.shape ?? (h % 4)
  const paths = [
    'M20 4 C30 4 36 10 36 20 C36 30 30 36 20 36 C10 36 4 30 4 20 C4 10 10 4 20 4 Z',
    'M20 3 C24 3 26 7 30 6 C34 5 37 10 35 14 C33 18 37 22 35 26 C33 30 34 35 30 34 C26 33 24 37 20 37 C16 37 14 33 10 34 C6 35 7 30 5 26 C3 22 7 18 5 14 C3 10 6 5 10 6 C14 7 16 3 20 3 Z',
    'M12 6 H28 C33 6 36 9 36 14 V26 C36 31 33 34 28 34 H12 C7 34 4 31 4 26 V14 C4 9 7 6 12 6 Z',
    'M20 4 C28 4 35 11 35 19 C35 29 29 35 20 35 C11 35 5 29 5 19 C5 11 12 4 20 4 Z'
  ]
  const d = paths[shape % paths.length]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40"><path d="${d}" fill="${col}"/><ellipse cx="16" cy="18.5" rx="2.1" ry="3.4" fill="#ffffff"/><ellipse cx="24" cy="18.5" rx="2.1" ry="3.4" fill="#ffffff"/></svg>`
}

export const MARKDOWN_CLASSES = 'aui-md prose w-full min-w-0 max-w-none overflow-hidden'

function PreviewLink({ href, children }: { href: string; children?: any }) {
  const safe = /^https?:\/\//i.test(String(href).trim())
  return safe
    ? React.createElement('a', { href: String(href).trim(), target: '_blank', rel: 'noopener noreferrer', className: 'ref wrap-anywhere' }, children)
    : React.createElement('span', null, children)
}

function inlineMd(text: string): any[] {
  return String(text || '').split(/(`[^`]+`|\*\*(?:[^*]|\*(?!\*))+\*\*|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/).map((part, i) => {
    if (/^`[^`]+`$/.test(part)) return React.createElement('code', { key: i }, part.slice(1, -1))
    if (/^\*\*[\s\S]+\*\*$/.test(part)) return React.createElement('strong', { key: i }, inlineMd(part.slice(2, -2)))
    const md = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (md) return React.createElement(PreviewLink, { key: i, href: md[2] }, md[1])
    if (/^https?:\/\/\S+$/.test(part)) return React.createElement(PreviewLink, { key: i, href: part }, part)
    return part
  })
}

export function MessageTextContent({ text, decorateText }: { text: string; media?: boolean; previewOnly?: boolean; decorateText?: (children: any) => any }) {
  const deco = (children: any) => (decorateText ? decorateText(children) : children)
  const blocks = String(text || '').split(/\n{2,}/)
  return React.createElement(
    'div',
    { className: MARKDOWN_CLASSES },
    blocks.map((block, i) => {
      const lines = block.split('\n')
      const heading = block.match(/^(#{1,4}) (.*)$/)
      if (heading) return React.createElement(`h${heading[1].length}`, { key: i }, inlineMd(heading[2]))
      if (lines.every(line => /^[-*] /.test(line))) {
        return React.createElement('ul', { key: i }, lines.map((line, j) => React.createElement('li', { key: j }, deco(inlineMd(line.slice(2))))))
      }
      return React.createElement('p', { key: i }, deco(inlineMd(block)))
    })
  )
}
