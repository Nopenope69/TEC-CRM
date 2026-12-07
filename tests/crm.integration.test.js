import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import { createApp } from '../server.js'

let mongod
let mongoUri

beforeAll(async () => {
  mongod = await MongoMemoryServer.create()
  mongoUri = mongod.getUri()
}, 60000)

afterAll(async () => {
  if (mongod) await mongod.stop()
})

describe('TEC-CRM Normalized MongoDB, Concurrency, Validation & Auth', () => {
  it('migrates legacy appdata (_id: "main") idempotently into normalized collections', async () => {
    const dbName = 'tec_migration_test'
    const client = new MongoClient(mongoUri)
    await client.connect()
    await client.db(dbName).collection('appdata').insertOne({
      _id: 'main',
      leads: [
        {
          id: 'lead-legacy-1',
          company: 'Legacy Solar Co',
          stage: 'Prospected',
          owner: 'Vishvender',
          contacts: [],
          activities: [],
          stageHistory: [],
        },
      ],
      settings: {
        stages: ['Prospected', 'Customer'],
        owners: ['Vishvender'],
        categories: ['ESS'],
        activityTypes: ['Call'],
      },
    })
    await client.close()

    const app = createApp({ mongoUri, mongoDbName: dbName, dbPath: '', passcode: 'secret123', disableStatic: true })
    await app.store.init()
    // Re-running init should be a safe no-op
    await app.store.init()

    const health = await request(app).get('/api/health')
    expect(health.status).toBe(200)
    expect(health.body.mongoConnected).toBe(true)
    expect(health.body.leadCount).toBe(1)

    const leads = await app.store.listLeads()
    expect(leads).toHaveLength(1)
    expect(leads[0].company).toBe('Legacy Solar Co')
    expect(leads[0].version).toBe(1)

    await app.store.close()
  })

  it('enforces auth, role boundaries, Zod validation, atomic activities, and 409 optimistic concurrency', async () => {
    const dbName = 'tec_core_test'
    const app = createApp({ mongoUri, mongoDbName: dbName, dbPath: '', passcode: 'secret123', disableStatic: true })

    // 1. Unauthenticated access blocked; public intake allowed
    const unauth = await request(app).get('/api/leads')
    expect(unauth.status).toBe(401)

    const intake = await request(app)
      .post('/api/intake')
      .send({ company: 'Inbound Corp', contactName: 'Asha', category: 'ESS' })
    expect(intake.status).toBe(201)

    // 2. Bootstrap first Admin (Vishvender)
    const bootRes = await request(app)
      .post('/api/auth/bootstrap')
      .send({ name: 'Vishvender', email: 'vishvender@tec.in', password: 'adminpass', passcode: 'secret123' })
    expect(bootRes.status).toBe(201)
    const adminCookie = bootRes.headers['set-cookie']

    // 3. Admin creates a member (Ruchit)
    const createMember = await request(app)
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({ name: 'Ruchit', email: 'ruchit@tec.in', password: 'memberpass', role: 'member' })
    expect(createMember.status).toBe(201)

    // Ruchit signs in
    const memberLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ruchit@tec.in', password: 'memberpass' })
    expect(memberLogin.status).toBe(200)
    const memberCookie = memberLogin.headers['set-cookie']

    // 4. Role boundaries: member cannot edit settings or add users
    const memberSettings = await request(app)
      .put('/api/settings')
      .set('Cookie', memberCookie)
      .send({ owners: ['Ruchit'] })
    expect(memberSettings.status).toBe(403)

    const memberAddUser = await request(app)
      .post('/api/users')
      .set('Cookie', memberCookie)
      .send({ name: 'Rogue', email: 'rogue@tec.in', password: 'password123', role: 'admin' })
    expect(memberAddUser.status).toBe(403)

    // 5. Zod validation rejects malformed lead
    const badLead = await request(app)
      .post('/api/leads')
      .set('Cookie', adminCookie)
      .send({ company: '' })
    expect(badLead.status).toBe(400)

    // 6. Create a lead owned by Vishvender
    const leadRes = await request(app)
      .post('/api/leads')
      .set('Cookie', adminCookie)
      .send({ company: 'Ather Energy', category: 'Mobility', owner: 'Vishvender', expectedVolume: 100, unitPrice: 5000 })
    expect(leadRes.status).toBe(201)
    const lead = leadRes.body
    expect(lead.version).toBe(1)
    expect(lead.dealValue).toBe(500000)

    // Member cannot delete Vishvender's lead
    const memberDel = await request(app)
      .delete(`/api/leads/${lead.id}`)
      .set('Cookie', memberCookie)
    expect(memberDel.status).toBe(403)

    // 7. Concurrent atomic activity logging — both must persist (zero lost writes)
    const [act1, act2] = await Promise.all([
      request(app).post(`/api/leads/${lead.id}/activities`).set('Cookie', adminCookie).send({ type: 'Call', note: 'Call 1' }),
      request(app).post(`/api/leads/${lead.id}/activities`).set('Cookie', memberCookie).send({ type: 'Email', note: 'Email 2' }),
    ])
    expect(act1.status).toBe(201)
    expect(act2.status).toBe(201)

    const afterActs = await request(app).get(`/api/leads/${lead.id}`).set('Cookie', adminCookie)
    expect(afterActs.body.activities).toHaveLength(2)
    const currentVersion = afterActs.body.version

    // 8. Optimistic concurrency: two parallel updates with same version -> one 200, one 409
    const [u1, u2] = await Promise.all([
      request(app).put(`/api/leads/${lead.id}`).set('Cookie', adminCookie).send({ version: currentVersion, nextAction: 'Send quote' }),
      request(app).put(`/api/leads/${lead.id}`).set('Cookie', memberCookie).send({ version: currentVersion, nextAction: 'Schedule call' }),
    ])
    const statuses = [u1.status, u2.status].sort()
    expect(statuses).toEqual([200, 409])

    await app.store.close()
  })
})
