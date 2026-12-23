import fs from 'fs'
import path from 'path'

export const DEFAULT_LOSS_REASONS = [
  'Price / Budget',
  'Competitor',
  'Timing / Not Ready',
  'No Response',
  'Not a Fit',
  'Other',
]

export const DEFAULT_SUB_SEGMENTS_BY_CATEGORY = {
  ESS: [
    'Bank Branches', 'NBFC Branches', 'Mobile Service Vans', 'QSR & Restaurants',
    'Cloud Kitchens', 'Cafes, Bakeries & Desserts', 'Healthcare & Clinics',
    'Petrol Pumps / Fuel Stations', 'Pharma & Manufacturing', 'Beauty & Wellness',
    'Retail', 'Education', 'Co-Living / PG Rentals', 'Distributors & Channel Partners',
    'Ambulances & Specialty Vehicles', 'Auto Service & Industrial', 'C&I Energy',
  ],
  MHE: [
    'Logistics / 3PL & Warehousing', 'Retail Warehousing', 'Manufacturing Warehouses', 'Cold Chain & Ports',
  ],
  Mobility: [
    '2W OEM', '3W OEM', 'EV Fleets', 'Commercial EV / Bus OEM', 'EV Charging / Mobility Infra',
  ],
  VPP: [
    'DISCOMs / Utilities', 'Data Centres', 'C&I BESS Partners', 'Development & Policy Agencies',
  ],
}

export const DEFAULT_PRODUCTS_BY_CATEGORY = {
  ESS: ['FlexiPOD', 'Decoupled ESS', '3-Phase ESS'],
  Mobility: ['72V 125Ah', '72V 230Ah'],
  MHE: [],
  VPP: [],
}

export const DEFAULT_SETTINGS = {
  stages: ['Prospected', 'Outreached', 'Connected', 'Meeting Done', 'Site Audit', 'Proposal Sent', 'Negotiation', 'Pilot', 'Customer'],
  categories: ['ESS', 'Mobility', 'MHE', 'VPP'],
  owners: ['Rahul', 'Vishvender'],
  activityTypes: ['Email', 'WhatsApp', 'Call', 'LinkedIn', 'Meeting', 'Site Audit', 'Proposal', 'Follow-up', 'Internal Note'],
  lossReasons: DEFAULT_LOSS_REASONS,
  subSegmentsByCategory: DEFAULT_SUB_SEGMENTS_BY_CATEGORY,
  productsByCategory: DEFAULT_PRODUCTS_BY_CATEGORY,
  cadence: { emailFollowUpDays: 3, whatsappFollowUpDays: 3 },
  templates: [],
}

function mergeSettingsWithDefaults(raw = {}) {
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    lossReasons: raw.lossReasons || DEFAULT_LOSS_REASONS,
    subSegmentsByCategory: {
      ...DEFAULT_SUB_SEGMENTS_BY_CATEGORY,
      ...(raw.subSegmentsByCategory || {}),
    },
    productsByCategory: {
      ...DEFAULT_PRODUCTS_BY_CATEGORY,
      ...(raw.productsByCategory || {}),
    },
  }
}

function normalizeLead(l) {
  return {
    ...l,
    version: typeof l.version === 'number' && l.version > 0 ? l.version : 1,
    contacts: Array.isArray(l.contacts) ? l.contacts : [],
    activities: Array.isArray(l.activities) ? l.activities : [],
    stageHistory: Array.isArray(l.stageHistory) ? l.stageHistory : [],
  }
}

export function createStore({ mongoUri = '', mongoDbName = 'tec_crm', dbPath = '' } = {}) {
  let client = null
  let db = null
  let leadsCol = null
  let usersCol = null
  let settingsCol = null
  let mongoConnected = false
  let fileCache = { leads: [], users: [], settings: { ...DEFAULT_SETTINGS } }
  let initPromise = null

  function stripMongoId(doc) {
    if (!doc) return null
    const { _id, ...rest } = doc
    return rest
  }

  function readFileDB() {
    if (!dbPath || !fs.existsSync(dbPath)) return { leads: [], users: [], settings: { ...DEFAULT_SETTINGS } }
    const raw = JSON.parse(fs.readFileSync(dbPath, 'utf8'))
    const rawSettings = raw.settings || {}
    const users = Array.isArray(raw.users) ? raw.users : (Array.isArray(rawSettings.users) ? rawSettings.users : [])
    const { users: _ignored, ...cleanSettings } = rawSettings
    return {
      leads: (raw.leads || []).map(normalizeLead),
      users,
      settings: { ...DEFAULT_SETTINGS, ...cleanSettings, lossReasons: cleanSettings.lossReasons || DEFAULT_LOSS_REASONS },
    }
  }

  function writeFileDB(data) {
    fileCache = data
    if (!dbPath) return
    const { users, settings, leads } = data
    fs.writeFileSync(dbPath, JSON.stringify({ leads, users, settings: { ...settings, users } }, null, 2))
  }

  async function migrateOrSeedMongo() {
    const [leadCount, existingSettings] = await Promise.all([
      leadsCol.countDocuments(),
      settingsCol.findOne({ _id: 'main' }),
    ])

    if (leadCount > 0 || existingSettings) return

    // Check legacy single-document `appdata` collection first
    const appdataCol = db.collection('appdata')
    const legacy = await appdataCol.findOne({ _id: 'main' })

    let source = null
    if (legacy && (Array.isArray(legacy.leads) || legacy.settings)) {
      const legacySettings = legacy.settings || {}
      const legacyUsers = Array.isArray(legacySettings.users) ? legacySettings.users : []
      const { users: _u, ...cleanSettings } = legacySettings
      source = {
        leads: (legacy.leads || []).map(normalizeLead),
        users: legacyUsers,
        settings: { ...DEFAULT_SETTINGS, ...cleanSettings, lossReasons: cleanSettings.lossReasons || DEFAULT_LOSS_REASONS },
      }
      console.log(`Migrating ${source.leads.length} leads and ${source.users.length} users from legacy appdata`)
    } else if (dbPath && fs.existsSync(dbPath)) {
      source = readFileDB()
      console.log(`Seeding normalized MongoDB collections with ${source.leads.length} leads from db.json`)
    } else {
      source = { leads: [], users: [], settings: { ...DEFAULT_SETTINGS } }
    }

    if (source.leads.length > 0) {
      await leadsCol.bulkWrite(
        source.leads.map(l => ({
          updateOne: { filter: { id: l.id }, update: { $setOnInsert: l }, upsert: true },
        })),
        { ordered: false }
      )
    }

    if (source.users.length > 0) {
      await usersCol.bulkWrite(
        source.users.map(u => ({
          updateOne: { filter: { id: u.id }, update: { $setOnInsert: u }, upsert: true },
        })),
        { ordered: false }
      )
    }

    await settingsCol.updateOne(
      { _id: 'main' },
      { $setOnInsert: { _id: 'main', ...source.settings } },
      { upsert: true }
    )
  }

  async function ensureIndexes() {
    await Promise.all([
      leadsCol.createIndex({ id: 1 }, { unique: true }),
      leadsCol.createIndex({ owner: 1 }),
      leadsCol.createIndex({ stage: 1 }),
      leadsCol.createIndex({ nextActionDue: 1 }),
      leadsCol.createIndex({ updatedAt: -1 }),
      leadsCol.createIndex({ company: 1 }),
      usersCol.createIndex({ id: 1 }, { unique: true }),
      usersCol.createIndex({ email: 1 }, { unique: true }),
    ])
  }

  async function init() {
    if (initPromise) return initPromise
    initPromise = (async () => {
      try {
        if (mongoUri) {
          const { MongoClient } = await import('mongodb')
          client = new MongoClient(mongoUri, {
            maxPoolSize: 10,
            serverSelectionTimeoutMS: 5000,
            connectTimeoutMS: 5000,
          })
          await client.connect()
          db = client.db(mongoDbName)
          leadsCol = db.collection('leads')
          usersCol = db.collection('users')
          settingsCol = db.collection('settings')
          mongoConnected = true
          // Fast path: if already seeded, skip 8x createIndex + migration checks on every cold start
          const initialized = await settingsCol.findOne({ _id: 'main' }, { projection: { _id: 1 } })
          if (!initialized) {
            await ensureIndexes()
            await migrateOrSeedMongo()
          }
        } else {
          if (dbPath && fs.existsSync(dbPath)) {
            fileCache = readFileDB()
          } else {
            writeFileDB(fileCache)
          }
        }
      } catch (err) {
        initPromise = null
        throw err
      }
    })()
    return initPromise
  }

  async function close() {
    if (client) {
      await client.close()
      client = null
      mongoConnected = false
    }
    initPromise = null
  }

  async function health() {
    let pingOk = false
    let leadCount = fileCache.leads.length
    if (leadsCol) {
      try {
        leadCount = await leadsCol.countDocuments()
        pingOk = true
      } catch {}
    }
    return {
      ok: true,
      storage: mongoUri ? 'mongodb' : 'file',
      mongoConfigured: Boolean(mongoUri),
      mongoConnected,
      mongoReachable: pingOk,
      leadCount,
      persistent: Boolean(mongoUri) && mongoConnected,
      time: new Date().toISOString(),
    }
  }

  // ── Settings ───────────────────────────────────────────────────────────────
  async function getSettings() {
    await init()
    if (settingsCol) {
      const doc = await settingsCol.findOne({ _id: 'main' })
      const clean = stripMongoId(doc) || {}
      return mergeSettingsWithDefaults(clean)
    }
    return mergeSettingsWithDefaults(fileCache.settings)
  }

  async function updateSettings(patch) {
    await init()
    const { users: _u, _id: _id, ...safePatch } = patch
    if (settingsCol) {
      const res = await settingsCol.findOneAndUpdate(
        { _id: 'main' },
        { $set: safePatch },
        { upsert: true, returnDocument: 'after' }
      )
      const clean = stripMongoId(res) || {}
      return mergeSettingsWithDefaults(clean)
    }
    fileCache.settings = { ...fileCache.settings, ...safePatch }
    writeFileDB(fileCache)
    return getSettings()
  }

  async function addCatalogOption(catalogKey, category, value) {
    await init()
    const current = await getSettings()
    const map = { ...(current[catalogKey] || {}) }
    const existing = Array.isArray(map[category]) ? [...map[category]] : []
    if (!existing.some(x => x.toLowerCase() === value.toLowerCase())) {
      existing.push(value)
    }
    map[category] = existing
    return updateSettings({ [catalogKey]: map })
  }

  // ── Users ──────────────────────────────────────────────────────────────────
  async function listUsers() {
    await init()
    if (usersCol) {
      return usersCol.find({}, { projection: { _id: 0 } }).toArray()
    }
    return [...fileCache.users]
  }

  async function findUserByEmail(email) {
    await init()
    const clean = String(email || '').trim().toLowerCase()
    if (usersCol) {
      return usersCol.findOne({ email: clean }, { projection: { _id: 0 } })
    }
    return fileCache.users.find(u => u.email?.toLowerCase() === clean) || null
  }

  async function findUserById(id) {
    await init()
    if (usersCol) {
      return usersCol.findOne({ id }, { projection: { _id: 0 } })
    }
    return fileCache.users.find(u => u.id === id) || null
  }

  async function createUser(user) {
    await init()
    if (usersCol) {
      await usersCol.insertOne({ ...user })
      await settingsCol.updateOne({ _id: 'main' }, { $addToSet: { owners: user.name } }, { upsert: true })
      return user
    }
    fileCache.users.push(user)
    if (!fileCache.settings.owners.includes(user.name)) fileCache.settings.owners.push(user.name)
    writeFileDB(fileCache)
    return user
  }

  async function updateUser(id, patch, oldName = null) {
    await init()
    if (usersCol) {
      const updated = await usersCol.findOneAndUpdate(
        { id },
        { $set: patch },
        { returnDocument: 'after', projection: { _id: 0 } }
      )
      if (updated && patch.name && oldName && patch.name !== oldName) {
        const s = await getSettings()
        const owners = (s.owners || []).map(o => (o === oldName ? patch.name : o))
        if (!owners.includes(patch.name)) owners.push(patch.name)
        await updateSettings({ owners })
      }
      return updated
    }
    const idx = fileCache.users.findIndex(u => u.id === id)
    if (idx === -1) return null
    fileCache.users[idx] = { ...fileCache.users[idx], ...patch }
    if (patch.name && oldName && patch.name !== oldName) {
      fileCache.settings.owners = (fileCache.settings.owners || []).map(o => (o === oldName ? patch.name : o))
      if (!fileCache.settings.owners.includes(patch.name)) fileCache.settings.owners.push(patch.name)
    }
    writeFileDB(fileCache)
    return fileCache.users[idx]
  }

  async function deleteUser(id) {
    await init()
    if (usersCol) {
      const res = await usersCol.deleteOne({ id })
      return res.deletedCount > 0
    }
    const idx = fileCache.users.findIndex(u => u.id === id)
    if (idx === -1) return false
    fileCache.users.splice(idx, 1)
    writeFileDB(fileCache)
    return true
  }

  // ── Leads ──────────────────────────────────────────────────────────────────
  const TRASH_RETENTION_DAYS = 15
  const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 86400000

  async function listLeads({ owner, stage, category } = {}) {
    await init()
    if (leadsCol) {
      const q = { $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }] }
      if (owner) q.owner = owner
      if (stage) q.stage = stage
      if (category) q.category = category
      return leadsCol.find(q, { projection: { _id: 0 } }).toArray()
    }
    let leads = fileCache.leads.filter(l => !l.deletedAt)
    if (owner) leads = leads.filter(l => l.owner === owner)
    if (stage) leads = leads.filter(l => l.stage === stage)
    if (category) leads = leads.filter(l => l.category === category)
    return leads
  }

  async function listDeletedLeads() {
    await init()
    const cutoffIso = new Date(Date.now() - TRASH_RETENTION_MS).toISOString()
    const withDaysLeft = l => {
      const elapsedMs = Date.now() - new Date(l.deletedAt).getTime()
      const daysRemaining = Math.max(0, Math.ceil((TRASH_RETENTION_MS - elapsedMs) / 86400000))
      return { ...l, daysRemaining }
    }
    if (leadsCol) {
      await leadsCol.deleteMany({ deletedAt: { $type: 'string', $lt: cutoffIso } })
      const docs = await leadsCol
        .find({ deletedAt: { $type: 'string' } }, { projection: { _id: 0 } })
        .sort({ deletedAt: -1 })
        .toArray()
      return docs.map(withDaysLeft)
    }
    const before = fileCache.leads.length
    fileCache.leads = fileCache.leads.filter(l => !l.deletedAt || l.deletedAt >= cutoffIso)
    if (fileCache.leads.length !== before) writeFileDB(fileCache)
    return fileCache.leads
      .filter(l => Boolean(l.deletedAt))
      .sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt))
      .map(withDaysLeft)
  }

  async function getLead(id, { includeDeleted = false } = {}) {
    await init()
    if (leadsCol) {
      const doc = await leadsCol.findOne({ id }, { projection: { _id: 0 } })
      if (!doc) return null
      if (!includeDeleted && doc.deletedAt) return null
      return doc
    }
    const found = fileCache.leads.find(l => l.id === id) || null
    if (!found) return null
    if (!includeDeleted && found.deletedAt) return null
    return found
  }

  async function createLead(lead) {
    await init()
    const doc = normalizeLead(lead)
    if (leadsCol) {
      await leadsCol.insertOne({ ...doc })
      return doc
    }
    fileCache.leads.push(doc)
    writeFileDB(fileCache)
    return doc
  }

  async function updateLeadAtomic(id, setFields, { expectedVersion = null, pushStageHistory = null } = {}) {
    await init()
    if (leadsCol) {
      const filter = { id }
      if (expectedVersion !== null && expectedVersion !== undefined) {
        filter.version = expectedVersion
      }
      const update = { $set: setFields, $inc: { version: 1 } }
      if (pushStageHistory) {
        update.$push = { stageHistory: pushStageHistory }
      }
      const updated = await leadsCol.findOneAndUpdate(filter, update, {
        returnDocument: 'after',
        projection: { _id: 0 },
      })
      if (updated) return { lead: updated }

      const current = await leadsCol.findOne({ id }, { projection: { _id: 0 } })
      if (!current) return { notFound: true }
      return { conflict: true, current }
    }

    const idx = fileCache.leads.findIndex(l => l.id === id)
    if (idx === -1) return { notFound: true }
    const prev = fileCache.leads[idx]
    if (expectedVersion !== null && expectedVersion !== undefined && (prev.version || 1) !== expectedVersion) {
      return { conflict: true, current: prev }
    }
    const next = {
      ...prev,
      ...setFields,
      version: (prev.version || 1) + 1,
    }
    if (pushStageHistory) {
      next.stageHistory = [...(prev.stageHistory || []), pushStageHistory]
    }
    fileCache.leads[idx] = next
    writeFileDB(fileCache)
    return { lead: next }
  }

  async function softDeleteLead(id, deletedBy = '') {
    await init()
    const now = new Date().toISOString()
    if (leadsCol) {
      const updated = await leadsCol.findOneAndUpdate(
        { id },
        { $set: { deletedAt: now, deletedBy, updatedAt: now }, $inc: { version: 1 } },
        { returnDocument: 'after', projection: { _id: 0 } }
      )
      return updated || null
    }
    const idx = fileCache.leads.findIndex(l => l.id === id)
    if (idx === -1) return null
    fileCache.leads[idx] = { ...fileCache.leads[idx], deletedAt: now, deletedBy, updatedAt: now, version: (fileCache.leads[idx].version || 1) + 1 }
    writeFileDB(fileCache)
    return fileCache.leads[idx]
  }

  async function restoreLead(id) {
    await init()
    const now = new Date().toISOString()
    if (leadsCol) {
      const updated = await leadsCol.findOneAndUpdate(
        { id },
        { $unset: { deletedAt: '', deletedBy: '' }, $set: { updatedAt: now }, $inc: { version: 1 } },
        { returnDocument: 'after', projection: { _id: 0 } }
      )
      return updated || null
    }
    const idx = fileCache.leads.findIndex(l => l.id === id)
    if (idx === -1) return null
    const { deletedAt, deletedBy, ...rest } = fileCache.leads[idx]
    fileCache.leads[idx] = { ...rest, updatedAt: now, version: (rest.version || 1) + 1 }
    writeFileDB(fileCache)
    return fileCache.leads[idx]
  }

  async function deleteLead(id) {
    await init()
    if (leadsCol) {
      const res = await leadsCol.deleteOne({ id })
      return res.deletedCount > 0
    }
    const idx = fileCache.leads.findIndex(l => l.id === id)
    if (idx === -1) return false
    fileCache.leads.splice(idx, 1)
    writeFileDB(fileCache)
    return true
  }

  // ── Contacts (atomic) ──────────────────────────────────────────────────────
  async function addContact(leadId, contact) {
    await init()
    const now = new Date().toISOString()
    if (leadsCol) {
      if (contact.isPrimary) {
        await leadsCol.updateOne({ id: leadId }, { $set: { 'contacts.$[].isPrimary': false } })
      }
      const updated = await leadsCol.findOneAndUpdate(
        { id: leadId },
        { $push: { contacts: contact }, $set: { updatedAt: now }, $inc: { version: 1 } },
        { returnDocument: 'after', projection: { _id: 0 } }
      )
      return updated ? contact : null
    }
    const lead = fileCache.leads.find(l => l.id === leadId)
    if (!lead) return null
    if (contact.isPrimary) lead.contacts.forEach(c => (c.isPrimary = false))
    lead.contacts.push(contact)
    lead.updatedAt = now
    lead.version = (lead.version || 1) + 1
    writeFileDB(fileCache)
    return contact
  }

  async function updateContact(leadId, contactId, patch) {
    await init()
    const now = new Date().toISOString()
    if (leadsCol) {
      if (patch.isPrimary) {
        await leadsCol.updateOne({ id: leadId }, { $set: { 'contacts.$[].isPrimary': false } })
      }
      const setObj = { updatedAt: now }
      for (const [k, v] of Object.entries(patch)) {
        if (k !== 'id') setObj[`contacts.$.${k}`] = v
      }
      const updated = await leadsCol.findOneAndUpdate(
        { id: leadId, 'contacts.id': contactId },
        { $set: setObj, $inc: { version: 1 } },
        { returnDocument: 'after', projection: { _id: 0 } }
      )
      return updated?.contacts?.find(c => c.id === contactId) || null
    }
    const lead = fileCache.leads.find(l => l.id === leadId)
    if (!lead) return null
    const contact = lead.contacts.find(c => c.id === contactId)
    if (!contact) return null
    if (patch.isPrimary) lead.contacts.forEach(c => (c.isPrimary = false))
    Object.assign(contact, patch)
    lead.updatedAt = now
    lead.version = (lead.version || 1) + 1
    writeFileDB(fileCache)
    return contact
  }

  async function deleteContact(leadId, contactId) {
    await init()
    const now = new Date().toISOString()
    if (leadsCol) {
      const updated = await leadsCol.findOneAndUpdate(
        { id: leadId },
        { $pull: { contacts: { id: contactId } }, $set: { updatedAt: now }, $inc: { version: 1 } },
        { returnDocument: 'after', projection: { _id: 0 } }
      )
      return Boolean(updated)
    }
    const lead = fileCache.leads.find(l => l.id === leadId)
    if (!lead) return false
    lead.contacts = lead.contacts.filter(c => c.id !== contactId)
    lead.updatedAt = now
    lead.version = (lead.version || 1) + 1
    writeFileDB(fileCache)
    return true
  }

  // ── Activities (atomic) ────────────────────────────────────────────────────
  async function addActivity(leadId, activity) {
    await init()
    const now = new Date().toISOString()
    if (leadsCol) {
      const updated = await leadsCol.findOneAndUpdate(
        { id: leadId },
        { $push: { activities: activity }, $set: { updatedAt: now }, $inc: { version: 1 } },
        { returnDocument: 'after', projection: { _id: 0 } }
      )
      return updated ? activity : null
    }
    const lead = fileCache.leads.find(l => l.id === leadId)
    if (!lead) return null
    lead.activities.push(activity)
    lead.updatedAt = now
    lead.version = (lead.version || 1) + 1
    writeFileDB(fileCache)
    return activity
  }

  async function deleteActivity(leadId, activityId) {
    await init()
    const now = new Date().toISOString()
    if (leadsCol) {
      const updated = await leadsCol.findOneAndUpdate(
        { id: leadId },
        { $pull: { activities: { id: activityId } }, $set: { updatedAt: now }, $inc: { version: 1 } },
        { returnDocument: 'after', projection: { _id: 0 } }
      )
      return Boolean(updated)
    }
    const lead = fileCache.leads.find(l => l.id === leadId)
    if (!lead) return false
    lead.activities = lead.activities.filter(a => a.id !== activityId)
    lead.updatedAt = now
    lead.version = (lead.version || 1) + 1
    writeFileDB(fileCache)
    return true
  }

  // ── Bulk replace for importers (update existing by id, insert new) ─────────
  async function saveLeadsBulk(updatedLeads = [], newLeads = []) {
    await init()
    if (leadsCol) {
      const ops = []
      for (const l of updatedLeads) {
        const doc = normalizeLead(l)
        doc.version = (doc.version || 1) + 1
        ops.push({ replaceOne: { filter: { id: doc.id }, replacement: doc } })
      }
      for (const l of newLeads) {
        ops.push({ insertOne: { document: normalizeLead(l) } })
      }
      if (ops.length > 0) await leadsCol.bulkWrite(ops, { ordered: false })
      return
    }
    for (const l of updatedLeads) {
      const idx = fileCache.leads.findIndex(x => x.id === l.id)
      if (idx !== -1) fileCache.leads[idx] = { ...normalizeLead(l), version: (l.version || 1) + 1 }
    }
    for (const l of newLeads) {
      fileCache.leads.push(normalizeLead(l))
    }
    writeFileDB(fileCache)
  }

  return {
    init,
    close,
    health,
    getSettings,
    updateSettings,
    addCatalogOption,
    listUsers,
    findUserByEmail,
    findUserById,
    createUser,
    updateUser,
    deleteUser,
    TRASH_RETENTION_DAYS,
    listLeads,
    listDeletedLeads,
    getLead,
    createLead,
    updateLeadAtomic,
    softDeleteLead,
    restoreLead,
    deleteLead,
    addContact,
    updateContact,
    deleteContact,
    addActivity,
    deleteActivity,
    saveLeadsBulk,
  }
}
