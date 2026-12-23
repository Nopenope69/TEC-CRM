import { useContext, useState, useEffect } from 'react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'
import ImportPanel from './ImportPanel.jsx'
import DuplicatesPanel from './DuplicatesPanel.jsx'
import TeamAccessPanel from './TeamAccessPanel.jsx'

const BLANK_TEMPLATE = { name: '', type: 'Email', subject: '', body: '' }

export default function SettingsView() {
  const { settings, setSettings, refresh, showToast } = useContext(AppContext)
  const [form, setForm] = useState(() => JSON.parse(JSON.stringify(settings)))
  const [saved, setSaved] = useState(false)
  const [newItems, setNewItems] = useState({ stages: '', categories: '', owners: '', activityTypes: '' })
  const [catalogCat, setCatalogCat] = useState(() => settings?.categories?.[0] || 'ESS')
  const [newProd, setNewProd] = useState('')
  const [newSubSeg, setNewSubSeg] = useState('')
  const [cleaningSubSegs, setCleaningSubSegs] = useState(false)
  const [cleanResult, setCleanResult] = useState(null)

  useEffect(() => {
    setForm(f => ({
      ...f,
      owners: [...(settings?.owners || [])],
      productsByCategory: settings?.productsByCategory || f.productsByCategory || {},
      subSegmentsByCategory: settings?.subSegmentsByCategory || f.subSegmentsByCategory || {},
    }))
  }, [settings?.owners, settings?.productsByCategory, settings?.subSegmentsByCategory])

  function addCatalogItem(mapKey, rawVal, clearFn) {
    const val = rawVal.trim()
    if (!val || !catalogCat) return
    setForm(f => {
      const map = { ...(f[mapKey] || {}) }
      const list = Array.isArray(map[catalogCat]) ? [...map[catalogCat]] : []
      if (list.some(x => x.toLowerCase() === val.toLowerCase())) return f
      map[catalogCat] = [...list, val]
      return { ...f, [mapKey]: map }
    })
    clearFn('')
  }

  function removeCatalogItem(mapKey, val) {
    setForm(f => {
      const map = { ...(f[mapKey] || {}) }
      map[catalogCat] = (map[catalogCat] || []).filter(v => v !== val)
      return { ...f, [mapKey]: map }
    })
  }

  // Template state
  const [editingTemplate, setEditingTemplate] = useState(null) // null | 'new' | id
  const [tForm, setTForm] = useState(BLANK_TEMPLATE)

  async function save() {
    try {
      const updated = await apiFetch('/api/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      })
      if (setSettings) setSettings(updated)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (err) {
      if (showToast) showToast(err.message)
    }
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

  // Template CRUD (local form state only, saved on "Save Changes")
  function startNewTemplate() {
    setTForm(BLANK_TEMPLATE)
    setEditingTemplate('new')
  }

  function startEditTemplate(t) {
    setTForm({ name: t.name, type: t.type, subject: t.subject || '', body: t.body || '' })
    setEditingTemplate(t.id)
  }

  function saveTemplate() {
    if (!tForm.name.trim() || !tForm.body.trim()) return
    const templates = form.templates || []
    if (editingTemplate === 'new') {
      const newT = { id: 't-' + Date.now().toString(36), ...tForm }
      setForm(f => ({ ...f, templates: [...templates, newT] }))
    } else {
      setForm(f => ({ ...f, templates: templates.map(t => t.id === editingTemplate ? { ...t, ...tForm } : t) }))
    }
    setEditingTemplate(null)
    setTForm(BLANK_TEMPLATE)
  }

  function deleteTemplate(id) {
    if (!window.confirm('Delete this template?')) return
    setForm(f => ({ ...f, templates: (f.templates || []).filter(t => t.id !== id) }))
  }

  const isDirty = JSON.stringify(form) !== JSON.stringify(settings)

  return (
    <div style={{ padding: '24px 32px', maxWidth: 780, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            COMMERCIAL / CONFIGURATION
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)', letterSpacing: '-0.02em' }}>Settings</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {isDirty && !saved && (
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--warning)' }}>Unsaved changes</span>
          )}
          <button type="button" onClick={save} className="tec-btn-primary">
            {saved ? 'Saved' : 'Save Changes'}
          </button>
        </div>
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

      {/* Message Templates */}
      <Section title="Message Templates">
        <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 14 }}>
          Templates support variables: <code style={{ background: 'var(--surface)', padding: '1px 5px', borderRadius: 4, fontSize: 11 }}>{'{{contact_name}}'}</code> <code style={{ background: 'var(--surface)', padding: '1px 5px', borderRadius: 4, fontSize: 11 }}>{'{{company}}'}</code> <code style={{ background: 'var(--surface)', padding: '1px 5px', borderRadius: 4, fontSize: 11 }}>{'{{owner}}'}</code>
        </p>

        {(form.templates || []).map(t => (
          <div key={t.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '12px 14px', marginBottom: 8, background: 'var(--surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{
                fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 10,
                background: t.type === 'Email' ? '#DBEAFE' : '#DCFCE7',
                color: t.type === 'Email' ? '#1D4ED8' : '#15803D'
              }}>{t.type === 'Email' ? '📧 EMAIL' : '💬 WHATSAPP'}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--deep)', flex: 1 }}>{t.name}</span>
              <button onClick={() => startEditTemplate(t)} style={{ ...btnSec, fontSize: 12, padding: '3px 10px' }}>Edit</button>
              <button onClick={() => deleteTemplate(t.id)} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 15, padding: '0 4px' }}>×</button>
            </div>
            {t.subject && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 5, paddingLeft: 2 }}>Subject: {t.subject}</div>}
            <div style={{ fontSize: 12, color: 'var(--mid)', marginTop: 6, paddingLeft: 2, whiteSpace: 'pre-wrap', maxHeight: 60, overflow: 'hidden' }}>{t.body}</div>
          </div>
        ))}

        {editingTemplate ? (
          <div style={{ border: '1px solid var(--teal)', borderRadius: 10, padding: 16, marginTop: 12, background: '#F0FDF4' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--teal-dark)', marginBottom: 12 }}>
              {editingTemplate === 'new' ? 'New Template' : 'Edit Template'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div>
                <label style={lbl}>Name</label>
                <input style={inp} value={tForm.name} onChange={e => setTForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Initial Outreach" />
              </div>
              <div>
                <label style={lbl}>Type</label>
                <select style={inp} value={tForm.type} onChange={e => setTForm(f => ({ ...f, type: e.target.value }))}>
                  <option>Email</option>
                  <option>WhatsApp</option>
                </select>
              </div>
            </div>
            {tForm.type === 'Email' && (
              <div style={{ marginBottom: 10 }}>
                <label style={lbl}>Subject Line</label>
                <input style={inp} value={tForm.subject} onChange={e => setTForm(f => ({ ...f, subject: e.target.value }))} placeholder="Email subject..." />
              </div>
            )}
            <div style={{ marginBottom: 12 }}>
              <label style={lbl}>Body</label>
              <textarea style={{ ...inp, width: '100%', height: 140, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.6 }}
                value={tForm.body} onChange={e => setTForm(f => ({ ...f, body: e.target.value }))}
                placeholder="Write your template. Use {{contact_name}}, {{company}}, {{owner}} as placeholders." />
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button onClick={() => setEditingTemplate(null)} style={btnSec}>Cancel</button>
              <button onClick={saveTemplate} style={btnPrimary}>Save Template</button>
            </div>
          </div>
        ) : (
          <button onClick={startNewTemplate} style={{ ...btnSec, marginTop: 8 }}>+ Add Template</button>
        )}

        <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 12 }}>
          Templates are available in the activity log when you select Email or WhatsApp as the type.
        </p>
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

      <Section title="Products / Models &amp; Sub-Segments by Business Line">
        <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>
          Manage dropdown options for each Business Line. Team members can also add custom options directly from any lead form.
        </p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
          {(form.categories || []).map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatalogCat(cat)}
              style={{
                padding: '5px 12px',
                borderRadius: 6,
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                border: catalogCat === cat ? '1px solid var(--tec-teal)' : '1px solid var(--border)',
                background: catalogCat === cat ? 'var(--teal-tint)' : 'var(--white)',
                color: catalogCat === cat ? 'var(--tec-teal)' : 'var(--mid)',
              }}
            >
              {cat}
            </button>
          ))}
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={lbl}>Products / Models ({catalogCat})</label>
          {(form.productsByCategory?.[catalogCat] || []).length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>No products defined under {catalogCat} yet.</div>
          ) : (
            <TagList items={form.productsByCategory?.[catalogCat] || []} onRemove={v => removeCatalogItem('productsByCategory', v)} />
          )}
          <AddItem value={newProd} onChange={setNewProd} onAdd={() => addCatalogItem('productsByCategory', newProd, setNewProd)} placeholder={`Add ${catalogCat} product / model...`} />
        </div>
        <div>
          <label style={lbl}>Customer Sub-Segments ({catalogCat})</label>
          {(form.subSegmentsByCategory?.[catalogCat] || []).length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>No sub-segments defined under {catalogCat} yet.</div>
          ) : (
            <TagList items={form.subSegmentsByCategory?.[catalogCat] || []} onRemove={v => removeCatalogItem('subSegmentsByCategory', v)} />
          )}
          <AddItem value={newSubSeg} onChange={setNewSubSeg} onAdd={() => addCatalogItem('subSegmentsByCategory', newSubSeg, setNewSubSeg)} placeholder={`Add ${catalogCat} sub-segment...`} />
        </div>
      </Section>

      <Section title="Owners / Team Members">
        <TagList items={form.owners} onRemove={v => removeItem('owners', v)} />
        <AddItem value={newItems.owners} onChange={v => setNewItems(n=>({...n, owners:v}))} onAdd={() => addItem('owners')} placeholder="Name..." />
      </Section>

      <Section title="Activity Types">
        <TagList items={form.activityTypes} onRemove={v => removeItem('activityTypes', v)} />
        <AddItem value={newItems.activityTypes} onChange={v => setNewItems(n=>({...n, activityTypes:v}))} onAdd={() => addItem('activityTypes')} placeholder="e.g. Demo, RFQ..." />
      </Section>

      <div style={{ marginTop: 24, marginBottom: 28 }}>
        <button onClick={save} style={btnPrimary}>{saved ? '✓ Saved' : 'Save Changes'}</button>
      </div>

      {/* These act immediately and are independent of "Save Changes" above */}
      <Section title="Team &amp; Access (Email Logins)">
        <TeamAccessPanel />
      </Section>

      <Section title="Import Leads from a Spreadsheet">
        <ImportPanel />
      </Section>

      <Section title="Clean Sub-Segment Labels">
        <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>
          Strips TEC product names (e.g. FlexiPOD, Battery Pack, BMS) out of the Sub-Segment field across all leads in the live database and standardizes them into clean customer sub-segments.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            disabled={cleaningSubSegs}
            style={{ ...btnSec, opacity: cleaningSubSegs ? 0.6 : 1 }}
            onClick={async () => {
              setCleaningSubSegs(true)
              setCleanResult(null)
              try {
                const res = await apiFetch('/api/admin/clean-subsegments', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ dryRun: false })
                })
                setCleanResult(res)
                refresh()
                if (showToast) showToast(`Cleaned ${res.updated} of ${res.total} leads`)
              } catch (err) {
                if (showToast) showToast(err.message)
              } finally {
                setCleaningSubSegs(false)
              }
            }}
          >
            {cleaningSubSegs ? 'Cleaning...' : 'Clean Sub-Segments Now'}
          </button>
          {cleanResult && (
            <span style={{ fontSize: 12, color: 'var(--teal-dark)', fontWeight: 600 }}>
              Updated {cleanResult.updated} of {cleanResult.total} leads.
            </span>
          )}
        </div>
      </Section>

      <Section title="Find Duplicate Leads">
        <DuplicatesPanel />
      </Section>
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
