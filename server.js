import express from 'express'
import cors from 'cors'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'
import nodemailer from 'nodemailer'
import XLSX from 'xlsx'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const require = createRequire(import.meta.url)

const app = express()
const PORT = process.env.PORT || 3001
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'db.json')
const MONGODB_URI = process.env.MONGODB_URI || ''
const MONGO_DB_NAME = process.env.MONGODB_DB || 'tec_crm'

app.use(cors())
// The generic importer sends spreadsheets as base64 JSON, so it needs a bigger body
// limit than the 100kb default. Mounted first so the other routes keep the small cap.
app.use('/api/import', express.json({ limit: '15mb' }))
app.use(express.json())

// Serve static React build in standalone production (Vercel serves dist/ via CDN)
if (process.env.NODE_ENV === 'production' && !process.env.VERCEL) {
  app.use(express.static(path.join(__dirname, 'dist')))
}

// ── DB layer ──────────────────────────────────────────────────────────────
// Data is held in memory so existing routes can read/write synchronously.
// Persistence goes to MongoDB when MONGODB_URI is set, otherwise to a local
// db.json file (dev fallback). The whole app state lives in one Mongo document.
let dbCache = { leads: [], settings: {} }
let mongoCollection = null
let mongoConnected = false
let initPromise = null
let pendingWrite = Promise.resolve()

async function ensureDB() {
  if (!initPromise) initPromise = initDB()
  await initPromise
  // In serverless environments (Vercel), refresh from MongoDB on each request
  // so multiple warm instances never serve stale in-memory state.
  if (process.env.VERCEL && mongoCollection) {
    const latest = await mongoCollection.findOne({ _id: 'main' })
    if (latest) {
      dbCache = { leads: latest.leads || [], settings: latest.settings || {} }
    }
  }
}

app.use(async (req, res, next) => {
  try {
    await ensureDB()
    const origJson = res.json.bind(res)
    res.json = (body) => {
      pendingWrite.then(() => origJson(body), () => origJson(body))
      return res
    }
    next()
  } catch (err) {
    console.error('Database init error:', err.message)
    res.status(500).json({ error: 'Database connection failed' })
  }
})

async function initDB() {
  if (MONGODB_URI) {
    const { MongoClient } = await import('mongodb')
    const client = new MongoClient(MONGODB_URI)
    await client.connect()
    mongoCollection = client.db(MONGO_DB_NAME).collection('appdata')
    mongoConnected = true
    const existing = await mongoCollection.findOne({ _id: 'main' })
    if (existing) {
      dbCache = { leads: existing.leads || [], settings: existing.settings || {} }
      console.log(`Loaded ${dbCache.leads.length} leads from MongoDB`)
    } else {
      // First run: seed Mongo from the bundled db.json if present
      let seed = { leads: [], settings: {} }
      if (fs.existsSync(DB_PATH)) {
        try { seed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) } catch {}
      }
      dbCache = { leads: seed.leads || [], settings: seed.settings || {} }
      await mongoCollection.replaceOne({ _id: 'main' }, { _id: 'main', ...dbCache }, { upsert: true })
      console.log(`Seeded MongoDB with ${dbCache.leads.length} leads from db.json`)
    }
  } else {
    // Local/dev fallback: use the JSON file
    if (fs.existsSync(DB_PATH)) {
      dbCache = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'))
    } else {
      fs.writeFileSync(DB_PATH, JSON.stringify(dbCache, null, 2))
    }
    console.log('MONGODB_URI not set — using local db.json (data will not persist on Render free tier)')
  }
}

// ── Auth (Signed Session Cookie) ───────────────────────────────────────────
const CRM_PASSCODE = process.env.CRM_PASSCODE || 'tec2026'
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(CRM_PASSCODE + '::tec-crm-session').digest('hex')
const SESSION_COOKIE = 'tec_crm_session'

function parseCookies(req) {
  const header = req.headers.cookie || ''
  const out = {}
  header.split(';').forEach(part => {
    const idx = part.indexOf('=')
    if (idx > -1) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim())
  })
  return out
}

function signSession(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url')
  return `${data}.${sig}`
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null
  const [data, sig] = token.split('.')
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'))
    if (parsed.exp && Date.now() > parsed.exp) return null
    return parsed
  } catch {
    return null
  }
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''))
  const bb = Buffer.from(String(b || ''))
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb)
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex')
  return `${salt}:${derived}`
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false
  const [salt, hash] = stored.split(':')
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex')
  return safeEqual(derived, hash)
}

function sanitizeUser(u) {
  if (!u) return null
  const { passwordHash, ...rest } = u
  return rest
}

function setSessionCookie(req, res, payload) {
  const token = signSession({ ...payload, exp: Date.now() + 7 * 86400000 })
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https'
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 86400}${isHttps ? '; Secure' : ''}`
  )
}

app.get('/api/auth/status', (req, res) => {
  const cookies = parseCookies(req)
  const session = verifySession(cookies[SESSION_COOKIE])
  const users = dbCache.settings?.users || []
  const owners = dbCache.settings?.owners || ['Vishvender', 'Rahul']
  res.json({
    authenticated: Boolean(session),
    owner: session?.owner || null,
    user: session ? { id: session.userId || null, name: session.owner, email: session.email || null, role: session.role || 'admin' } : null,
    owners,
    hasUsers: users.length > 0,
    usingDefaultPasscode: !process.env.CRM_PASSCODE
  })
})

// One-time bootstrap: creates the first admin user when no users exist yet
app.post('/api/auth/bootstrap', (req, res) => {
  const db = readDB()
  db.settings = db.settings || {}
  db.settings.users = db.settings.users || []
  if (db.settings.users.length > 0) {
    return res.status(400).json({ error: 'Team accounts already exist. Please sign in with your email.' })
  }
  const { name, email, password, passcode } = req.body || {}
  if (!safeEqual(passcode, CRM_PASSCODE)) {
    return res.status(401).json({ error: 'Invalid team passcode' })
  }
  const cleanName = String(name || '').trim()
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanName || !cleanEmail || !password || String(password).length < 6) {
    return res.status(400).json({ error: 'Name, valid email, and password (min 6 chars) are required' })
  }
  const user = {
    id: 'usr-' + uid(),
    name: cleanName,
    email: cleanEmail,
    role: 'admin',
    active: true,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString()
  }
  db.settings.users.push(user)
  db.settings.owners = db.settings.owners || []
  if (!db.settings.owners.includes(cleanName)) db.settings.owners.push(cleanName)
  writeDB(db)
  setSessionCookie(req, res, { userId: user.id, owner: user.name, email: user.email, role: user.role })
  res.status(201).json({ ok: true, owner: user.name, user: sanitizeUser(user) })
})

app.post('/api/auth/login', (req, res) => {
  const { email, password, owner, passcode } = req.body || {}
  const users = dbCache.settings?.users || []

  if (users.length > 0 || email) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const user = users.find(u => u.email?.toLowerCase() === cleanEmail)
    if (!user || !user.active || !verifyPassword(password || '', user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password' })
    }
    setSessionCookie(req, res, { userId: user.id, owner: user.name, email: user.email, role: user.role || 'member' })
    return res.json({ ok: true, owner: user.name, user: sanitizeUser(user) })
  }

  // Fallback when no per-user accounts have been created yet
  if (!safeEqual(passcode, CRM_PASSCODE)) {
    return res.status(401).json({ error: 'Invalid passcode' })
  }
  const owners = dbCache.settings?.owners || ['Vishvender', 'Rahul']
  const chosenOwner = owners.includes(owner) ? owner : owners[0]
  setSessionCookie(req, res, { owner: chosenOwner, role: 'admin' })
  res.json({ ok: true, owner: chosenOwner, user: { name: chosenOwner, role: 'admin' } })
})

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`)
  res.json({ ok: true })
})

// Protect all other /api/* routes (except /api/health, /api/intake, and key-authorized automation routes)
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/intake' || req.path.startsWith('/auth/')) {
    return next()
  }
  const apiKey = req.headers['x-api-key'] || req.query.key
  if (apiKey && safeEqual(apiKey, process.env.IMPORT_KEY || 'tec2026')) {
    return next()
  }
  const cookies = parseCookies(req)
  const session = verifySession(cookies[SESSION_COOKIE])
  if (!session) {
    return res.status(401).json({ error: 'Authentication required' })
  }
  req.crmSession = session
  next()
})

// ── Health check ──────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  let pingOk = false
  if (mongoCollection) {
    try { await mongoCollection.findOne({ _id: 'main' }, { projection: { _id: 1 } }); pingOk = true } catch {}
  }
  res.json({
    ok: true,
    storage: MONGODB_URI ? 'mongodb' : 'file',
    mongoConfigured: Boolean(MONGODB_URI),
    mongoConnected,
    mongoReachable: pingOk,
    leadCount: (dbCache.leads || []).length,
    persistent: Boolean(MONGODB_URI) && mongoConnected,
    time: new Date().toISOString()
  })
})

// ── One-time ESS Master Sheet import ────────────────────────────────────────
// Idempotent: matches by company name, updates existing leads, adds new ones.
// Trigger by opening /api/import-ess?key=tec2026 in a browser once.
function normName(x) {
  return String(x || '')
    .replace(/\(.*?\)/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\b(pvt|ltd|limited|india|motors?|the|inc|llp|co)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
app.get('/api/import-ess', (req, res) => {
  if ((req.query.key || '') !== (process.env.IMPORT_KEY || 'tec2026')) {
    return res.status(403).json({ error: 'Invalid or missing key' })
  }
  let records
  try {
    records = JSON.parse(fs.readFileSync(path.join(__dirname, 'ess_import.json'), 'utf8'))
  } catch (e) {
    return res.status(500).json({ error: 'ess_import.json not found or invalid: ' + e.message })
  }
  const db = readDB()
  db.leads = db.leads || []
  const now = new Date().toISOString()
  const MARK = '[ESS Sheet]'
  let updated = 0, added = 0
  const updatedNames = [], addedNames = []

  for (const rec of records) {
    const n = normName(rec.company)
    const existing = db.leads.find(l => {
      const e = normName(l.company)
      return e === n || (n.length >= 4 && (e.includes(n) || n.includes(e)))
    })
    const noteBlock = rec.essNotes ? `${MARK} ${rec.essNotes}` : ''

    if (existing) {
      if (rec.stage && existing.stage !== rec.stage) {
        existing.stageHistory = existing.stageHistory || []
        existing.stageHistory.push({ id: 'sh-' + uid(), stage: rec.stage, movedAt: now, movedBy: existing.owner || 'import', note: 'ESS sheet import' })
        existing.stage = rec.stage
      }
      if (rec.expectedVolume !== '' && rec.expectedVolume != null) existing.expectedVolume = rec.expectedVolume
      if (rec.unitPrice !== '' && rec.unitPrice != null) existing.unitPrice = rec.unitPrice
      if (rec.dealValue !== '' && rec.dealValue != null) existing.dealValue = rec.dealValue
      if (rec.nextAction) existing.nextAction = rec.nextAction
      if (!existing.industry && rec.industry) existing.industry = rec.industry
      if (!existing.product && rec.product) existing.product = rec.product
      if (!existing.category && rec.category) existing.category = rec.category
      // Refresh the ESS notes block without duplicating it on re-run
      const base = String(existing.notes || '').split(MARK)[0].trim()
      existing.notes = noteBlock ? (base ? base + '\n' + noteBlock : noteBlock) : existing.notes
      existing.updatedAt = now
      updated++; updatedNames.push(existing.company)
    } else {
      db.leads.push({
        id: 'lead-' + uid(),
        company: rec.company, website: '', industry: rec.industry || '', size: '',
        category: rec.category || 'ESS', product: rec.product || '',
        stage: rec.stage || 'Prospected', owner: 'Vishvender', source: rec.source || 'ESS Master Sheet',
        priority: 'medium', notes: noteBlock,
        expectedVolume: rec.expectedVolume ?? '', unitPrice: rec.unitPrice ?? '', dealValue: rec.dealValue ?? '',
        stuckDays: 0, createdAt: now, updatedAt: now,
        stageHistory: [{ id: 'sh-' + uid(), stage: rec.stage || 'Prospected', movedAt: now, movedBy: 'import', note: 'ESS sheet import' }],
        contacts: [], activities: [], nextAction: rec.nextAction || '', nextActionDue: null,
        expectedCloseDate: null, closeDateHistory: [], slippageCount: 0, slippageDays: 0
      })
      added++; addedNames.push(rec.company)
    }
  }
  writeDB(db)
  res.json({ ok: true, records: records.length, updated, added, updatedNames, addedNames })
})

// One-shot pipeline import (3 Jul sheet): upsert by exact company-name match.
// Trigger via /api/import-pipeline?key=tec2026
app.get('/api/import-pipeline', (req, res) => {
  if ((req.query.key || '') !== (process.env.IMPORT_KEY || 'tec2026')) {
    return res.status(403).json({ error: 'Invalid or missing key' })
  }
  let records
  try {
    records = JSON.parse(fs.readFileSync(path.join(__dirname, 'pipeline_import.json'), 'utf8'))
  } catch (e) {
    return res.status(500).json({ error: 'pipeline_import.json not found or invalid: ' + e.message })
  }
  const db = readDB()
  db.leads = db.leads || []
  const now = new Date().toISOString()
  let updated = 0, added = 0
  const updatedNames = [], addedNames = []

  const recompute = (lead) => {
    const vol = Number(lead.expectedVolume), price = Number(lead.unitPrice)
    if (vol > 0 && price > 0) lead.dealValue = vol * price
  }

  // Known name-variant aliases: sheet name -> also accept this live normName
  const ALIAS = { lt: 'ltev' }

  for (const rec of records) {
    const n = normName(rec.company)
    const existing = db.leads.find(l => {
      const e = normName(l.company)
      return e === n || (ALIAS[n] && e === ALIAS[n])
    })

    if (existing) {
      if (rec.stage && existing.stage !== rec.stage) {
        existing.stageHistory = existing.stageHistory || []
        existing.stageHistory.push({ id: 'sh-' + uid(), stage: rec.stage, movedAt: now, movedBy: existing.owner || 'import', note: 'Pipeline import 3 Jul' })
        existing.stage = rec.stage
        existing.stuckDays = 0
      }
      if (rec.owner) existing.owner = rec.owner
      if (rec.expectedVolume !== '' && rec.expectedVolume != null) existing.expectedVolume = rec.expectedVolume
      if (rec.unitPrice !== '' && rec.unitPrice != null) existing.unitPrice = rec.unitPrice
      if (rec.nextAction) existing.nextAction = rec.nextAction
      if (rec.priority) existing.priority = rec.priority
      recompute(existing)
      existing.updatedAt = now
      updated++; updatedNames.push(existing.company)
    } else {
      const lead = {
        id: 'lead-' + uid(),
        company: rec.company, website: '', industry: '', size: '',
        category: '', product: '',
        stage: rec.stage || 'Prospected', owner: rec.owner || 'Vishvender', source: 'Pipeline 3 Jul',
        priority: rec.priority || 'medium', notes: '',
        expectedVolume: rec.expectedVolume ?? '', unitPrice: rec.unitPrice ?? '', dealValue: '',
        stuckDays: 0, createdAt: now, updatedAt: now,
        stageHistory: [{ id: 'sh-' + uid(), stage: rec.stage || 'Prospected', movedAt: now, movedBy: 'import', note: 'Pipeline import 3 Jul' }],
        contacts: [], activities: [], nextAction: rec.nextAction || '', nextActionDue: null,
        expectedCloseDate: null, closeDateHistory: [], slippageCount: 0, slippageDays: 0
      }
      recompute(lead)
      db.leads.push(lead)
      added++; addedNames.push(rec.company)
    }
  }
  writeDB(db)
  res.json({ ok: true, records: records.length, updated, added, total: db.leads.length, updatedNames, addedNames })
})

function readDB() {
  return dbCache
}
function writeDB(data) {
  dbCache = data
  if (mongoCollection) {
    // Chain writes and await via pendingWrite before res.json() completes
    pendingWrite = pendingWrite.then(() =>
      mongoCollection.replaceOne({ _id: 'main' }, { _id: 'main', ...data }, { upsert: true })
    ).catch(err => console.error('MongoDB write failed:', err.message))
  } else {
    try { fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2)) } catch (err) { console.error('File write failed:', err.message) }
  }
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

const DEFAULT_LOSS_REASONS = [
  'Price / Budget',
  'Competitor',
  'Timing / Not Ready',
  'No Response',
  'Not a Fit',
  'Other'
]

// ── TEAM USERS & PASSWORD MANAGEMENT ─────────────────────────────────────────
app.post('/api/auth/change-password', (req, res) => {
  const db = readDB()
  const users = db.settings?.users || []
  const user = users.find(u => u.id === req.crmSession?.userId)
  if (!user) return res.status(404).json({ error: 'User account not found' })
  const { currentPassword, newPassword } = req.body || {}
  if (!verifyPassword(currentPassword || '', user.passwordHash)) {
    return res.status(401).json({ error: 'Current password is incorrect' })
  }
  if (!newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' })
  }
  user.passwordHash = hashPassword(newPassword)
  writeDB(db)
  res.json({ ok: true })
})

app.get('/api/users', (req, res) => {
  const users = readDB().settings?.users || []
  res.json(users.map(sanitizeUser))
})

app.post('/api/users', (req, res) => {
  if (req.crmSession?.role && req.crmSession.role !== 'admin') {
    return res.status(403).json({ error: 'Only admins can add team members' })
  }
  const db = readDB()
  db.settings = db.settings || {}
  db.settings.users = db.settings.users || []
  db.settings.owners = db.settings.owners || []

  const { name, email, password, role } = req.body || {}
  const cleanName = String(name || '').trim()
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanName || !cleanEmail || !password || String(password).length < 6) {
    return res.status(400).json({ error: 'Name, email, and password (min 6 chars) are required' })
  }
  if (db.settings.users.some(u => u.email?.toLowerCase() === cleanEmail)) {
    return res.status(409).json({ error: 'A user with this email already exists' })
  }

  const user = {
    id: 'usr-' + uid(),
    name: cleanName,
    email: cleanEmail,
    role: role === 'admin' ? 'admin' : 'member',
    active: true,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString()
  }
  db.settings.users.push(user)
  if (!db.settings.owners.includes(cleanName)) db.settings.owners.push(cleanName)
  writeDB(db)
  res.status(201).json(sanitizeUser(user))
})

app.put('/api/users/:id', (req, res) => {
  if (req.crmSession?.role && req.crmSession.role !== 'admin') {
    return res.status(403).json({ error: 'Only admins can update team members' })
  }
  const db = readDB()
  const users = db.settings?.users || []
  const user = users.find(u => u.id === req.params.id)
  if (!user) return res.status(404).json({ error: 'User not found' })

  const { name, email, role, active, password } = req.body || {}
  if (name !== undefined && String(name).trim()) {
    const oldName = user.name
    const newName = String(name).trim()
    user.name = newName
    db.settings.owners = (db.settings.owners || []).map(o => (o === oldName ? newName : o))
    if (!db.settings.owners.includes(newName)) db.settings.owners.push(newName)
  }
  if (email !== undefined && String(email).trim()) {
    user.email = String(email).trim().toLowerCase()
  }
  if (role === 'admin' || role === 'member') user.role = role
  if (typeof active === 'boolean') user.active = active
  if (password && String(password).length >= 6) {
    user.passwordHash = hashPassword(password)
  }
  writeDB(db)
  res.json(sanitizeUser(user))
})

app.delete('/api/users/:id', (req, res) => {
  if (req.crmSession?.role && req.crmSession.role !== 'admin') {
    return res.status(403).json({ error: 'Only admins can remove team members' })
  }
  if (req.crmSession?.userId === req.params.id) {
    return res.status(400).json({ error: 'You cannot delete your own account' })
  }
  const db = readDB()
  const users = db.settings?.users || []
  const idx = users.findIndex(u => u.id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'User not found' })
  users.splice(idx, 1)
  writeDB(db)
  res.json({ ok: true })
})

// ── SETTINGS ────────────────────────────────────────────────────────────────
app.get('/api/settings', (req, res) => {
  const db = readDB()
  res.json({
    ...db.settings,
    lossReasons: db.settings.lossReasons || DEFAULT_LOSS_REASONS
  })
})

app.put('/api/settings', (req, res) => {
  const db = readDB()
  db.settings = { ...db.settings, ...req.body }
  writeDB(db)
  res.json(db.settings)
})

// ── LEADS ────────────────────────────────────────────────────────────────────
app.get('/api/leads', (req, res) => {
  const db = readDB()
  let leads = db.leads

  if (req.query.owner) leads = leads.filter(l => l.owner === req.query.owner)
  if (req.query.stage) leads = leads.filter(l => l.stage === req.query.stage)
  if (req.query.category) leads = leads.filter(l => l.category === req.query.category)

  res.json(leads)
})

// Lightweight pipeline export — small payload so it fits in a single fetch.
// JSON by default; add ?format=csv for a spreadsheet-friendly download.
app.get('/api/leads-slim', (req, res) => {
  const db = readDB()
  const rows = (db.leads || []).map(l => ({
    id: l.id,
    company: l.company,
    stage: l.stage,
    owner: l.owner,
    expectedVolume: l.expectedVolume,
    unitPrice: l.unitPrice,
    dealValue: l.dealValue,
    source: l.source,
    updatedAt: l.updatedAt
  }))

  if ((req.query.format || '').toLowerCase() === 'csv') {
    const cols = ['id', 'company', 'stage', 'owner', 'expectedVolume', 'unitPrice', 'dealValue', 'source', 'updatedAt']
    const esc = v => {
      const s = v == null ? '' : String(v)
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
    }
    const csv = [cols.join(',')].concat(rows.map(r => cols.map(c => esc(r[c])).join(','))).join('\n')
    res.setHeader('Content-Type', 'text/csv')
    res.setHeader('Content-Disposition', 'attachment; filename="tec-leads.csv"')
    return res.send(csv)
  }

  res.json(rows)
})

app.post('/api/leads', (req, res) => {
  const db = readDB()
  const now = new Date().toISOString()
  const lead = {
    id: 'lead-' + uid(),
    company: req.body.company || '',
    website: req.body.website || '',
    industry: req.body.industry || '',
    size: req.body.size || '',
    category: req.body.category || '',
    product: req.body.product || '',
    stage: req.body.stage || db.settings.stages[0],
    owner: req.body.owner || db.settings.owners[0],
    source: req.body.source || 'manual',
    priority: req.body.priority || 'medium',
    notes: req.body.notes || '',
    expectedVolume: req.body.expectedVolume || '',
    unitPrice: req.body.unitPrice || '',
    dealValue: (Number(req.body.expectedVolume) > 0 && Number(req.body.unitPrice) > 0)
      ? Number(req.body.expectedVolume) * Number(req.body.unitPrice)
      : (req.body.dealValue || ''),
    stuckDays: 0,
    createdAt: now,
    updatedAt: now,
    stageHistory: [
      {
        id: 'sh-' + uid(),
        stage: req.body.stage || db.settings.stages[0],
        movedAt: now,
        movedBy: req.body.owner || db.settings.owners[0],
        note: req.body.stageNote || ''
      }
    ],
    contacts: req.body.contacts || [],
    activities: [],
    nextAction: req.body.nextAction || '',
    nextActionDue: req.body.nextActionDue || null,
    expectedCloseDate: req.body.expectedCloseDate || null,
    closeDateHistory: req.body.expectedCloseDate ? [{ from: null, to: req.body.expectedCloseDate, changedAt: now }] : [],
    slippageCount: 0,
    slippageDays: 0
  }
  db.leads.push(lead)
  writeDB(db)
  res.status(201).json(lead)
})

app.get('/api/leads/:id', (req, res) => {
  const db = readDB()
  const lead = db.leads.find(l => l.id === req.params.id)
  if (!lead) return res.status(404).json({ error: 'Lead not found' })
  res.json(lead)
})

app.put('/api/leads/:id', (req, res) => {
  const db = readDB()
  const idx = db.leads.findIndex(l => l.id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'Lead not found' })

  const prev = db.leads[idx]
  const now = new Date().toISOString()
  const updated = { ...prev, ...req.body, id: prev.id, updatedAt: now }

  // Recompute dealValue from volume × price when either is provided
  if (req.body.expectedVolume !== undefined || req.body.unitPrice !== undefined) {
    const vol = Number(updated.expectedVolume)
    const price = Number(updated.unitPrice)
    if (vol > 0 && price > 0) updated.dealValue = vol * price
  }

  // Track close-date slippage
  if (req.body.expectedCloseDate !== undefined && req.body.expectedCloseDate !== prev.expectedCloseDate) {
    const oldDate = prev.expectedCloseDate || null
    const newDate = req.body.expectedCloseDate || null
    updated.closeDateHistory = [...(prev.closeDateHistory || []), { from: oldDate, to: newDate, changedAt: now }]
    if (oldDate && newDate) {
      const diffDays = Math.round((new Date(newDate) - new Date(oldDate)) / 86400000)
      if (diffDays > 0) {
        updated.slippageCount = (prev.slippageCount || 0) + 1
        updated.slippageDays = (prev.slippageDays || 0) + diffDays
      }
    }
  }

  // Stamp when the free-text notes blob was last edited (for staleness display)
  if (req.body.notes !== undefined && req.body.notes !== prev.notes) {
    updated.notesUpdatedAt = now
    updated.notesUpdatedBy = req.body.owner || prev.owner
  }

  // If stage changed, push to stageHistory and track Closed Lost metadata
  if (req.body.stage && req.body.stage !== prev.stage) {
    const historyNote = req.body.stage === 'Closed Lost' && req.body.lossReason
      ? `${req.body.lossReason}${req.body.lossNote ? ' — ' + req.body.lossNote : ''}`
      : (req.body.stageNote || '')
    updated.stageHistory = [
      ...(prev.stageHistory || []),
      {
        id: 'sh-' + uid(),
        stage: req.body.stage,
        movedAt: now,
        movedBy: req.body.movedBy || prev.owner,
        note: historyNote
      }
    ]
    updated.stuckDays = 0

    if (req.body.stage === 'Closed Lost') {
      updated.lostAt = now
      updated.lossReason = req.body.lossReason || prev.lossReason || 'Other'
      updated.lossNote = req.body.lossNote ?? prev.lossNote ?? ''
    } else if (prev.stage === 'Closed Lost') {
      updated.lostAt = null
      updated.lossReason = null
      updated.lossNote = ''
    }
  }

  db.leads[idx] = updated
  writeDB(db)
  res.json(updated)
})

// ── GENERIC SHEET IMPORTER + DUPLICATE FINDER ────────────────────────────────
// Replaces writing a bespoke /api/import-<name> route per spreadsheet.
//   POST /api/import/preview -> headers, sample rows, guessed column mapping
//   POST /api/import/commit  -> applies a confirmed mapping (dryRun:true = no writes)
// The file travels as base64 in a JSON body (see the /api/import body-limit above).
// Gated with the same key as the one-shot import routes (header x-import-key).
const IMPORT_FIELDS = [
  'company', 'category', 'product', 'stage', 'owner', 'priority', 'industry', 'website',
  'expectedVolume', 'unitPrice', 'nextAction', 'source', 'notes'
]
const IMPORT_HEADER_GUESS = {
  company: 'company', companyname: 'company', name: 'company', account: 'company', organisation: 'company', organization: 'company',
  category: 'category', segment: 'category',
  product: 'product', subsegment: 'product', variant: 'product',
  stage: 'stage', status: 'stage',
  owner: 'owner', rep: 'owner', assignedto: 'owner',
  priority: 'priority',
  industry: 'industry', sector: 'industry',
  website: 'website', url: 'website', domain: 'website',
  expectedvolume: 'expectedVolume', volume: 'expectedVolume', qty: 'expectedVolume', quantity: 'expectedVolume',
  unitprice: 'unitPrice', price: 'unitPrice',
  nextaction: 'nextAction', next: 'nextAction',
  source: 'source',
  notes: 'notes', note: 'notes', remarks: 'notes', comments: 'notes'
}
const MAX_IMPORT_ROWS = 5000

function requireImportKey(req, res) {
  const given = req.get('x-import-key') || req.query.key || ''
  if (given !== (process.env.IMPORT_KEY || 'tec2026')) {
    res.status(403).json({ error: 'Invalid or missing import key' })
    return false
  }
  return true
}

function guessImportMapping(headers) {
  const used = new Set()
  const out = {}
  headers.forEach(h => {
    const f = IMPORT_HEADER_GUESS[String(h).toLowerCase().replace(/[^a-z]/g, '')] || null
    if (f && !used.has(f)) { used.add(f); out[h] = f } else out[h] = null
  })
  return out
}

function parseSheet(fileBase64) {
  if (!fileBase64 || typeof fileBase64 !== 'string') throw new Error('No file received')
  const wb = XLSX.read(Buffer.from(fileBase64, 'base64'), { type: 'buffer' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) throw new Error('No sheet found in file')
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' })
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`Too many rows (${rows.length}); limit is ${MAX_IMPORT_ROWS}`)
  return rows
}

// Dice coefficient over character bigrams: cheap, dependency-free, good enough
// to flag "look at this" — never used to auto-merge.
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

// Words that don't identify a company on their own. Stripped before comparing so
// "Patel Material Handling Equipment" and "SRE Material Handling Equipment" don't
// look alike. Extend freely for new sectors.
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
// A name is split into aliases on " / " ("Vimal Industries / VimalNX"), each alias is
// lower-cased, stripped of punctuation/suffixes/generic words, and compared separately.
function nameKey(company) {
  const parts = String(company || '').split(/\s+\/\s+|\s+aka\s+/i).map(p => {
    const all = normName(p).split(' ').filter(Boolean)
    let tokens = all.filter(t => !GENERIC_WORDS.has(t))
    if (tokens.length === 0) tokens = all
    const d = tokens.join(' ')
    return { d, grams: bigrams(d) }
  }).filter(p => p.d)
  return { n: normName(company), parts }
}
// 0..1 similarity between two nameKey()s: best match over alias pairs. Flags for
// human review — never used to auto-merge.
function nameSim(a, b) {
  let best = 0
  for (const x of a.parts) {
    for (const y of b.parts) {
      let s = dice(x.grams, y.grams, x.d, y.d)
      const shorter = Math.min(x.d.length, y.d.length)
      if (shorter >= 5 && Math.abs(x.d.length - y.d.length) <= 2 &&
          levenshtein(x.d, y.d) <= (shorter >= 8 ? 2 : 1)) s = Math.max(s, 0.9)   // Nandi / Nandhi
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

function runImport(rows, mapping, defaults, dryRun) {
  const live = readDB()
  const db = dryRun ? structuredClone(live) : live
  db.leads = db.leads || []
  const settings = db.settings || {}
  const stages = settings.stages || [], owners = settings.owners || [], cats = settings.categories || []
  const pick = (val, list) => list.find(x => x.toLowerCase() === String(val).trim().toLowerCase())
  const defStage = pick(defaults.stage || '', stages) || stages[0] || 'Prospected'
  const defOwner = pick(defaults.owner || '', owners) || owners[0] || ''
  const now = new Date().toISOString()

  const byNorm = new Map(db.leads.map(l => [normName(l.company), l]))
  // Candidates for the "similar name" warning: every live lead + rows added so far in this file
  const comparable = db.leads.map(l => ({ company: l.company, key: nameKey(l.company) }))
  // Similarity is O(rows x leads) and grows as rows are added — skip it for very large files
  const doSimilar = rows.length * (comparable.length + rows.length) <= 1500000

  const addedNames = [], updatedNames = [], similar = []
  const unknownStages = new Set(), unknownOwners = new Set(), unknownCategories = new Set()
  let skipped = 0, unchanged = 0

  for (const row of rows) {
    const m = {}
    for (const [h, f] of Object.entries(mapping || {})) {
      if (!f || !IMPORT_FIELDS.includes(f)) continue
      const v = row[h]
      if (v !== undefined && String(v).trim() !== '') m[f] = typeof v === 'string' ? v.trim() : v
    }
    // Batch-level defaults only fill what the sheet left blank
    for (const f of ['category', 'product', 'source']) {
      if (!m[f] && defaults[f]) m[f] = String(defaults[f]).trim()
    }
    if (!m.company) { skipped++; continue }
    const company = String(m.company)
    const n = normName(company)

    const existing = byNorm.get(n)
    if (existing) {
      // Fill blanks only — never clobber live stage/owner/priority/price with a re-run
      let changed = false
      for (const f of ['category', 'product', 'industry', 'website', 'source', 'nextAction']) {
        if (!existing[f] && m[f]) { existing[f] = String(m[f]); changed = true }
      }
      for (const f of ['expectedVolume', 'unitPrice']) {
        if ((existing[f] === '' || existing[f] == null) && importNum(m[f]) !== '') { existing[f] = importNum(m[f]); changed = true }
      }
      if (changed) {
        const vol = Number(existing.expectedVolume), price = Number(existing.unitPrice)
        if (vol > 0 && price > 0) existing.dealValue = vol * price
        existing.updatedAt = now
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
      company, website: m.website ? String(m.website) : '', industry: m.industry ? String(m.industry) : '', size: '',
      category: m.category ? String(m.category) : '', product: m.product ? String(m.product) : '',
      stage: finalStage, owner: owner || defOwner, source: m.source ? String(m.source) : 'Sheet import',
      priority, notes: m.notes ? String(m.notes) : '',
      expectedVolume: vol, unitPrice: price, dealValue: (vol > 0 && price > 0) ? vol * price : '',
      stuckDays: 0, createdAt: now, updatedAt: now,
      stageHistory: [{ id: 'sh-' + uid(), stage: finalStage, movedAt: now, movedBy: 'import', note: 'Sheet import' }],
      contacts: [], activities: [], nextAction: m.nextAction ? String(m.nextAction) : '', nextActionDue: null,
      expectedCloseDate: null, closeDateHistory: [], slippageCount: 0, slippageDays: 0
    }
    db.leads.push(lead)
    byNorm.set(n, lead) // repeats inside the same file update instead of double-adding
    addedNames.push(company)
  }

  if (!dryRun && (addedNames.length || updatedNames.length)) writeDB(db)
  return {
    dryRun: !!dryRun, totalRows: rows.length, skipped, unchanged,
    added: addedNames.length, updated: updatedNames.length, addedNames, updatedNames,
    similar: similar.slice(0, 100),
    warnings: { unknownStages: [...unknownStages], unknownOwners: [...unknownOwners], unknownCategories: [...unknownCategories] }
  }
}

app.post('/api/import/preview', (req, res) => {
  if (!requireImportKey(req, res)) return
  try {
    const rows = parseSheet(req.body?.fileBase64)
    if (rows.length === 0) return res.status(400).json({ error: 'No rows found in the first sheet' })
    const headers = Object.keys(rows[0])
    const settings = readDB().settings || {}
    res.json({
      headers, suggestedMapping: guessImportMapping(headers),
      totalRows: rows.length, previewRows: rows.slice(0, 5),
      crmFields: IMPORT_FIELDS, stages: settings.stages || [], owners: settings.owners || [], categories: settings.categories || []
    })
  } catch (err) {
    console.error('import/preview failed:', err)
    res.status(400).json({ error: err.message })
  }
})

// body: { fileBase64, mapping: {sheetHeader: crmField|null}, defaults: {category, product, source, stage, owner}, dryRun }
app.post('/api/import/commit', (req, res) => {
  if (!requireImportKey(req, res)) return
  try {
    const { fileBase64, mapping, defaults = {}, dryRun = false } = req.body || {}
    const rows = parseSheet(fileBase64)
    res.json(runImport(rows, mapping || {}, defaults, dryRun))
  } catch (err) {
    console.error('import/commit failed:', err)
    res.status(400).json({ error: err.message })
  }
})

// Possible duplicate leads: "exact" = same normName(); "similar" = high bigram
// similarity but different. Read-only; merging stays a manual step.
app.get('/api/possible-duplicates', (req, res) => {
  const threshold = Math.min(0.99, Math.max(0.5, parseFloat(req.query.threshold) || 0.8))
  const leads = (readDB().leads || []).map(l => {
    const key = nameKey(l.company)
    return { id: l.id, company: l.company, stage: l.stage, owner: l.owner, category: l.category, product: l.product, norm: key.n, key }
  })
  const strip = ({ key, ...rest }) => rest
  const exact = [], similar = []
  const byNorm = new Map()
  for (const l of leads) {
    if (byNorm.has(l.norm)) exact.push({ a: strip(byNorm.get(l.norm)), b: strip(l), score: 1 })
    else byNorm.set(l.norm, l)
  }
  const uniq = [...byNorm.values()]
  for (let i = 0; i < uniq.length; i++) {
    for (let j = i + 1; j < uniq.length; j++) {
      const score = nameSim(uniq[i].key, uniq[j].key)
      if (score >= threshold) similar.push({ a: strip(uniq[i]), b: strip(uniq[j]), score: Math.round(score * 100) / 100 })
    }
  }
  similar.sort((x, y) => y.score - x.score)
  res.json({ exact, similar: similar.slice(0, 300), totalLeads: leads.length, threshold })
})

// ── CLAY ENRICHMENT ──────────────────────────────────────────────────────────
// Flag a lead as pending enrichment (called from CRM UI)
app.post('/api/leads/:id/enrich-request', (req, res) => {
  const db = readDB()
  const lead = db.leads.find(l => l.id === req.params.id)
  if (!lead) return res.status(404).json({ error: 'Lead not found' })
  lead.enrichmentStatus = 'pending'
  lead.enrichmentDomain = req.body.domain || lead.website || ''
  lead.updatedAt = new Date().toISOString()
  writeDB(db)
  res.json({ success: true, enrichmentStatus: 'pending' })
})

// Get all leads pending enrichment (called by Cowork enrichment runner)
app.get('/api/leads/enrich-queue', (req, res) => {
  const db = readDB()
  const queue = db.leads.filter(l => l.enrichmentStatus === 'pending')
  res.json(queue)
})

// Push enriched data back onto a lead (called by Cowork after Clay run)
app.post('/api/leads/:id/enrich-data', (req, res) => {
  const db = readDB()
  const lead = db.leads.find(l => l.id === req.params.id)
  if (!lead) return res.status(404).json({ error: 'Lead not found' })
  const { companyData, contacts } = req.body
  if (companyData) {
    if (companyData.website) lead.website = companyData.website
    if (companyData.industry) lead.industry = companyData.industry
    if (companyData.size) lead.size = companyData.size
    if (companyData.description) lead.notes = lead.notes ? lead.notes + '\n\n[Clay] ' + companyData.description : '[Clay] ' + companyData.description
  }
  if (contacts && contacts.length > 0) {
    contacts.forEach((c, i) => {
      const existing = lead.contacts.find(x => x.name === c.name)
      if (!existing) {
        lead.contacts.push({
          id: 'c-' + Date.now().toString(36) + i,
          name: c.name || '',
          title: c.title || '',
          email: c.email || '',
          phone: c.phone || '',
          whatsapp: c.phone || '',
          linkedin: c.linkedin || '',
          isPrimary: i === 0 && lead.contacts.length === 0
        })
      }
    })
  }
  lead.enrichmentStatus = 'enriched'
  lead.enrichedAt = new Date().toISOString()
  lead.updatedAt = new Date().toISOString()
  writeDB(db)
  res.json(lead)
})

app.delete('/api/leads/:id', (req, res) => {
  const db = readDB()
  const idx = db.leads.findIndex(l => l.id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'Lead not found' })
  db.leads.splice(idx, 1)
  writeDB(db)
  res.json({ success: true })
})

// ── CONTACTS ────────────────────────────────────────────────────────────────
app.post('/api/leads/:id/contacts', (req, res) => {
  const db = readDB()
  const lead = db.leads.find(l => l.id === req.params.id)
  if (!lead) return res.status(404).json({ error: 'Lead not found' })

  const contact = {
    id: 'c-' + uid(),
    name: req.body.name || '',
    title: req.body.title || '',
    email: req.body.email || '',
    phone: req.body.phone || '',
    whatsapp: req.body.whatsapp || '',
    linkedin: req.body.linkedin || '',
    isPrimary: req.body.isPrimary || false
  }

  // If this is primary, unset others
  if (contact.isPrimary) {
    lead.contacts.forEach(c => { c.isPrimary = false })
  }

  lead.contacts.push(contact)
  lead.updatedAt = new Date().toISOString()
  writeDB(db)
  res.status(201).json(contact)
})

app.put('/api/leads/:id/contacts/:contactId', (req, res) => {
  const db = readDB()
  const lead = db.leads.find(l => l.id === req.params.id)
  if (!lead) return res.status(404).json({ error: 'Lead not found' })

  const idx = lead.contacts.findIndex(c => c.id === req.params.contactId)
  if (idx === -1) return res.status(404).json({ error: 'Contact not found' })

  if (req.body.isPrimary) {
    lead.contacts.forEach(c => { c.isPrimary = false })
  }

  lead.contacts[idx] = { ...lead.contacts[idx], ...req.body, id: req.params.contactId }
  lead.updatedAt = new Date().toISOString()
  writeDB(db)
  res.json(lead.contacts[idx])
})

app.delete('/api/leads/:id/contacts/:contactId', (req, res) => {
  const db = readDB()
  const lead = db.leads.find(l => l.id === req.params.id)
  if (!lead) return res.status(404).json({ error: 'Lead not found' })

  lead.contacts = lead.contacts.filter(c => c.id !== req.params.contactId)
  lead.updatedAt = new Date().toISOString()
  writeDB(db)
  res.json({ success: true })
})

// ── ACTIVITIES ───────────────────────────────────────────────────────────────
app.post('/api/leads/:id/activities', (req, res) => {
  const db = readDB()
  const lead = db.leads.find(l => l.id === req.params.id)
  if (!lead) return res.status(404).json({ error: 'Lead not found' })

  const activity = {
    id: 'a-' + uid(),
    type: req.body.type || 'Internal Note',
    date: req.body.date || new Date().toISOString(),
    owner: req.body.owner || lead.owner,
    contactId: req.body.contactId || null,
    note: req.body.note || ''
  }

  lead.activities.push(activity)
  lead.updatedAt = new Date().toISOString()
  writeDB(db)
  res.status(201).json(activity)
})

app.delete('/api/leads/:id/activities/:activityId', (req, res) => {
  const db = readDB()
  const lead = db.leads.find(l => l.id === req.params.id)
  if (!lead) return res.status(404).json({ error: 'Lead not found' })

  lead.activities = lead.activities.filter(a => a.id !== req.params.activityId)
  lead.updatedAt = new Date().toISOString()
  writeDB(db)
  res.json({ success: true })
})

// ── INTAKE FORM (public) ──────────────────────────────────────────────────────
app.get('/intake', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'))
  } else {
    res.redirect('http://localhost:5173/intake')
  }
})

app.post('/api/intake', (req, res) => {
  const db = readDB()
  const now = new Date().toISOString()
  const lead = {
    id: 'lead-' + uid(),
    company: req.body.company || '',
    website: req.body.website || '',
    industry: req.body.industry || '',
    size: req.body.size || '',
    category: req.body.category || '',
    product: req.body.product || '',
    stage: 'Prospected',
    owner: req.body.owner || db.settings.owners[0],
    source: 'inbound',
    priority: 'medium',
    notes: req.body.notes || '',
    stuckDays: 0,
    createdAt: now,
    updatedAt: now,
    stageHistory: [
      {
        id: 'sh-' + uid(),
        stage: 'Prospected',
        movedAt: now,
        movedBy: 'Inbound Form',
        note: 'Submitted via intake form'
      }
    ],
    contacts: req.body.contactName ? [{
      id: 'c-' + uid(),
      name: req.body.contactName || '',
      title: req.body.contactTitle || '',
      email: req.body.contactEmail || '',
      phone: req.body.contactPhone || '',
      whatsapp: req.body.contactPhone || '',
      linkedin: '',
      isPrimary: true
    }] : [],
    activities: [],
    nextAction: 'Follow up with inbound lead',
    nextActionDue: new Date(Date.now() + 86400000).toISOString()
  }
  db.leads.push(lead)
  writeDB(db)
  res.status(201).json({ success: true, id: lead.id })
})

// ── EXPORT DATA (for SheetJS on frontend) ─────────────────────────────────────
app.get('/api/export-data', (req, res) => {
  const db = readDB()
  const now = new Date()
  const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000)

  const movedThisWeek = db.leads.filter(l => {
    const lastStageChange = l.stageHistory?.[l.stageHistory.length - 1]
    return lastStageChange && new Date(lastStageChange.movedAt) >= weekAgo
  })

  const newThisWeek = db.leads.filter(l => new Date(l.createdAt) >= weekAgo)

  const stuck = db.leads.filter(l => {
    const lastStageChange = l.stageHistory?.[l.stageHistory.length - 1]
    if (!lastStageChange) return false
    const daysSince = (now - new Date(lastStageChange.movedAt)) / (1000 * 60 * 60 * 24)
    return daysSince >= 14
  })

  const allActivities = []
  db.leads.forEach(l => {
    l.activities.forEach(a => {
      if (new Date(a.date) >= weekAgo) {
        allActivities.push({
          company: l.company,
          stage: l.stage,
          type: a.type,
          date: a.date,
          owner: a.owner,
          note: a.note
        })
      }
    })
  })

  res.json({
    allLeads: db.leads,
    movedThisWeek,
    newThisWeek,
    stuck,
    recentActivities: allActivities.sort((a, b) => new Date(b.date) - new Date(a.date))
  })
})

// ── DAILY DIGEST EMAIL ────────────────────────────────────────────────────────
// Called by cron-job.org each morning at 8am IST
// Requires env vars: GMAIL_USER, GMAIL_PASS, DIGEST_RECIPIENTS, CRM_URL

function computeDigest(leads, settings) {
  const now = new Date()
  const emailDays = settings.cadence?.emailFollowUpDays ?? 3
  const waDays = settings.cadence?.whatsappFollowUpDays ?? 3

  function daysSince(dateStr) {
    if (!dateStr) return 999
    return (now - new Date(dateStr)) / (1000 * 60 * 60 * 24)
  }

  function lastActivity(lead) {
    if (!lead.activities || lead.activities.length === 0) return null
    return lead.activities.sort((a, b) => new Date(b.date) - new Date(a.date))[0]
  }

  const sendEmail = []
  const sendWhatsApp = []
  const overdue = []

  leads.forEach(lead => {
    const last = lastActivity(lead)
    const lastType = last?.type || ''
    const lastDate = last?.date || lead.updatedAt

    const emailTypes = ['Email', 'Cold Email', 'Follow-up Email']
    const waTypes = ['WhatsApp', 'Follow-up']

    if (emailTypes.includes(lastType) && daysSince(lastDate) >= emailDays) {
      sendEmail.push(lead)
    } else if (waTypes.includes(lastType) && daysSince(lastDate) >= waDays) {
      sendWhatsApp.push(lead)
    }

    if (lead.nextActionDue && new Date(lead.nextActionDue) < now && lead.stage !== 'Customer') {
      overdue.push(lead)
    }
  })

  return { sendEmail, sendWhatsApp, overdue }
}

function buildDigestHTML(owners, digestByOwner, crmUrl, date) {
  const STAGE_COLORS = {
    'Prospected': '#64748b', 'Outreached': '#7c3aed', 'Connected': '#2563eb',
    'Meeting Done': '#0891b2', 'Site Audit': '#0d9488', 'Proposal Sent': '#d97706',
    'Negotiation': '#ea580c', 'Pilot': '#dc2626', 'Customer': '#16a34a'
  }

  function stageChip(stage) {
    const color = STAGE_COLORS[stage] || '#64748b'
    return `<span style="background:${color};color:#fff;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600">${stage}</span>`
  }

  function leadRow(lead) {
    const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
    return `
      <tr style="border-bottom:1px solid #f1f5f9">
        <td style="padding:10px 8px;font-weight:600;font-size:13px">${lead.company}</td>
        <td style="padding:10px 8px">${stageChip(lead.stage)}</td>
        <td style="padding:10px 8px;font-size:12px;color:#64748b">${primary?.name || '—'}</td>
        <td style="padding:10px 8px;font-size:11px;color:#94a3b8">${lead.category || ''}</td>
      </tr>`
  }

  function section(title, emoji, leads, color) {
    if (leads.length === 0) return ''
    return `
      <div style="margin-bottom:28px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
          <span style="font-size:18px">${emoji}</span>
          <h3 style="margin:0;font-size:14px;font-weight:700;color:${color}">${title} <span style="font-weight:400;color:#94a3b8">(${leads.length})</span></h3>
        </div>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden">
          <thead>
            <tr style="background:#f8fafc">
              <th style="padding:8px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600">COMPANY</th>
              <th style="padding:8px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600">STAGE</th>
              <th style="padding:8px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600">CONTACT</th>
              <th style="padding:8px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600">CATEGORY</th>
            </tr>
          </thead>
          <tbody>${leads.map(leadRow).join('')}</tbody>
        </table>
      </div>`
  }

  const ownerBlocks = owners.map(owner => {
    const d = digestByOwner[owner]
    if (!d) return ''
    const total = d.sendEmail.length + d.sendWhatsApp.length + d.overdue.length
    if (total === 0) return `<div style="margin-bottom:32px"><h2 style="color:#0d9488;font-size:16px;margin-bottom:4px">📋 ${owner}'s Queue</h2><p style="color:#94a3b8;font-size:13px">All clear — nothing due today.</p></div>`
    return `
      <div style="margin-bottom:40px">
        <h2 style="color:#0d9488;font-size:16px;margin-bottom:16px;padding-bottom:8px;border-bottom:2px solid #0d9488">📋 ${owner}'s Queue — ${total} action${total !== 1 ? 's' : ''}</h2>
        ${section('Send Email Follow-up', '📧', d.sendEmail, '#2563eb')}
        ${section('Send WhatsApp', '💬', d.sendWhatsApp, '#16a34a')}
        ${section('Overdue Next Actions', '🔴', d.overdue, '#dc2626')}
      </div>`
  }).join('')

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <div style="max-width:680px;margin:0 auto;padding:24px 16px">

    <div style="background:#0a1628;border-radius:12px;padding:24px 28px;margin-bottom:24px">
      <div style="color:#0d9488;font-size:11px;font-weight:700;letter-spacing:0.08em;margin-bottom:4px">THE ENERGY COMPANY</div>
      <div style="color:#fff;font-size:20px;font-weight:700">BD Morning Brief</div>
      <div style="color:rgba(255,255,255,0.4);font-size:13px;margin-top:4px">${date}</div>
    </div>

    <div style="background:#fff;border-radius:12px;padding:28px;border:1px solid #e2e8f0">
      ${ownerBlocks}
      <div style="text-align:center;padding-top:20px;border-top:1px solid #f1f5f9">
        <a href="${crmUrl}" style="background:#0d9488;color:#fff;text-decoration:none;padding:10px 24px;border-radius:8px;font-size:13px;font-weight:600">Open CRM →</a>
      </div>
    </div>

    <div style="text-align:center;margin-top:16px;color:#94a3b8;font-size:11px">
      TEC BD CRM · Sent automatically each morning
    </div>
  </div>
</body>
</html>`
}

app.post('/api/send-digest', async (req, res) => {
  try {
    const gmailUser = process.env.GMAIL_USER
    const gmailPass = process.env.GMAIL_PASS
    const crmUrl = process.env.CRM_URL || 'https://tec-crm.onrender.com'
    const recipientsRaw = process.env.DIGEST_RECIPIENTS || gmailUser

    if (!gmailUser || !gmailPass) {
      return res.status(500).json({ error: 'GMAIL_USER and GMAIL_PASS env vars not set' })
    }

    const db = readDB()
    const { settings, leads } = db

    // Build digest per owner
    const owners = settings.owners || []
    const digestByOwner = {}
    owners.forEach(owner => {
      const ownerLeads = leads.filter(l => l.owner === owner)
      digestByOwner[owner] = computeDigest(ownerLeads, settings)
    })

    const date = new Date().toLocaleDateString('en-IN', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      timeZone: 'Asia/Kolkata'
    })

    const html = buildDigestHTML(owners, digestByOwner, crmUrl, date)

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: gmailUser, pass: gmailPass }
    })

    const recipients = recipientsRaw.split(',').map(r => r.trim()).filter(Boolean)

    await transporter.sendMail({
      from: `"TEC BD CRM" <${gmailUser}>`,
      to: recipients.join(', '),
      subject: `BD Morning Brief — ${date}`,
      html
    })

    console.log(`Digest sent to ${recipients.join(', ')}`)
    res.json({ success: true, sentTo: recipients })
  } catch (err) {
    console.error('Digest error:', err)
    res.status(500).json({ error: err.message })
  }
})

// ── SPA fallback (standalone server only) ────────────────────────────────────
if (process.env.NODE_ENV === 'production' && !process.env.VERCEL) {
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'))
  })
}

if (!process.env.VERCEL) {
  ensureDB()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`TEC CRM server running on port ${PORT}`)
      })
    })
    .catch(err => {
      console.error('Failed to initialize database:', err.message)
      process.exit(1)
    })
}

export default app
