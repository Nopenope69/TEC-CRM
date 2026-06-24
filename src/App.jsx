import { useState, useEffect, createContext, useContext } from 'react'
import TodayView from './components/TodayView.jsx'
import PipelineView from './components/PipelineView.jsx'
import LeadsTable from './components/LeadsTable.jsx'
import LeadDetail from './components/LeadDetail.jsx'
import SettingsView from './components/SettingsView.jsx'
import AnalyticsView from './components/AnalyticsView.jsx'
import GlobalSearch from './components/GlobalSearch.jsx'
import IntakeForm from './components/IntakeForm.jsx'

export const AppContext = createContext(null)

const NAV = [
  { id: 'today', label: 'Today', icon: '⚡' },
  { id: 'pipeline', label: 'Pipeline', icon: '📊' },
  { id: 'leads', label: 'All Leads', icon: '📋' },
  { id: 'analytics', label: 'Analytics', icon: '📈' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
]

const styles = {
  app: { display: 'flex', height: '100vh', overflow: 'hidden' },
  sidebar: {
    width: 220, background: 'var(--deep)', display: 'flex',
    flexDirection: 'column', flexShrink: 0
  },
  logo: {
    padding: '18px 18px 14px', borderBottom: '1px solid rgba(255,255,255,0.08)'
  },
  logoText: { color: 'var(--white)', fontWeight: 700, fontSize: 15, letterSpacing: '-0.01em' },
  logoSub: { color: 'rgba(255,255,255,0.4)', fontSize: 11, marginTop: 2 },
  nav: { flex: 1, padding: '12px 0' },
  navItem: (active) => ({
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '10px 20px', cursor: 'pointer', fontSize: 13.5,
    color: active ? 'var(--white)' : 'rgba(255,255,255,0.5)',
    background: active ? 'rgba(13,148,136,0.25)' : 'transparent',
    borderLeft: active ? '3px solid var(--teal-mid)' : '3px solid transparent',
    transition: 'all 0.15s', fontWeight: active ? 600 : 400,
    userSelect: 'none'
  }),
  ownerBar: {
    padding: '16px 20px', borderTop: '1px solid rgba(255,255,255,0.08)'
  },
  ownerLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 11, marginBottom: 8 },
  ownerBtns: { display: 'flex', gap: 6 },
  ownerBtn: (active) => ({
    flex: 1, padding: '6px 0', borderRadius: 6, border: 'none', fontSize: 12,
    fontWeight: 600, cursor: 'pointer',
    background: active ? 'var(--teal)' : 'rgba(255,255,255,0.08)',
    color: active ? 'var(--white)' : 'rgba(255,255,255,0.5)',
    transition: 'all 0.15s'
  }),
  main: { flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }
}

export default function App() {
  const isIntake = window.location.pathname === '/intake'
  if (isIntake) return <IntakeForm />

  const [view, setView] = useState('today')
  const [selectedLeadId, setSelectedLeadId] = useState(null)
  const [owner, setOwner] = useState('Vishvender')
  const [leads, setLeads] = useState([])
  const [settings, setSettings] = useState(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [showSearch, setShowSearch] = useState(false)

  const refresh = () => setRefreshTick(t => t + 1)

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setShowSearch(s => !s)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    fetch('/api/settings').then(r => r.json()).then(setSettings)
  }, [refreshTick])

  useEffect(() => {
    fetch('/api/leads').then(r => r.json()).then(setLeads)
  }, [refreshTick])

  function openLead(id) {
    setSelectedLeadId(id)
    setView('detail')
  }

  function goBack() {
    setSelectedLeadId(null)
    setView('leads')
  }

  const ctx = { leads, settings, owner, setOwner, refresh, openLead }

  if (!settings) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--muted)', fontSize: 14 }}>
      Loading TEC CRM...
    </div>
  )

  return (
    <AppContext.Provider value={ctx}>
      <div style={styles.app}>
        <aside style={styles.sidebar} className="tec-sidebar">
          <div style={styles.logo} className="tec-sidebar-logo">
            <img
              src="/tec-logo.svg"
              alt="The Energy Company"
              style={{ width: '100%', maxWidth: 160, display: 'block', marginBottom: 10 }}
            />
            <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.35)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>BD Pipeline</div>
            <button onClick={() => setShowSearch(true)} style={{ width: '100%', background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 7, padding: '6px 10px', color: 'rgba(255,255,255,0.45)', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
              🔍 <span style={{ flex: 1, textAlign: 'left' }}>Search</span>
              <kbd style={{ fontSize: 10, opacity: 0.5, background: 'rgba(255,255,255,0.08)', padding: '1px 5px', borderRadius: 3, border: '1px solid rgba(255,255,255,0.15)' }}>⌘K</kbd>
            </button>
          </div>
          <nav style={styles.nav} className="tec-sidebar-nav">
            {NAV.map(n => (
              <div
                key={n.id}
                data-active={view === n.id || (n.id === 'leads' && view === 'detail')}
                style={styles.navItem(view === n.id || (n.id === 'leads' && view === 'detail'))}
                onClick={() => { setView(n.id); setSelectedLeadId(null) }}
              >
                <span>{n.icon}</span>
                <span>{n.label}</span>
              </div>
            ))}
          </nav>
          <div style={styles.ownerBar} className="tec-owner-bar">
            <div style={styles.ownerLabel}>VIEW AS</div>
            <div style={styles.ownerBtns}>
              {settings.owners.map(o => (
                <button key={o} style={styles.ownerBtn(owner === o)} onClick={() => setOwner(o)}>
                  {o}
                </button>
              ))}
            </div>
          </div>
        </aside>

        <main style={styles.main} className="tec-main">
          {view === 'today' && <TodayView />}
          {view === 'pipeline' && <PipelineView />}
          {view === 'leads' && <LeadsTable />}
          {view === 'detail' && <LeadDetail leadId={selectedLeadId} onBack={goBack} />}
          {view === 'analytics' && <AnalyticsView />}
          {view === 'settings' && <SettingsView />}
          {showSearch && <GlobalSearch onClose={() => setShowSearch(false)} />}
        </main>
      </div>
    </AppContext.Provider>
  )
}
