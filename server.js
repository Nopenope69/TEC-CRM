import express from 'express'
import cors from 'cors'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const require = createRequire(import.meta.url)

const app = express()
const PORT = process.env.PORT || 3001
const DB_PATH = path.join(__dirname, 'db.json')

app.use(cors())
app.use(express.json())

// Serve static React build in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'dist')))
}

// ── DB helpers ──────────────────────────────────────────────────────────────
function readDB() {
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'))
}
function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2))
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

// ── SETTINGS ────────────────────────────────────────────────────────────────
app.get('/api/settings', (req, res) => {
  const db = readDB()
  res.json(db.settings)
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
    nextActionDue: req.body.nextActionDue || null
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

  // If stage changed, push to stageHistory
  if (req.body.stage && req.body.stage !== prev.stage) {
    updated.stageHistory = [
      ...(prev.stageHistory || []),
      {
        id: 'sh-' + uid(),
        stage: req.body.stage,
        movedAt: now,
        movedBy: req.body.movedBy || prev.owner,
        note: req.body.stageNote || ''
      }
    ]
    updated.stuckDays = 0
  }

  db.leads[idx] = updated
  writeDB(db)
  res.json(updated)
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

// ── SPA fallback ──────────────────────────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'))
  })
}

app.listen(PORT, () => {
  console.log(`TEC CRM server running on port ${PORT}`)
})
