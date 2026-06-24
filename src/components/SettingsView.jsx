import { useContext, useState } from 'react'
import { AppContext } from '../App.jsx'

export default function SettingsView() {
  const { settings, refresh } = useContext(AppContext)
  const [form, setForm] = useState(() => JSON.parse(JSON.stringify(settings)))
  const [saved, setSaved] = useState(false)
  const [newItems, setNewItems] = useState({ stages: '', categories: '', owners: '', activityTypes: '' })

  async function save() {
    await fetch('/api/settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    })
    refresh()
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  function addItem(key) {
    const val = newItems[key].trim()
    if (!val || form[key].includes(val)) return
    setForm(f => ({ ...f, [key]: [...f[key], val] }))
    setNewItems(n => ({ ...n, [key]: '' }))
  }

  function removeItem(key, val) {
    setForm(f => ({ ...f, [key]: f[key].filter(v => v !== val) }))
  }

  function setCadence(k, v) {
    setForm(f => ({ ...f, cadence: { ...f.cadence, [k]: parseInt(v) || 0 } }))
  }

  return (
    <div style={{ padding: '28px 32px', maxWidth: 700 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--deep)' }}>Settings</h2>
        <button onClick={save} style={btnPrimary}>{saved ? '✓ Saved' : 'Save Changes'}</button>
      </div>

      <Section title="Follow-Up Cadence">
        <div style={{ display: 'flex', gap: 20, marginBottom: 8 }}>
          <div>
            <label style={lbl}>Email follow-up (days after outreach)</label>
            <input type="number" style={{ ...inp, width: 80 }} value={form.cadence?.emailFollowUpDays || 3} onChange={e => setCadence('emailFollowUpDays', e.target.value)} min={1} max={30} />
          </div>
          <div>
            <label style={lbl}>WhatsApp follow-up (days after email)</label>
            <input type="number" style={{ ...inp, width: 80 }} value={form.cadence?.whatsappFollowUpDays || 3} onChange={e => setCadence('whatsappFollowUpDays', e.target.value)} min={1} max={30} />
          </div>
        </div>
        <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>These control when leads appear in the Today queue.</p>
      </Section>

      <Section title="Pipeline Stages">
        <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>Order matters — drag is not yet supported, re-add to reorder.</p>
        <TagList items={form.stages} onRemove={v => removeItem('stages', v)} />
        <AddItem value={newItems.stages} onChange={v => setNewItems(n=>({...n, stages:v}))} onAdd={() => addItem('stages')} placeholder="New stage name..." />
      </Section>

      <Section title="Lead Categories">
        <TagList items={form.categories} onRemove={v => removeItem('categories', v)} />
        <AddItem value={newItems.categories} onChange={v => setNewItems(n=>({...n, categories:v}))} onAdd={() => addItem('categories')} placeholder="e.g. VPP, C&I..." />
      </Section>

      <Section title="Owners / Team Members">
        <TagList items={form.owners} onRemove={v => removeItem('owners', v)} />
        <AddItem value={newItems.owners} onChange={v => setNewItems(n=>({...n, owners:v}))} onAdd={() => addItem('owners')} placeholder="Name..." />
      </Section>

      <Section title="Activity Types">
        <TagList items={form.activityTypes} onRemove={v => removeItem('activityTypes', v)} />
        <AddItem value={newItems.activityTypes} onChange={v => setNewItems(n=>({...n, activityTypes:v}))} onAdd={() => addItem('activityTypes')} placeholder="e.g. Demo, RFQ..." />
      </Section>

      <div style={{ marginTop: 24 }}>
        <button onClick={save} style={btnPrimary}>{saved ? '✓ Saved' : 'Save Changes'}</button>
      </div>
    </div>
  )
}

function Section({ title, children }) {
  return (
    <div style={{ marginBottom: 28, padding: 20, background: 'var(--white)', borderRadius: 10, border: '1px solid var(--border)' }}>
      <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--deep)', marginBottom: 14 }}>{title}</h3>
      {children}
    </div>
  )
}

function TagList({ items, onRemove }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
      {items.map(item => (
        <div key={item} style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 10px', fontSize: 13 }}>
          <span>{item}</span>
          <button onClick={() => onRemove(item)} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, lineHeight: 1 }}>×</button>
        </div>
      ))}
    </div>
  )
}

function AddItem({ value, onChange, onAdd, placeholder }) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <input style={{ ...inp, flex: 1 }} value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} onKeyDown={e => e.key === 'Enter' && onAdd()} />
      <button onClick={onAdd} style={btnSec}>Add</button>
    </div>
  )
}

const inp = { padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, color: 'var(--deep)', background: 'var(--white)' }
const lbl = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginBottom: 5 }
const btnPrimary = { padding: '8px 20px', background: 'var(--teal)', color: 'var(--white)', border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
const btnSec = { padding: '7px 14px', background: 'var(--white)', color: 'var(--mid)', border: '1px solid var(--border)', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
