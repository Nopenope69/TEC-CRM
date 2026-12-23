import express from 'express'
import cors from 'cors'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import nodemailer from 'nodemailer'
import { createStore, DEFAULT_LOSS_REASONS } from './lib/store.js'
import {
  leadCreateSchema,
  leadUpdateSchema,
  contactCreateSchema,
  contactUpdateSchema,
  activityCreateSchema,
  settingsUpdateSchema,
  catalogAddSchema,
  intakeSchema,
  bootstrapSchema,
  userCreateSchema,
  userUpdateSchema,
  changePasswordSchema,
} from './lib/schemas.js'
import {
  IMPORT_FIELDS,
  normName,
  guessImportMapping,
  parseSheet,
  nameKey,
  nameSim,
  computeImportPlan,
} from './lib/importer.js'
import { cleanSubSegment } from './lib/subsegmentCleaner.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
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

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function createRateLimiter({ windowMs = 60000, max = 30 } = {}) {
  const hits = new Map()
  return (req, res, next) => {
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || 'unknown'
    const now = Date.now()
    const recent = (hits.get(ip) || []).filter(ts => now - ts < windowMs)
    if (recent.length >= max) {
      return res.status(429).json({ error: 'Too many requests. Please try again in a minute.' })
    }
    recent.push(now)
    hits.set(ip, recent)
    next()
  }
}

function validate(schema, body, res) {
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    const msg = parsed.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')
    res.status(400).json({ error: msg, details: parsed.error.issues })
    return null
  }
  return parsed.data
}

export function createApp(opts = {}) {
  const app = express()
  const DB_PATH = opts.dbPath ?? process.env.DB_PATH ?? path.join(__dirname, 'db.json')
  const MONGODB_URI = opts.mongoUri ?? process.env.MONGODB_URI ?? ''
  const MONGO_DB_NAME = opts.mongoDbName ?? process.env.MONGODB_DB ?? 'tec_crm'
  const CRM_PASSCODE = opts.passcode ?? process.env.CRM_PASSCODE ?? 'tec2026'
  const IMPORT_KEY = opts.importKey ?? process.env.IMPORT_KEY ?? 'tec2026'
  const SESSION_SECRET =
    opts.sessionSecret ??
    process.env.SESSION_SECRET ??
    crypto.createHash('sha256').update(CRM_PASSCODE + '::tec-crm-session').digest('hex')
  const SESSION_COOKIE = 'tec_crm_session'

  const store = createStore({ mongoUri: MONGODB_URI, mongoDbName: MONGO_DB_NAME, dbPath: DB_PATH })
  app.store = store

  app.use(cors())
  app.use('/api/import', express.json({ limit: '15mb' }))
  app.use(express.json())

  if (process.env.NODE_ENV === 'production' && !process.env.VERCEL && !opts.disableStatic) {
    app.use(express.static(path.join(__dirname, 'dist')))
  }

  // Ensure DB is initialized before handling any API request
  app.use('/api', async (req, res, next) => {
    try {
      await store.init()
      next()
    } catch (err) {
      console.error('Database init error:', err.message)
      res.status(500).json({ error: 'Database connection failed' })
    }
  })

  // ── Session Helpers ─────────────────────────────────────────────────────────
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
    if (!safeEqual(sig, expected)) return null
    try {
      const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'))
      if (parsed.exp && Date.now() > parsed.exp) return null
      return parsed
    } catch {
      return null
    }
  }

  function setSessionCookie(req, res, payload) {
    const token = signSession({ ...payload, exp: Date.now() + 7 * 86400000 })
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https'
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 86400}${isHttps ? '; Secure' : ''}`
    )
  }

  function requireAdmin(req, res, next) {
    if (req.crmSession?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' })
    }
    next()
  }

  const publicRateLimit = createRateLimiter({ windowMs: 60000, max: opts.rateLimitMax ?? 30 })

  // ── Auth Routes ─────────────────────────────────────────────────────────────
  app.use('/api/auth', publicRateLimit)
  app.use('/api/intake', publicRateLimit)

  app.get('/api/auth/status', async (req, res) => {
    const cookies = parseCookies(req)
    let session = verifySession(cookies[SESSION_COOKIE])
    const [users, settings] = await Promise.all([store.listUsers(), store.getSettings()])
    if (session?.userId) {
      const user = users.find(u => u.id === session.userId)
      if (!user || !user.active) session = null
    }
    const cleanSettings = { ...settings, lossReasons: settings.lossReasons || DEFAULT_LOSS_REASONS }
    res.json({
      authenticated: Boolean(session),
      owner: session?.owner || null,
      user: session ? { id: session.userId || null, name: session.owner, email: session.email || null, role: session.role || 'admin' } : null,
      owners: settings.owners || ['Vishvender', 'Rahul'],
      hasUsers: users.length > 0,
      usingDefaultPasscode: !opts.passcode && !process.env.CRM_PASSCODE,
      ...(session ? { settings: cleanSettings } : {}),
    })
  })

  app.post('/api/auth/bootstrap', async (req, res) => {
    const data = validate(bootstrapSchema, req.body, res)
    if (!data) return
    const existing = await store.listUsers()
    if (existing.length > 0) {
      return res.status(400).json({ error: 'Team accounts already exist. Please sign in with your email.' })
    }
    if (!safeEqual(data.passcode, CRM_PASSCODE)) {
      return res.status(401).json({ error: 'Invalid team passcode' })
    }
    const user = {
      id: 'usr-' + uid(),
      name: data.name,
      email: data.email.toLowerCase(),
      role: 'admin',
      active: true,
      passwordHash: hashPassword(data.password),
      createdAt: new Date().toISOString(),
    }
    await store.createUser(user)
    const settings = await store.getSettings()
    const cleanSettings = { ...settings, lossReasons: settings.lossReasons || DEFAULT_LOSS_REASONS }
    setSessionCookie(req, res, { userId: user.id, owner: user.name, email: user.email, role: user.role })
    res.status(201).json({ ok: true, owner: user.name, user: sanitizeUser(user), settings: cleanSettings })
  })

  app.post('/api/auth/login', async (req, res) => {
    const { email, password, owner, passcode } = req.body || {}
    const users = await store.listUsers()

    if (users.length > 0 || email) {
      const user = await store.findUserByEmail(email)
      if (!user || !user.active || !verifyPassword(password || '', user.passwordHash)) {
        return res.status(401).json({ error: 'Invalid email or password' })
      }
      const settings = await store.getSettings()
      const cleanSettings = { ...settings, lossReasons: settings.lossReasons || DEFAULT_LOSS_REASONS }
      setSessionCookie(req, res, { userId: user.id, owner: user.name, email: user.email, role: user.role || 'member' })
      return res.json({ ok: true, owner: user.name, user: sanitizeUser(user), settings: cleanSettings })
    }

    if (!safeEqual(passcode, CRM_PASSCODE)) {
      return res.status(401).json({ error: 'Invalid passcode' })
    }
    const settings = await store.getSettings()
    const cleanSettings = { ...settings, lossReasons: settings.lossReasons || DEFAULT_LOSS_REASONS }
    const owners = settings.owners || ['Vishvender', 'Rahul']
    const chosenOwner = owners.includes(owner) ? owner : owners[0]
    setSessionCookie(req, res, { owner: chosenOwner, role: 'admin' })
    res.json({ ok: true, owner: chosenOwner, user: { name: chosenOwner, role: 'admin' }, settings: cleanSettings })
  })

  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`)
    res.json({ ok: true })
  })

  // Short-lived per-instance user cache to avoid an extra DB round-trip on every API request
  const userCache = new Map()
  const USER_CACHE_TTL_MS = 30000
  async function getCachedUser(userId) {
    const hit = userCache.get(userId)
    if (hit && Date.now() < hit.exp) return hit.user
    const user = await store.findUserById(userId)
    userCache.set(userId, { user, exp: Date.now() + USER_CACHE_TTL_MS })
    return user
  }

  // Protect all other /api/* routes
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || req.path === '/intake' || req.path.startsWith('/auth/')) {
      return next()
    }
    const apiKey = req.headers['x-api-key']
    if (apiKey && safeEqual(apiKey, IMPORT_KEY)) {
      req.crmSession = { owner: 'automation', role: 'admin', isApiKey: true }
      return next()
    }
    const cookies = parseCookies(req)
    const session = verifySession(cookies[SESSION_COOKIE])
    if (!session) {
      return res.status(401).json({ error: 'Authentication required' })
    }
    if (session.userId) {
      const user = await getCachedUser(session.userId)
      if (!user || !user.active) {
        return res.status(401).json({ error: 'Account disabled or removed' })
      }
      session.role = user.role || session.role
      session.owner = user.name || session.owner
    }
    req.crmSession = session
    next()
  })

  // ── Health ──────────────────────────────────────────────────────────────────
  app.get('/api/health', async (req, res) => {
    res.json(await store.health())
  })

  // ── Team Users ──────────────────────────────────────────────────────────────
  app.post('/api/auth/change-password', async (req, res) => {
    const cookies = parseCookies(req)
    const session = verifySession(cookies[SESSION_COOKIE])
    if (!session?.userId) return res.status(401).json({ error: 'Authentication required' })
    const data = validate(changePasswordSchema, req.body, res)
    if (!data) return
    const user = await store.findUserById(session.userId)
    if (!user) return res.status(404).json({ error: 'User account not found' })
    if (!verifyPassword(data.currentPassword, user.passwordHash)) {
      return res.status(401).json({ error: 'Current password is incorrect' })
    }
    await store.updateUser(user.id, { passwordHash: hashPassword(data.newPassword) })
    res.json({ ok: true })
  })

  app.get('/api/users', async (req, res) => {
    const users = await store.listUsers()
    res.json(users.map(sanitizeUser))
  })

  app.post('/api/users', requireAdmin, async (req, res) => {
    const data = validate(userCreateSchema, req.body, res)
    if (!data) return
    const cleanEmail = data.email.toLowerCase()
    if (await store.findUserByEmail(cleanEmail)) {
      return res.status(409).json({ error: 'A user with this email already exists' })
    }
    const user = {
      id: 'usr-' + uid(),
      name: data.name,
      email: cleanEmail,
      role: data.role,
      active: true,
      passwordHash: hashPassword(data.password),
      createdAt: new Date().toISOString(),
    }
    await store.createUser(user)
    res.status(201).json(sanitizeUser(user))
  })

  app.put('/api/users/:id', requireAdmin, async (req, res) => {
    const data = validate(userUpdateSchema, req.body, res)
    if (!data) return
    const existing = await store.findUserById(req.params.id)
    if (!existing) return res.status(404).json({ error: 'User not found' })

    const patch = {}
    if (data.name !== undefined) patch.name = data.name
    if (data.email !== undefined) patch.email = data.email.toLowerCase()
    if (data.role !== undefined) patch.role = data.role
    if (data.active !== undefined) patch.active = data.active
    if (data.password !== undefined) patch.passwordHash = hashPassword(data.password)

    const updated = await store.updateUser(req.params.id, patch, existing.name)
    userCache.delete(req.params.id)
    res.json(sanitizeUser(updated))
  })

  app.delete('/api/users/:id', requireAdmin, async (req, res) => {
    if (req.crmSession?.userId === req.params.id) {
      return res.status(400).json({ error: 'You cannot delete your own account' })
    }
    const ok = await store.deleteUser(req.params.id)
    if (!ok) return res.status(404).json({ error: 'User not found' })
    userCache.delete(req.params.id)
    res.json({ ok: true })
  })

  // ── Settings ────────────────────────────────────────────────────────────────
  app.get('/api/settings', async (req, res) => {
    const s = await store.getSettings()
    res.json({ ...s, lossReasons: s.lossReasons || DEFAULT_LOSS_REASONS })
  })

  app.put('/api/settings', requireAdmin, async (req, res) => {
    const data = validate(settingsUpdateSchema, req.body, res)
    if (!data) return
    const updated = await store.updateSettings(data)
    res.json(updated)
  })

  app.post('/api/settings/catalog', async (req, res) => {
    const data = validate(catalogAddSchema, req.body, res)
    if (!data) return
    const updated = await store.addCatalogOption(data.catalog, data.category, data.value)
    res.json(updated)
  })

  // ── Leads ───────────────────────────────────────────────────────────────────
  app.get('/api/leads', async (req, res) => {
    const leads = await store.listLeads({
      owner: req.query.owner,
      stage: req.query.stage,
      category: req.query.category,
    })
    res.json(leads)
  })

  app.get('/api/leads-slim', async (req, res) => {
    const leads = await store.listLeads()
    const rows = leads.map(l => ({
      id: l.id,
      company: l.company,
      stage: l.stage,
      owner: l.owner,
      expectedVolume: l.expectedVolume,
      unitPrice: l.unitPrice,
      dealValue: l.dealValue,
      source: l.source,
      updatedAt: l.updatedAt,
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

  app.post('/api/leads', async (req, res) => {
    const data = validate(leadCreateSchema, req.body, res)
    if (!data) return
    const settings = await store.getSettings()
    const now = new Date().toISOString()
    const stage = data.stage || settings.stages[0]
    const owner = data.owner || settings.owners[0]
    const vol = Number(data.expectedVolume)
    const price = Number(data.unitPrice)
    const dealValue = vol > 0 && price > 0 ? vol * price : (data.dealValue || '')

    const lead = {
      id: 'lead-' + uid(),
      version: 1,
      company: data.company,
      website: data.website,
      industry: data.industry,
      size: data.size,
      category: data.category,
      product: data.product,
      tecProduct: data.tecProduct || '',
      stage,
      owner,
      source: data.source,
      priority: data.priority,
      notes: data.notes,
      expectedVolume: data.expectedVolume ?? '',
      unitPrice: data.unitPrice ?? '',
      dealValue,
      stuckDays: 0,
      createdAt: now,
      updatedAt: now,
      stageHistory: [{ id: 'sh-' + uid(), stage, movedAt: now, movedBy: owner, note: data.stageNote || '' }],
      contacts: (data.contacts || []).map(c => ({ ...c, id: c.id || 'c-' + uid() })),
      activities: [],
      nextAction: data.nextAction,
      nextActionDue: data.nextActionDue || null,
      expectedCloseDate: data.expectedCloseDate || null,
      closeDateHistory: data.expectedCloseDate ? [{ from: null, to: data.expectedCloseDate, changedAt: now }] : [],
      slippageCount: 0,
      slippageDays: 0,
    }
    const created = await store.createLead(lead)
    res.status(201).json(created)
  })

  // Keep enrich-queue and trash BEFORE :id route
  app.get('/api/leads/enrich-queue', async (req, res) => {
    const leads = await store.listLeads()
    res.json(leads.filter(l => l.enrichmentStatus === 'pending'))
  })

  app.get('/api/leads/trash', async (req, res) => {
    const leads = await store.listDeletedLeads()
    res.json({ retentionDays: store.TRASH_RETENTION_DAYS, leads })
  })

  app.get('/api/leads/:id', async (req, res) => {
    const lead = await store.getLead(req.params.id)
    if (!lead) return res.status(404).json({ error: 'Lead not found' })
    res.json(lead)
  })

  app.put('/api/leads/:id', async (req, res) => {
    const data = validate(leadUpdateSchema, req.body, res)
    if (!data) return

    const prev = await store.getLead(req.params.id)
    if (!prev) return res.status(404).json({ error: 'Lead not found' })

    const now = new Date().toISOString()
    const { version: expectedVersion, movedBy, stageNote, ...patch } = data
    const setFields = { ...patch, updatedAt: now }

    // Recompute dealValue from volume × price when either is provided; clear if emptied
    const nextVol = patch.expectedVolume !== undefined ? patch.expectedVolume : prev.expectedVolume
    const nextPrice = patch.unitPrice !== undefined ? patch.unitPrice : prev.unitPrice
    if (patch.expectedVolume !== undefined || patch.unitPrice !== undefined) {
      const vol = Number(nextVol)
      const price = Number(nextPrice)
      if (vol > 0 && price > 0) setFields.dealValue = vol * price
      else if (patch.dealValue === undefined) setFields.dealValue = ''
    }

    // Track close-date slippage
    if (patch.expectedCloseDate !== undefined && patch.expectedCloseDate !== prev.expectedCloseDate) {
      const oldDate = prev.expectedCloseDate || null
      const newDate = patch.expectedCloseDate || null
      setFields.closeDateHistory = [...(prev.closeDateHistory || []), { from: oldDate, to: newDate, changedAt: now }]
      if (oldDate && newDate) {
        const diffDays = Math.round((new Date(newDate) - new Date(oldDate)) / 86400000)
        if (diffDays > 0) {
          setFields.slippageCount = (prev.slippageCount || 0) + 1
          setFields.slippageDays = (prev.slippageDays || 0) + diffDays
        }
      }
    }

    // Stamp notes edit
    if (patch.notes !== undefined && patch.notes !== prev.notes) {
      setFields.notesUpdatedAt = now
      setFields.notesUpdatedBy = patch.owner || req.crmSession?.owner || prev.owner
    }

    let pushStageHistory = null
    if (patch.stage && patch.stage !== prev.stage) {
      const historyNote = patch.stage === 'Closed Lost' && patch.lossReason
        ? `${patch.lossReason}${patch.lossNote ? ' — ' + patch.lossNote : ''}`
        : (stageNote || '')
      pushStageHistory = {
        id: 'sh-' + uid(),
        stage: patch.stage,
        movedAt: now,
        movedBy: movedBy || req.crmSession?.owner || prev.owner,
        note: historyNote,
      }
      setFields.stuckDays = 0

      if (patch.stage === 'Closed Lost') {
        setFields.lostAt = now
        setFields.lossReason = patch.lossReason || prev.lossReason || 'Other'
        setFields.lossNote = patch.lossNote ?? prev.lossNote ?? ''
      } else if (prev.stage === 'Closed Lost') {
        setFields.lostAt = null
        setFields.lossReason = null
        setFields.lossNote = ''
      }
    }

    const result = await store.updateLeadAtomic(req.params.id, setFields, {
      expectedVersion: expectedVersion ?? null,
      pushStageHistory,
    })

    if (result.notFound) return res.status(404).json({ error: 'Lead not found' })
    if (result.conflict) {
      return res.status(409).json({
        error: 'Lead was updated by another user. Latest version loaded.',
        current: result.current,
      })
    }
    res.json(result.lead)
  })

  app.delete('/api/leads/:id', async (req, res) => {
    const lead = await store.getLead(req.params.id)
    if (!lead) return res.status(404).json({ error: 'Lead not found' })
    const isAdmin = req.crmSession?.role === 'admin'
    if (!isAdmin && lead.owner !== req.crmSession?.owner) {
      return res.status(403).json({ error: 'Only admins or the lead owner can delete this lead' })
    }
    const trashed = await store.softDeleteLead(req.params.id, req.crmSession?.owner || '')
    res.json({ success: true, softDeleted: true, retentionDays: store.TRASH_RETENTION_DAYS, lead: trashed })
  })

  app.post('/api/leads/:id/restore', async (req, res) => {
    const lead = await store.getLead(req.params.id, { includeDeleted: true })
    if (!lead) return res.status(404).json({ error: 'Lead not found in Trash' })
    const isAdmin = req.crmSession?.role === 'admin'
    if (!isAdmin && lead.owner !== req.crmSession?.owner && lead.deletedBy !== req.crmSession?.owner) {
      return res.status(403).json({ error: 'Only admins or the lead owner can restore this lead' })
    }
    const restored = await store.restoreLead(req.params.id)
    res.json({ success: true, lead: restored })
  })

  app.delete('/api/leads/:id/permanent', requireAdmin, async (req, res) => {
    const ok = await store.deleteLead(req.params.id)
    if (!ok) return res.status(404).json({ error: 'Lead not found' })
    res.json({ success: true })
  })

  // ── Contacts ────────────────────────────────────────────────────────────────
  app.post('/api/leads/:id/contacts', async (req, res) => {
    const data = validate(contactCreateSchema, req.body, res)
    if (!data) return
    const contact = { ...data, id: 'c-' + uid() }
    const created = await store.addContact(req.params.id, contact)
    if (!created) return res.status(404).json({ error: 'Lead not found' })
    res.status(201).json(created)
  })

  app.put('/api/leads/:id/contacts/:contactId', async (req, res) => {
    const data = validate(contactUpdateSchema, req.body, res)
    if (!data) return
    const updated = await store.updateContact(req.params.id, req.params.contactId, data)
    if (!updated) return res.status(404).json({ error: 'Lead or contact not found' })
    res.json(updated)
  })

  app.delete('/api/leads/:id/contacts/:contactId', async (req, res) => {
    const ok = await store.deleteContact(req.params.id, req.params.contactId)
    if (!ok) return res.status(404).json({ error: 'Lead not found' })
    res.json({ success: true })
  })

  // ── Activities ──────────────────────────────────────────────────────────────
  app.post('/api/leads/:id/activities', async (req, res) => {
    const data = validate(activityCreateSchema, req.body, res)
    if (!data) return
    const activity = {
      id: 'act-' + uid(),
      type: data.type,
      note: data.note,
      subject: data.subject,
      owner: data.owner || req.crmSession?.owner || 'Vishvender',
      contactId: data.contactId,
      date: data.date || new Date().toISOString(),
      createdAt: new Date().toISOString(),
    }
    const created = await store.addActivity(req.params.id, activity)
    if (!created) return res.status(404).json({ error: 'Lead not found' })
    res.status(201).json(created)
  })

  app.delete('/api/leads/:id/activities/:activityId', async (req, res) => {
    const ok = await store.deleteActivity(req.params.id, req.params.activityId)
    if (!ok) return res.status(404).json({ error: 'Lead not found' })
    res.json({ success: true })
  })

  // ── Importer & Duplicates ───────────────────────────────────────────────────
  app.post('/api/import/preview', requireAdmin, async (req, res) => {
    try {
      const rows = parseSheet(req.body?.fileBase64)
      if (rows.length === 0) return res.status(400).json({ error: 'No rows found in the first sheet' })
      const headers = Object.keys(rows[0])
      const settings = await store.getSettings()
      res.json({
        headers,
        suggestedMapping: guessImportMapping(headers),
        totalRows: rows.length,
        previewRows: rows.slice(0, 5),
        crmFields: IMPORT_FIELDS,
        stages: settings.stages || [],
        owners: settings.owners || [],
        categories: settings.categories || [],
      })
    } catch (err) {
      res.status(400).json({ error: err.message })
    }
  })

  app.post('/api/import/commit', requireAdmin, async (req, res) => {
    try {
      const { fileBase64, mapping, defaults = {}, dryRun = false } = req.body || {}
      const rows = parseSheet(fileBase64)
      const [existingLeads, settings] = await Promise.all([store.listLeads(), store.getSettings()])
      const plan = computeImportPlan({ existingLeads, settings, rows, mapping, defaults, dryRun, uid })
      if (!dryRun && (plan.updatedLeads.length > 0 || plan.newLeads.length > 0)) {
        await store.saveLeadsBulk(plan.updatedLeads, plan.newLeads)
      }
      res.json(plan.summary)
    } catch (err) {
      res.status(400).json({ error: err.message })
    }
  })

  app.get('/api/possible-duplicates', async (req, res) => {
    const threshold = Math.min(0.99, Math.max(0.5, parseFloat(req.query.threshold) || 0.8))
    const rawLeads = await store.listLeads()
    const leads = rawLeads.map(l => {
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

  // ── Clay Enrichment ─────────────────────────────────────────────────────────
  app.post('/api/leads/:id/enrich-request', async (req, res) => {
    const lead = await store.getLead(req.params.id)
    if (!lead) return res.status(404).json({ error: 'Lead not found' })
    await store.updateLeadAtomic(req.params.id, {
      enrichmentStatus: 'pending',
      enrichmentDomain: req.body?.domain || lead.website || '',
      updatedAt: new Date().toISOString(),
    })
    res.json({ success: true, enrichmentStatus: 'pending' })
  })

  app.post('/api/leads/:id/enrich-data', async (req, res) => {
    const lead = await store.getLead(req.params.id)
    if (!lead) return res.status(404).json({ error: 'Lead not found' })
    const { companyData, contacts } = req.body || {}
    const now = new Date().toISOString()
    const setFields = { enrichmentStatus: 'enriched', enrichedAt: now, updatedAt: now }
    if (companyData) {
      if (companyData.website) setFields.website = companyData.website
      if (companyData.industry) setFields.industry = companyData.industry
      if (companyData.size) setFields.size = companyData.size
      if (companyData.description) {
        setFields.notes = lead.notes ? `${lead.notes}\n\n[Clay] ${companyData.description}` : `[Clay] ${companyData.description}`
      }
    }
    if (contacts && contacts.length > 0) {
      const existingEmails = new Set((lead.contacts || []).map(c => c.email?.toLowerCase()).filter(Boolean))
      const merged = [...(lead.contacts || [])]
      contacts.forEach(c => {
        if (!c.email || !existingEmails.has(c.email.toLowerCase())) {
          merged.push({
            id: 'c-' + uid(),
            name: c.name || '',
            title: c.title || '',
            email: c.email || '',
            phone: c.phone || '',
            whatsapp: c.phone || '',
            linkedin: c.linkedin || '',
            isPrimary: merged.length === 0,
            source: 'Clay',
          })
        }
      })
      setFields.contacts = merged
    }
    const result = await store.updateLeadAtomic(req.params.id, setFields)
    res.json({ success: true, lead: result.lead })
  })

  // ── Public Intake ───────────────────────────────────────────────────────────
  app.post('/api/intake', async (req, res) => {
    const data = validate(intakeSchema, req.body, res)
    if (!data) return
    const settings = await store.getSettings()
    const now = new Date().toISOString()
    const stage = settings.stages[0] || 'Prospected'
    const owner = settings.owners[0] || 'Vishvender'
    const lead = {
      id: 'lead-' + uid(),
      version: 1,
      company: data.company,
      website: data.website,
      industry: data.industry,
      size: '',
      category: data.category,
      product: data.product,
      tecProduct: data.tecProduct || '',
      stage,
      owner,
      source: 'inbound',
      priority: 'high',
      notes: data.notes,
      stuckDays: 0,
      createdAt: now,
      updatedAt: now,
      stageHistory: [{ id: 'sh-' + uid(), stage, movedAt: now, movedBy: 'Inbound Form', note: 'Submitted via /intake' }],
      contacts: [{
        id: 'c-' + uid(),
        name: data.contactName,
        title: data.contactTitle,
        email: data.contactEmail,
        phone: data.contactPhone,
        whatsapp: data.contactPhone,
        linkedin: '',
        isPrimary: true,
      }],
      activities: [],
      nextAction: 'Review & qualify inbound enquiry',
      nextActionDue: new Date(Date.now() + 86400000).toISOString(),
    }
    const created = await store.createLead(lead)
    res.status(201).json({ success: true, id: created.id })
  })

  // ── Admin Maintenance ───────────────────────────────────────────────────────
  app.post('/api/admin/restore-from-backup', requireAdmin, async (req, res) => {
    try {
      const queryCompany = String(req.body?.company || '').trim().toLowerCase()
      const queryId = String(req.body?.id || '').trim()
      if (!queryCompany && !queryId) return res.status(400).json({ error: 'Provide company or id to restore' })
      const backupPath = path.join(__dirname, 'db.json')
      if (!fs.existsSync(backupPath)) return res.status(404).json({ error: 'Backup db.json not found' })
      const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'))
      const match = (backup.leads || []).find(l =>
        (queryId && l.id === queryId) || (queryCompany && l.company?.toLowerCase() === queryCompany)
      )
      if (!match) return res.status(404).json({ error: `Lead "${req.body?.company || queryId}" not found in backup` })
      const existing = await store.getLead(match.id, { includeDeleted: true })
      if (existing) {
        const restored = existing.deletedAt ? await store.restoreLead(match.id) : existing
        return res.json({ success: true, restored: Boolean(existing.deletedAt), alreadyExisted: !existing.deletedAt, lead: restored })
      }
      const created = await store.createLead({ ...match, updatedAt: new Date().toISOString() })
      res.status(201).json({ success: true, restored: true, lead: created })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  app.post('/api/admin/clean-subsegments', requireAdmin, async (req, res) => {
    const dryRun = Boolean(req.body?.dryRun)
    const leads = await store.listLeads()
    const now = new Date().toISOString()
    const updatedLeads = []
    const changes = []
    for (const lead of leads) {
      const prev = lead.product || ''
      const next = cleanSubSegment(lead)
      if (next !== prev) {
        changes.push({ id: lead.id, company: lead.company, from: prev, to: next })
        updatedLeads.push({ ...lead, product: next, updatedAt: now })
      }
    }
    if (!dryRun && updatedLeads.length > 0) {
      await store.saveLeadsBulk(updatedLeads, [])
    }
    res.json({ total: leads.length, updated: updatedLeads.length, dryRun, changes })
  })

  // ── Export & Digest ─────────────────────────────────────────────────────────
  app.get('/api/export-data', async (req, res) => {
    const leads = await store.listLeads()
    const now = new Date()
    const sevenDaysAgo = new Date(now - 7 * 86400000)
    const fourteenDaysAgo = new Date(now - 14 * 86400000)

    const movedThisWeek = leads.filter(l => l.stageHistory?.some(h => new Date(h.movedAt) >= sevenDaysAgo && h.movedAt !== l.createdAt))
    const newThisWeek = leads.filter(l => new Date(l.createdAt) >= sevenDaysAgo)
    const stuck = leads.filter(l => {
      if (l.stage === 'Customer' || l.stage === 'Closed Lost') return false
      const last = l.stageHistory?.[l.stageHistory.length - 1]
      return last && new Date(last.movedAt) <= fourteenDaysAgo
    })
    const recentActivities = []
    leads.forEach(l => {
      l.activities?.forEach(a => {
        if (new Date(a.date) >= sevenDaysAgo) {
          recentActivities.push({ ...a, company: l.company, category: l.category, stage: l.stage })
        }
      })
    })
    recentActivities.sort((a, b) => new Date(b.date) - new Date(a.date))

    res.json({ generatedAt: now.toISOString(), allLeads: leads, movedThisWeek, newThisWeek, stuck, recentActivities })
  })

  app.post('/api/send-digest', requireAdmin, async (req, res) => {
    try {
      const [leads, settings] = await Promise.all([store.listLeads(), store.getSettings()])
      const gmailUser = process.env.GMAIL_USER
      const gmailPass = process.env.GMAIL_APP_PASSWORD
      const recipientsRaw = process.env.DIGEST_RECIPIENTS || 'rahul@theenergycompany.in,vishvender@theenergycompany.in'

      if (!gmailUser || !gmailPass) {
        return res.status(400).json({ error: 'GMAIL_USER and GMAIL_APP_PASSWORD env vars not set' })
      }

      const now = new Date()
      const sevenDaysAgo = new Date(now - 7 * 86400000)
      const cadence = settings.cadence || { emailFollowUpDays: 3, whatsappFollowUpDays: 3 }
      const date = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

      const ownerSections = (settings.owners || []).map(owner => {
        const myLeads = leads.filter(l => l.owner === owner && l.stage !== 'Customer' && l.stage !== 'Closed Lost')
        const emailDue = [], waDue = [], advanceDue = []
        myLeads.forEach(l => {
          if (new Date(l.createdAt) >= sevenDaysAgo) return
          const sorted = [...(l.activities || [])].sort((a, b) => new Date(b.date) - new Date(a.date))
          const last = sorted[0]
          const days = last ? Math.floor((now - new Date(last.date)) / 86400000) : 999
          if (last?.type === 'Email' && days >= cadence.emailFollowUpDays) emailDue.push({ l, days })
          else if ((last?.type === 'WhatsApp' || last?.type === 'Follow-up') && days >= cadence.whatsappFollowUpDays) waDue.push({ l, days })
          else if (['Connected', 'Meeting Done'].includes(l.stage) && days >= 3) advanceDue.push({ l, days })
        })
        const rows = [
          ...emailDue.map(x => `<li><b>${escapeHtml(x.l.company)}</b> (${escapeHtml(x.l.stage)}) — Send Email (${x.days}d ago)</li>`),
          ...waDue.map(x => `<li><b>${escapeHtml(x.l.company)}</b> (${escapeHtml(x.l.stage)}) — Send WhatsApp (${x.days}d ago)</li>`),
          ...advanceDue.map(x => `<li><b>${escapeHtml(x.l.company)}</b> (${escapeHtml(x.l.stage)}) — Advance Stage</li>`),
        ].join('')
        return `<h3>${escapeHtml(owner)} (${emailDue.length + waDue.length + advanceDue.length} actions)</h3>${rows ? `<ul>${rows}</ul>` : '<p>All caught up!</p>'}`
      }).join('')

      const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: gmailUser, pass: gmailPass } })
      const recipients = recipientsRaw.split(',').map(r => r.trim()).filter(Boolean)
      await transporter.sendMail({
        from: `"TEC BD CRM" <${gmailUser}>`,
        to: recipients.join(', '),
        subject: `BD Morning Brief — ${date}`,
        html: `<h2>TEC BD Morning Brief — ${escapeHtml(date)}</h2>${ownerSections}`,
      })
      res.json({ success: true, sentTo: recipients })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  if (process.env.NODE_ENV === 'production' && !process.env.VERCEL && !opts.disableStatic) {
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'))
    })
  }

  return app
}

const app = createApp()

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename
if (isDirectRun && !process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  const PORT = process.env.PORT || 3001
  app.store.init()
    .then(() => {
      app.listen(PORT, () => console.log(`TEC CRM server running on port ${PORT}`))
    })
    .catch(err => {
      console.error('Failed to initialize database:', err.message)
      process.exit(1)
    })
}

export default app
