import { useContext, useState } from 'react'
import { AppContext } from '../App.jsx'

// Generic CSV/XLSX lead importer. Flow: pick file -> map columns + batch defaults ->
// dry-run review (nothing written) -> confirm -> counts. Talks to
// POST /api/import/preview and /api/import/commit (server.js).

const MAX_MB = 10

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export default function ImportPanel() {
  const { settings, owner, refresh } = useContext(AppContext)
  const [step, setStep] = useState('upload') // upload | map | review | done
  const [importKey, setImportKey] = useState('')
  const [fileName, setFileName] = useState('')
  const [fileBase64, setFileBase64] = useState(null)
  const [preview, setPreview] = useState(null)
  const [mapping, setMapping] = useState({})
  const [defaults, setDefaults] = useState({ category: '', product: '', source: '', stage: settings?.stages?.[0] || 'Prospected', owner })
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function post(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-import-key': importKey },
      body: JSON.stringify(body)
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
    return data
  }

  async function handleFile(e) {
    const file = e.target.files?.[0]
    // Clear the input so picking the same file again (e.g. after fixing the key) fires onChange
    e.target.value = ''
    if (!file) return
    setError('')
    if (file.size > MAX_MB * 1024 * 1024) { setError(`File is over ${MAX_MB} MB.`); return }
    if (!importKey.trim()) { setError('Enter the import key first.'); return }
    setBusy(true)
    try {
      const b64 = await fileToBase64(file)
      const data = await post('/api/import/preview', { fileBase64: b64 })
      setFileName(file.name)
      setFileBase64(b64)
      setPreview(data)
      setMapping(data.suggestedMapping)
      setSource(file.name)
      setStep('map')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // Pre-fill "Source" with the file name so every imported lead is traceable
  function setSource(name) {
    setDefaults(d => ({ ...d, source: d.source || name.replace(/\.(csv|xlsx|xls)$/i, '') }))
  }

  async function runCheck() {
    setBusy(true); setError('')
    try {
      setResult(await post('/api/import/commit', { fileBase64, mapping, defaults, dryRun: true }))
      setStep('review')
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  async function runImport() {
    setBusy(true); setError('')
    try {
      setResult(await post('/api/import/commit', { fileBase64, mapping, defaults, dryRun: false }))
      setStep('done')
      refresh()
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  function reset() {
    setStep('upload'); setFileBase64(null); setPreview(null); setResult(null); setFileName(''); setError('')
  }

  const hasCompany = Object.values(mapping).includes('company')

  return (
    <div>
      {error && <div style={errBox}>{error}</div>}

      {step === 'upload' && (
        <>
          <p style={hint}>CSV or Excel (.xlsx/.xls), first sheet only, up to {MAX_MB} MB. You'll map columns and see a no-changes preview before anything is saved.</p>
          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>Import key</label>
            <input type="password" style={{ ...inp, width: 220 }} value={importKey} onChange={e => setImportKey(e.target.value)} placeholder="Same key as the import-* URLs" autoComplete="off" />
          </div>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} disabled={busy} />
          {busy && <span style={{ ...hint, marginLeft: 10 }}>Reading file…</span>}
        </>
      )}

      {step === 'map' && preview && (
        <>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--deep)', marginBottom: 10 }}>
            {fileName} — {preview.totalRows} rows
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginBottom: 16 }}>
            <thead>
              <tr><th style={th}>Column in your file</th><th style={th}>Sample</th><th style={th}>Import as</th></tr>
            </thead>
            <tbody>
              {preview.headers.map(h => (
                <tr key={h} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={td}>{h}</td>
                  <td style={{ ...td, color: 'var(--muted)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {String(preview.previewRows[0]?.[h] ?? '')}
                  </td>
                  <td style={td}>
                    <select style={inp} value={mapping[h] || ''} onChange={e => setMapping(m => ({ ...m, [h]: e.target.value || null }))}>
                      <option value="">— Ignore —</option>
                      {preview.crmFields.map(f => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--deep)', marginBottom: 4 }}>Defaults for this whole file</div>
          <p style={hint}>Used only where the sheet leaves a cell blank (or has no such column).</p>
          <datalist id="import-cats">{(settings?.categories || []).map(c => <option key={c} value={c} />)}</datalist>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
            <div><label style={lbl}>Category</label><input style={{ ...inp, width: '100%' }} list="import-cats" value={defaults.category} onChange={e => setDefaults(d => ({ ...d, category: e.target.value }))} placeholder="e.g. Mobility" /></div>
            <div><label style={lbl}>Product</label><input style={{ ...inp, width: '100%' }} value={defaults.product} onChange={e => setDefaults(d => ({ ...d, product: e.target.value }))} placeholder="e.g. MHE" /></div>
            <div><label style={lbl}>Source tag</label><input style={{ ...inp, width: '100%' }} value={defaults.source} onChange={e => setDefaults(d => ({ ...d, source: e.target.value }))} /></div>
            <div>
              <label style={lbl}>Stage</label>
              <select style={{ ...inp, width: '100%' }} value={defaults.stage} onChange={e => setDefaults(d => ({ ...d, stage: e.target.value }))}>
                {(settings?.stages || []).map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Owner</label>
              <select style={{ ...inp, width: '100%' }} value={defaults.owner} onChange={e => setDefaults(d => ({ ...d, owner: e.target.value }))}>
                {(settings?.owners || []).map(o => <option key={o}>{o}</option>)}
              </select>
            </div>
          </div>

          {!hasCompany && <div style={errBox}>Map one column to “company” to continue.</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={btnSec} onClick={reset}>Cancel</button>
            <button style={btnPrimary} disabled={busy || !hasCompany} onClick={runCheck}>{busy ? 'Checking…' : 'Check (no changes yet)'}</button>
          </div>
        </>
      )}

      {step === 'review' && result && (
        <>
          <div style={{ fontSize: 13, color: 'var(--deep)', marginBottom: 10 }}>
            <strong>{result.added}</strong> new leads will be added, <strong>{result.updated}</strong> existing leads get blank fields filled,{' '}
            <strong>{result.unchanged}</strong> already exist unchanged, <strong>{result.skipped}</strong> skipped (no company name).
          </div>
          <Warnings result={result} />
          {result.similar.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#B45309', marginBottom: 4 }}>Possible duplicates — new rows that look like an existing (or earlier) name</div>
              {result.similar.map((s, i) => (
                <div key={i} style={{ fontSize: 12, color: 'var(--mid)' }}>{s.added} ≈ {s.similarTo} <span style={{ color: 'var(--muted)' }}>({Math.round(s.score * 100)}%)</span></div>
              ))}
              <p style={hint}>These will still be added. You can clean them up afterwards with “Find duplicate leads” below.</p>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={btnSec} onClick={() => setStep('map')}>Back</button>
            <button style={btnPrimary} disabled={busy || (result.added + result.updated === 0)} onClick={runImport}>
              {busy ? 'Importing…' : `Import ${result.added} new / update ${result.updated}`}
            </button>
          </div>
        </>
      )}

      {step === 'done' && result && (
        <>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--teal-dark)', marginBottom: 6 }}>✓ Import complete</div>
          <div style={{ fontSize: 13, color: 'var(--deep)', marginBottom: 10 }}>
            {result.added} added, {result.updated} updated, {result.unchanged} unchanged, {result.skipped} skipped.
          </div>
          {result.addedNames.length > 0 && (
            <details style={{ marginBottom: 12 }}>
              <summary style={{ fontSize: 13, cursor: 'pointer' }}>Added leads ({result.added})</summary>
              <div style={{ fontSize: 12, color: 'var(--mid)', maxHeight: 200, overflow: 'auto', marginTop: 6 }}>
                {result.addedNames.map((n, i) => <div key={i}>{n}</div>)}
              </div>
            </details>
          )}
          <button style={btnSec} onClick={reset}>Import another file</button>
        </>
      )}
    </div>
  )
}

function Warnings({ result }) {
  const w = result.warnings || {}
  const lines = []
  if (w.unknownStages?.length) lines.push(`Stages not in Settings (defaulted): ${w.unknownStages.join(', ')}`)
  if (w.unknownOwners?.length) lines.push(`Owners not in Settings (defaulted): ${w.unknownOwners.join(', ')}`)
  if (w.unknownCategories?.length) lines.push(`Categories not in Settings — these leads won't show under the Category filter until you add them above: ${w.unknownCategories.join(', ')}`)
  if (!lines.length) return null
  return <div style={{ ...errBox, background: '#FFFBEB', borderColor: '#FDE68A', color: '#92400E' }}>{lines.map((l, i) => <div key={i}>{l}</div>)}</div>
}

const inp = { padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, color: 'var(--deep)', background: 'var(--white)' }
const lbl = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginBottom: 5 }
const hint = { fontSize: 12, color: 'var(--muted)', marginBottom: 10 }
const th = { textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em', padding: '6px 8px', borderBottom: '2px solid var(--border)' }
const td = { padding: '6px 8px', verticalAlign: 'middle' }
const errBox = { padding: '8px 12px', borderRadius: 7, background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: 12, marginBottom: 12 }
const btnPrimary = { padding: '8px 20px', background: 'var(--teal)', color: 'var(--white)', border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
const btnSec = { padding: '7px 14px', background: 'var(--white)', color: 'var(--mid)', border: '1px solid var(--border)', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
