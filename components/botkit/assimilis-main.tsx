// Standalone Assimilis browser entrypoint that mounts the REAL unmodified
// Grokbot Override UI (from thomasbek3/hermes-bot-kit) behind Assimilis's one login.
import * as React from 'react'
import { createRoot } from 'react-dom/client'

import plugin from './src/index'
import { app, findBot, refreshRoster, selectBot, setEnabled } from './src/ui/app'
import { OverrideBoundary } from './src/ui/Boundary'
import { ChatWorkspace } from './src/ui/Chat'
import { RosterPane } from './src/ui/Roster'
import { RoomWorkspace } from './src/ui/Rooms'
import { CSS, STYLE_ID } from './src/ui/styles'
import { subscribePluginEvent, subscribeToasts } from './assimilis-sdk'

const STORAGE_PREFIX = 'hermes.plugin.grokbot-override.'

const HOST_CSS = `
:root {
  --background: #ffffff;
  --foreground: #111111;
  --card: #f7f7f8;
  --muted: #f2f2f4;
  --muted-foreground: #6b7280;
  --border: #e5e7eb;
  --accent: #00b894;
  --conversation-text-font-size: 14px;
  --dt-line-height: 1.48;
  --paragraph-gap: 0.55em;
}
html.dark {
  --background: #0a0a0a;
  --foreground: #f3f4f6;
  --card: #141414;
  --muted: #1b1b1d;
  --muted-foreground: #9ca3af;
  --border: #232326;
}
html, body, #botkit-root {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--background);
  color: var(--foreground);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.abk-shell {
  display: flex;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--background);
}
.abk-side {
  width: 292px;
  min-width: 240px;
  max-width: 340px;
  flex: none;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--border);
  overflow: hidden;
}
.abk-side.collapsed {
  display: none;
}
.abk-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}
.abk-toasts {
  position: fixed;
  bottom: 16px;
  right: 16px;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
}
.abk-toast {
  background: #18181b;
  color: #f4f4f5;
  border: 1px solid #3f3f46;
  padding: 9px 13px;
  border-radius: 10px;
  font-size: 12.5px;
  box-shadow: 0 8px 28px rgba(0,0,0,0.4);
  max-width: 360px;
}
.abk-toast.error {
  border-color: #ef4444;
  color: #fecaca;
}
@media (max-width: 760px) {
  .abk-side { width: 100%; max-width: none; position: absolute; inset: 0; z-index: 40; background: var(--background); }
}
`

function syncThemeClass() {
  try {
    const t = (localStorage.getItem('hermes-theme') || 'dark').toLowerCase()
    const isDark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.classList.toggle('dark', isDark)
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
  } catch {
    document.documentElement.classList.add('dark')
  }
}

function ensureStyles() {
  if (!document.getElementById('abk-host-css')) {
    const s = document.createElement('style')
    s.id = 'abk-host-css'
    s.textContent = HOST_CSS
    document.head.appendChild(s)
  }
  if (!document.getElementById(STYLE_ID)) {
    const s = document.createElement('style')
    s.id = STYLE_ID
    s.textContent = CSS
    document.head.appendChild(s)
  }
}

function createHostContext(onToggleSidebar: () => void) {
  const disposers: Array<() => void> = []
  return {
    register: (_item: any) => () => undefined,
    registerMany: (_items: any[]) => () => undefined,
    onEvent: (type: string, listener: (ev: any) => void) => subscribePluginEvent(type, listener),
    setTimeout: (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms)
      return () => window.clearTimeout(id)
    },
    setInterval: (fn: () => void, ms: number) => {
      const id = window.setInterval(fn, ms)
      return () => window.clearInterval(id)
    },
    onDispose: (fn: () => void) => { disposers.push(fn) },
    storage: {
      get: (key: string) => {
        try {
          const raw = localStorage.getItem(STORAGE_PREFIX + key)
          return raw === null ? undefined : JSON.parse(raw)
        } catch { return undefined }
      },
      set: (key: string, value: any) => {
        try { localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value)) } catch {}
      },
      delete: (key: string) => {
        try { localStorage.removeItem(STORAGE_PREFIX + key) } catch {}
      }
    },
    files: {
      read: async () => ({ text: '' }),
      write: async () => ({ ok: true })
    },
    listActions: () => [{ id: 'view.toggleSidebar' }, { id: 'nav.settings' }],
    runAction: (id: string) => {
      if (id === 'view.toggleSidebar') {
        onToggleSidebar()
        return { ok: true }
      }
      if (id === 'nav.settings') {
        window.open('/hermes-ui/plugins', '_blank', 'noopener')
        return { ok: true }
      }
      return { ok: false }
    },
    disposeAll: () => {
      disposers.splice(0).forEach(fn => { try { fn() } catch {} })
    }
  }
}

function BotKitApp() {
  const [sidebarOpen, setSidebarOpen] = React.useState(true)
  const [toasts, setToasts] = React.useState<Array<{ id: number; kind: 'info' | 'error'; text: string }>>([])
  const [activeRoom, setActiveRoom] = React.useState<any>(null)
  const [booted, setBooted] = React.useState(false)

  React.useEffect(() => {
    syncThemeClass()
    ensureStyles()

    const ctx = createHostContext(() => setSidebarOpen(v => !v))
    plugin.register(ctx)
    setEnabled(true)
    setBooted(true)

    // Auto-select the first bot once the initial roster arrives so the chat + profile panel opens immediately
    const offRoster = app.roster.subscribe(() => {
      const r: any = app.roster.get()
      if (!app.selectedKey.get() && Array.isArray(r?.rows) && r.rows.length > 0) {
        const first = r.rows[0]
        if (first) selectBot(first)
      }
    })
    void refreshRoster()

    const offToast = subscribeToasts(t => {
      const id = Date.now() + Math.random()
      setToasts(prev => [...prev.slice(-3), { id, ...t }])
      window.setTimeout(() => setToasts(prev => prev.filter(x => x.id !== id)), 4500)
    })

    const onRoom = (ev: any) => {
      if (ev?.room) setActiveRoom(ev.room)
      else setActiveRoom(null)
    }
    const offRoom = subscribePluginEvent('assimilis.room.open', onRoom)

    return () => {
      offRoster()
      offToast()
      offRoom()
      ctx.disposeAll()
    }
  }, [])

  if (!booted) return null

  return (
    <div className="abk-shell" data-gbo-root="1">
      <aside className={`abk-side${sidebarOpen ? '' : ' collapsed'}`}>
        <OverrideBoundary area="roster">
          <RosterPane />
        </OverrideBoundary>
      </aside>
      <main className="abk-main">
        {activeRoom ? (
          <OverrideBoundary area="room">
            <RoomWorkspace slot={activeRoom} />
          </OverrideBoundary>
        ) : (
          <OverrideBoundary area="chat">
            <ChatWorkspace />
          </OverrideBoundary>
        )}
      </main>
      {toasts.length > 0 && (
        <div className="abk-toasts" role="status" aria-live="polite">
          {toasts.map(t => (
            <div key={t.id} className={`abk-toast ${t.kind}`}>{t.text}</div>
          ))}
        </div>
      )}
    </div>
  )
}

const el = document.getElementById('botkit-root')
if (el) {
  createRoot(el).render(<BotKitApp />)
}
