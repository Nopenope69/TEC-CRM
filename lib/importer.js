import XLSX from 'xlsx'

export const IMPORT_FIELDS = [
  'company', 'category', 'product', 'tecProduct', 'stage', 'owner', 'priority',
  'expectedVolume', 'unitPrice', 'industry', 'website', 'source', 'nextAction', 'notes'
]

const IMPORT_HEADER_GUESS = {
  company: 'company', companyname: 'company', organisation: 'company', organization: 'company',
  account: 'company', accountname: 'company', client: 'company', customer: 'company', name: 'company',
  category: 'category', vertical: 'category', segment: 'category', businessline: 'category',
  product: 'product', application: 'product', usecase: 'product', subsegment: 'product', subsegments: 'product',
  tecproduct: 'tecProduct', productmodel: 'tecProduct', productname: 'tecProduct', model: 'tecProduct', sku: 'tecProduct',
  stage: 'stage', status: 'stage', pipelinestage: 'stage',
  owner: 'owner', assignedto: 'owner', poc: 'owner', leadowner: 'owner', rep: 'owner',
  priority: 'priority', tier: 'priority',
  expectedvolume: 'expectedVolume', volume: 'expectedVolume', qty: 'expectedVolume', quantity: 'expectedVolume', units: 'expectedVolume',
  unitprice: 'unitPrice', price: 'unitPrice', rate: 'unitPrice',
  industry: 'industry', sector: 'industry',
  website: 'website', url: 'website', domain: 'website',
  source: 'source', leadsource: 'source',
  nextaction: 'nextAction', nextstep: 'nextAction', followup: 'nextAction',
  notes: 'notes', comments: 'notes', remarks: 'notes', description: 'notes'
}

const MAX_IMPORT_ROWS = 2000

export function normName(x) {
  return String(x || '')
    .replace(/\(.*?\)/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\b(pvt|ltd|limited|india|motors?|the|inc|llp|co)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function guessImportMapping(headers) {
  const used = new Set()
  const out = {}
  headers.forEach(h => {
    const f = IMPORT_HEADER_GUESS[String(h).toLowerCase().replace(/[^a-z]/g, '')] || null
    if (f && !used.has(f)) { used.add(f); out[h] = f } else out[h] = null
  })
  return out
}

export function parseSheet(fileBase64) {
  if (!fileBase64 || typeof fileBase64 !== 'string') throw new Error('No file received')
  const wb = XLSX.read(Buffer.from(fileBase64, 'base64'), { type: 'buffer' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) throw new Error('No sheet found in file')
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' })
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`Too many rows (${rows.length}); limit is ${MAX_IMPORT_ROWS}`)
  return rows
}

function bigrams(s) {
  const out = []
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2))
  return out
}

function dice(A, B, a = '', b = '') {
  if (A.length === 0 || B.length === 0) return a === b ? 1 : 0
  const bag = new Map()
  A.forEach(g => bag.set(g, (bag.get(g) || 0) + 1))
  let hits = 0
  B.forEach(g => {
    const c = bag.get(g) || 0
    if (c > 0) { hits++; bag.set(g, c - 1) }
  })
  return (2 * hits) / (A.length + B.length)
}

const GENERIC_WORDS = new Set([
  'industries', 'industry', 'industrial', 'enterprise', 'enterprises', 'technologies', 'technology', 'systems', 'solutions',
  'services', 'group', 'manufacturing', 'mfg', 'corporation', 'corp', 'trading', 'engineering', 'engineers', 'engineer',
  'equipment', 'equipments', 'international', 'material', 'handling', 'lift', 'lifts', 'crane', 'cranes',
  'hydraulics', 'elevators', 'machines', 'tools'
])

function levenshtein(a, b) {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]; dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[b.length]
}

export function nameKey(company) {
  const parts = String(company || '').split(/\s+\/\s+|\s+aka\s+/i).map(p => {
    const all = normName(p).split(' ').filter(Boolean)
    let tokens = all.filter(t => !GENERIC_WORDS.has(t))
    if (tokens.length === 0) tokens = all
    const d = tokens.join(' ')
    return { d, grams: bigrams(d) }
  }).filter(p => p.d)
  return { n: normName(company), parts }
}

export function nameSim(a, b) {
  let best = 0
  for (const x of a.parts) {
    for (const y of b.parts) {
      let s = dice(x.grams, y.grams, x.d, y.d)
      const shorter = Math.min(x.d.length, y.d.length)
      if (shorter >= 5 && Math.abs(x.d.length - y.d.length) <= 2 &&
          levenshtein(x.d, y.d) <= (shorter >= 8 ? 2 : 1)) s = Math.max(s, 0.9)
      if (s > best) best = s
    }
  }
  return best
}

function importNum(v) {
  if (v === '' || v == null) return ''
  const n = Number(String(v).replace(/[₹,\s]/g, ''))
  return isNaN(n) ? '' : n
}

export function computeImportPlan({ existingLeads, settings, rows, mapping, defaults, dryRun, uid }) {
  const cloned = existingLeads.map(l => structuredClone(l))
  const stages = settings.stages || [], owners = settings.owners || [], cats = settings.categories || []
  const pick = (val, list) => list.find(x => x.toLowerCase() === String(val).trim().toLowerCase())
  const defStage = pick(defaults.stage || '', stages) || stages[0] || 'Prospected'
  const defOwner = pick(defaults.owner || '', owners) || owners[0] || ''
  const now = new Date().toISOString()

  const byNorm = new Map(cloned.map(l => [normName(l.company), l]))
  const comparable = cloned.map(l => ({ company: l.company, key: nameKey(l.company) }))
  const doSimilar = rows.length * (comparable.length + rows.length) <= 1500000

  const addedNames = [], updatedNames = [], similar = []
  const updatedLeadsMap = new Map()
  const newLeads = []
  const unknownStages = new Set(), unknownOwners = new Set(), unknownCategories = new Set()
  let skipped = 0, unchanged = 0

  for (const row of rows) {
    const m = {}
    for (const [h, f] of Object.entries(mapping || {})) {
      if (!f || !IMPORT_FIELDS.includes(f)) continue
      const v = row[h]
      if (v !== undefined && String(v).trim() !== '') m[f] = typeof v === 'string' ? v.trim() : v
    }
    for (const f of ['category', 'product', 'tecProduct', 'source']) {
      if (!m[f] && defaults[f]) m[f] = String(defaults[f]).trim()
    }
    if (!m.company) { skipped++; continue }
    const company = String(m.company)
    const n = normName(company)

    const existing = byNorm.get(n)
    if (existing) {
      let changed = false
      for (const f of ['category', 'product', 'tecProduct', 'industry', 'website', 'source', 'nextAction']) {
        if (!existing[f] && m[f]) { existing[f] = String(m[f]); changed = true }
      }
      for (const f of ['expectedVolume', 'unitPrice']) {
        if ((existing[f] === '' || existing[f] == null) && importNum(m[f]) !== '') { existing[f] = importNum(m[f]); changed = true }
      }
      if (changed) {
        const vol = Number(existing.expectedVolume), price = Number(existing.unitPrice)
        if (vol > 0 && price > 0) existing.dealValue = vol * price
        existing.updatedAt = now
        updatedLeadsMap.set(existing.id, existing)
        updatedNames.push(existing.company)
      } else {
        unchanged++
      }
      continue
    }

    const stage = pick(m.stage || '', stages)
    if (m.stage && !stage) unknownStages.add(String(m.stage))
    const owner = pick(m.owner || '', owners)
    if (m.owner && !owner) unknownOwners.add(String(m.owner))
    if (m.category && !cats.includes(String(m.category))) unknownCategories.add(String(m.category))
    let priority = String(m.priority || '').toLowerCase()
    if (!['high', 'medium', 'low'].includes(priority)) priority = 'medium'
    const vol = importNum(m.expectedVolume), price = importNum(m.unitPrice)
    const finalStage = stage || defStage

    if (doSimilar) {
      const key = nameKey(company)
      let best = null
      for (const c of comparable) {
        const s = nameSim(key, c.key)
        if (s >= 0.8 && (!best || s > best.score)) best = { similarTo: c.company, score: Math.round(s * 100) / 100 }
      }
      if (best) similar.push({ added: company, ...best })
      comparable.push({ company, key })
    }

    const lead = {
      id: 'lead-' + uid(),
      version: 1,
      company, website: m.website ? String(m.website) : '', industry: m.industry ? String(m.industry) : '', size: '',
      category: m.category ? String(m.category) : '', product: m.product ? String(m.product) : '', tecProduct: m.tecProduct ? String(m.tecProduct) : '',
      stage: finalStage, owner: owner || defOwner, source: m.source ? String(m.source) : 'Sheet import',
      priority, notes: m.notes ? String(m.notes) : '',
      expectedVolume: vol, unitPrice: price, dealValue: (vol > 0 && price > 0) ? vol * price : '',
      stuckDays: 0, createdAt: now, updatedAt: now,
      stageHistory: [{ id: 'sh-' + uid(), stage: finalStage, movedAt: now, movedBy: 'import', note: 'Sheet import' }],
      contacts: [], activities: [], nextAction: m.nextAction ? String(m.nextAction) : '', nextActionDue: null,
      expectedCloseDate: null, closeDateHistory: [], slippageCount: 0, slippageDays: 0
    }
    newLeads.push(lead)
    byNorm.set(n, lead)
    addedNames.push(company)
  }

  return {
    updatedLeads: [...updatedLeadsMap.values()],
    newLeads,
    summary: {
      dryRun: !!dryRun, totalRows: rows.length, skipped, unchanged,
      added: addedNames.length, updated: updatedNames.length, addedNames, updatedNames,
      similar: similar.slice(0, 100),
      warnings: { unknownStages: [...unknownStages], unknownOwners: [...unknownOwners], unknownCategories: [...unknownCategories] }
    }
  }
}
