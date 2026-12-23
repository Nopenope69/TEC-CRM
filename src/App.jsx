import { useState, useEffect, useRef, createContext } from 'react'
import {
  CalendarCheck,
  Filter,
  Users,
  BarChart2,
  Settings,
  Search,
  Building2,
  X,
  LogOut
} from 'lucide-react'
import TodayView from './components/TodayView.jsx'
import PipelineView from './components/PipelineView.jsx'
import LeadsTable from './components/LeadsTable.jsx'
import LeadDetail from './components/LeadDetail.jsx'
import SettingsView from './components/SettingsView.jsx'
import AnalyticsView from './components/AnalyticsView.jsx'
import GlobalSearch from './components/GlobalSearch.jsx'
import IntakeForm from './components/IntakeForm.jsx'
import LoginGate from './components/LoginGate.jsx'
import { apiFetch } from './lib/api.js'
import { readBootCache, writeBootCache, clearBootCache } from './lib/cache.js'

export const AppContext = createContext(null)

const NAV = [
  { id: 'today', label: 'Today', Icon: CalendarCheck },
  { id: 'pipeline', label: 'Pipeline', Icon: Filter },
  { id: 'leads', label: 'All leads', Icon: Users },
  { id: 'analytics', label: 'Analytics', Icon: BarChart2 },
  { id: 'settings', label: 'Settings', Icon: Settings },
]

function parseRoute(pathname) {
  if (pathname === '/pipeline') return { view: 'pipeline', leadId: null }
  if (pathname === '/leads') return { view: 'leads', leadId: null }
  if (pathname.startsWith('/leads/')) {
    const leadId = decodeURIComponent(pathname.slice('/leads/'.length)).split('/')[0]
    if (leadId) return { view: 'detail', leadId }
  }
  if (pathname === '/analytics') return { view: 'analytics', leadId: null }
  if (pathname === '/settings') return { view: 'settings', leadId: null }
  return { view: 'today', leadId: null }
}

function routePath(view, leadId = null) {
  if (view === 'detail' && leadId) return `/leads/${encodeURIComponent(leadId)}`
  if (view === 'today') return '/'
  return `/${view}`
}

function getInitials(name) {
  return String(name || 'U')
    .trim()
    .split(/\s+/)
    .map(p => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

export default function App() {
  if (window.location.pathname === '/intake') return <IntakeForm />
  return <CrmApp />
}

function CrmApp() {
  const initial = parseRoute(window.location.pathname)
  const bootCache = useRef(readBootCache()).current
  const [view, setViewState] = useState(initial.view)
  const [selectedLeadId, setSelectedLeadId] = useState(initial.leadId)
  const [owner, setOwner] = useState(bootCache?.owner || 'Vishvender')
  const [auth, setAuth] = useState(() => bootCache
    ? { checked: true, authenticated: true, user: bootCache.user || null, owner: bootCache.owner || 'Vishvender', owners: bootCache.settings?.owners || ['Vishvender', 'Rahul'], hasUsers: true, usingDefaultPasscode: false }
    : { checked: false, authenticated: false, user: null, owners: ['Vishvender', 'Rahul'], hasUsers: false, usingDefaultPasscode: false }
  )
  const [leads, setLeads] = useState(() => bootCache?.leads || [])
  const [settings, setSettings] = useState(() => bootCache?.settings || null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [showSearch, setShowSearch] = useState(false)
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)

  const refresh = () => setRefreshTick(t => t + 1)

  function upsertLead(updated) {
    if (!updated?.id) return
    setLeads(prev => prev.some(l => l.id === updated.id) ? prev.map(l => l.id === updated.id ? updated : l) : [updated, ...prev])
  }

  function removeLead(id) {
    if (!id) return
    setLeads(prev => prev.filter(l => l.id !== id))
  }

  function navigate(nextView, leadId = null) {
    setViewState(nextView)
    setSelectedLeadId(leadId)
    const target = routePath(nextView, leadId)
    if (window.location.pathname !== target) {
      window.history.pushState({ view: nextView, leadId }, '', target)
    }
  }

  useEffect(() => {
    const onPop = () => {
      const r = parseRoute(window.location.pathname)
      setViewState(r.view)
      setSelectedLeadId(r.leadId)
    }
    const onUnauth = () => {
      clearBootCache()
      setAuth(a => ({ ...a, authenticated: false }))
      setSettings(null)
      setLeads([])
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('tec:unauthorized', onUnauth)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('tec:unauthorized', onUnauth)
    }
  }, [])

  useEffect(() => {
    fetch('/api/auth/status')
      .then(r => r.json())
      .then(data => {
        setAuth({ checked: true, ...data })
        if (data.authenticated) {
          if (data.owner) setOwner(data.owner)
          if (data.settings) setSettings(data.settings)
        } else {
          clearBootCache()
          setSettings(null)
          setLeads([])
        }
      })
      .catch(() => {
        if (!bootCache) setAuth(a => ({ ...a, checked: true, authenticated: false }))
      })
  }, [])

  async function logout() {
    clearBootCache()
    await fetch('/api/auth/logout', { method: 'POST' })
    setAuth(a => ({ ...a, authenticated: false }))
    setSettings(null)
    setLeads([])
  }

  function showToast(message, undoFn = null) {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast({ message, undoFn })
    toastTimer.current = setTimeout(() => setToast(null), 5000)
  }

  async function handleUndo() {
    if (!toast?.undoFn) return
    const fn = toast.undoFn
    setToast(null)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    try {
      const res = await fn()
      if (res && res.refresh) refresh()
    } catch (err) {
      showToast(err.message || 'Undo failed')
      refresh()
    }
  }

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setShowSearch(s => !s)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!auth.authenticated || (refreshTick === 0 && settings)) return
    apiFetch('/api/settings').then(setSettings).catch(err => showToast(err.message))
  }, [refreshTick, auth.authenticated])

  useEffect(() => {
    if (!auth.authenticated) return
    apiFetch('/api/leads').then(setLeads).catch(err => showToast(err.message))
  }, [refreshTick, auth.authenticated])

  useEffect(() => {
    if (!auth.authenticated || !settings) return
    writeBootCache({ owner, user: auth.user, settings, leads })
  }, [auth.authenticated, auth.user, owner, settings, leads])

  function openLead(id) {
    navigate('detail', id)
  }

  function goBack() {
    navigate('leads', null)
  }

  const ctx = { leads, upsertLead, removeLead, settings, setSettings, owner, setOwner, currentUser: auth.user, refresh, openLead, showToast, setView: (v) => navigate(v, null) }

  if (!auth.checked) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--muted)', fontSize: 13, background: 'var(--canvas)' }}>
        Checking session...
      </div>
    )
  }

  if (!auth.authenticated) {
    return (
      <LoginGate
        owners={auth.owners}
        hasUsers={auth.hasUsers}
        usingDefaultPasscode={auth.usingDefaultPasscode}
        onSuccess={data => {
          const loggedOwner = data.owner || data.user?.name || 'Vishvender'
          setOwner(loggedOwner)
          if (data.settings) setSettings(data.settings)
          setAuth(a => ({ ...a, authenticated: true, owner: loggedOwner, user: data.user || null, hasUsers: true }))
        }}
      />
    )
  }

  if (!settings) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--muted)', fontSize: 13, background: 'var(--canvas)' }}>
        Loading TEC Commercial CRM...
      </div>
    )
  }

  const owners = settings.owners || ['Vishvender']

  return (
    <AppContext.Provider value={ctx}>
      <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: 'var(--canvas)' }}>
        {/* Left Navigation Rail */}
        <aside
          className="tec-sidebar"
          style={{
            width: 220,
            background: 'var(--deep-teal)',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
            borderRight: '1px solid rgba(255,255,255,0.06)'
          }}
        >
          {/* Wordmark + Search */}
          <div className="tec-sidebar-logo" style={{ padding: '20px 16px 14px' }}>
            <div style={{ color: '#FFFFFF', fontWeight: 700, fontSize: 15, lineHeight: 1.15, letterSpacing: '0.01em' }}>
              THE<br />ENERGY<br />COMPANY
            </div>
            <div style={{ fontSize: 10, fontWeight: 500, color: 'rgba(255,255,255,0.52)', letterSpacing: '0.18em', textTransform: 'uppercase', marginTop: 8, marginBottom: 14 }}>
              COMMERCIAL
            </div>
            <button
              onClick={() => setShowSearch(true)}
              style={{
                width: '100%',
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 6,
                padding: '6px 10px',
                color: 'rgba(255,255,255,0.68)',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                transition: 'background 0.15s'
              }}
            >
              <Search size={14} strokeWidth={1.8} />
              <span style={{ flex: 1, textAlign: 'left' }}>Search</span>
              <kbd className="mono" style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', background: 'rgba(255,255,255,0.08)', padding: '1px 5px', borderRadius: 4 }}>⌘K</kbd>
            </button>
          </div>

          {/* Primary Navigation */}
          <nav className="tec-sidebar-nav" style={{ flex: 1, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
            {NAV.map(({ id, label, Icon }) => {
              const active = view === id || (id === 'leads' && view === 'detail')
              return (
                <button
                  key={id}
                  type="button"
                  data-active={active}
                  onClick={() => navigate(id, null)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '9px 12px',
                    borderRadius: 6,
                    border: 'none',
                    fontSize: 13.5,
                    textAlign: 'left',
                    color: active ? '#FFFFFF' : 'rgba(255,255,255,0.68)',
                    background: active ? 'var(--tec-teal)' : 'transparent',
                    fontWeight: active ? 600 : 400,
                    transition: 'background 0.15s, color 0.15s'
                  }}
                >
                  <Icon size={17} strokeWidth={active ? 2 : 1.75} />
                  <span>{label}</span>
                </button>
              )
            })}
          </nav>

          {/* Workspace + Owner Context */}
          <div className="tec-owner-bar" style={{ padding: '12px 12px 16px', borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '8px 10px', borderRadius: 6,
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)'
            }}>
              <Building2 size={16} color="rgba(255,255,255,0.65)" />
              <div style={{ lineHeight: 1.2 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#FFFFFF' }}>Commercial</div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>Workspace</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 4px' }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%',
                background: 'rgba(255,255,255,0.14)', color: '#FFFFFF',
                fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
              }}>
                {getInitials(owner)}
              </div>
              <select
                aria-label="View as owner"
                value={owner}
                onChange={e => setOwner(e.target.value)}
                style={{
                  flex: 1,
                  background: 'transparent',
                  color: '#FFFFFF',
                  border: 'none',
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: '2px 0'
                }}
              >
                {owners.map(o => (
                  <option key={o} value={o} style={{ color: 'var(--ink)', background: '#FFFFFF' }}>{o}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                aria-label="Sign out"
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.55)', display: 'flex', padding: 4 }}
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="tec-main" style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--canvas)' }}>
          {/* Compact Mobile Header (keeps Search + Owner switcher accessible on small screens) */}
          <div className="tec-mobile-header">
            <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: '0.04em' }}>TEC COMMERCIAL</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={() => setShowSearch(true)}
                aria-label="Search"
                style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 6, padding: '5px 8px', color: '#FFFFFF', display: 'flex', alignItems: 'center' }}
              >
                <Search size={15} />
              </button>
              <select
                aria-label="View as owner"
                value={owner}
                onChange={e => setOwner(e.target.value)}
                style={{ background: 'rgba(255,255,255,0.12)', color: '#FFFFFF', border: 'none', borderRadius: 6, padding: '4px 8px', fontSize: 12, fontWeight: 600 }}
              >
                {owners.map(o => <option key={o} value={o} style={{ color: 'var(--ink)' }}>{o}</option>)}
              </select>
            </div>
          </div>

          {view === 'today' && <TodayView />}
          {view === 'pipeline' && <PipelineView />}
          {view === 'leads' && <LeadsTable />}
          {view === 'detail' && <LeadDetail leadId={selectedLeadId} onBack={goBack} />}
          {view === 'analytics' && <AnalyticsView />}
          {view === 'settings' && <SettingsView />}
          {showSearch && <GlobalSearch onClose={() => setShowSearch(false)} />}

          {toast && (
            <div
              role="status"
              style={{
                position: 'fixed', bottom: 20, right: 20, zIndex: 400,
                background: 'var(--deep-teal)', color: '#FFFFFF', padding: '10px 14px',
                borderRadius: 8, boxShadow: '0 8px 24px rgba(16,44,48,0.22)',
                display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, fontWeight: 500,
                border: '1px solid rgba(255,255,255,0.12)'
              }}
            >
              <span>{toast.message}</span>
              {toast.undoFn && (
                <button
                  onClick={handleUndo}
                  style={{
                    background: 'rgba(52,127,136,0.35)', border: '1px solid var(--tec-teal-light)',
                    color: '#E8F2F1', borderRadius: 5, padding: '3px 9px', fontSize: 12, fontWeight: 600
                  }}
                >
                  Undo
                </button>
              )}
              <button
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.6)', display: 'flex', padding: 2 }}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </main>
      </div>
    </AppContext.Provider>
  )
}
