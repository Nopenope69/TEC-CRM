import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { cleanSubSegment } from '../lib/subsegmentCleaner.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const DB_PATH = path.join(__dirname, '..', 'db.json')

const args = new Set(process.argv.slice(2))
const dryRun = args.has('--dry-run')
const useFile = args.has('--file') || !process.env.MONGODB_URI

async function cleanFile() {
  const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'))
  let changed = 0
  for (const lead of db.leads || []) {
    const next = cleanSubSegment(lead)
    if (next !== lead.product) {
      console.log(`  [file] ${lead.company}: "${lead.product}" -> "${next}"`)
      lead.product = next
      changed++
    }
  }
  console.log(`File summary: ${changed}/${(db.leads || []).length} leads ${dryRun ? 'would be' : ''} updated.`)
  if (!dryRun && changed > 0) {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  }
}

async function cleanMongo() {
  const { MongoClient } = await import('mongodb')
  const uri = process.env.MONGODB_URI
  const dbName = process.env.MONGODB_DB || 'tec_crm'
  const client = new MongoClient(uri)
  await client.connect()
  try {
    const col = client.db(dbName).collection('leads')
    const leads = await col.find({}, { projection: { _id: 0, id: 1, company: 1, category: 1, product: 1 } }).toArray()
    const ops = []
    for (const lead of leads) {
      const next = cleanSubSegment(lead)
      if (next !== lead.product) {
        console.log(`  [mongo] ${lead.company}: "${lead.product}" -> "${next}"`)
        ops.push({
          updateOne: {
            filter: { id: lead.id },
            update: { $set: { product: next, updatedAt: new Date().toISOString() }, $inc: { version: 1 } },
          },
        })
      }
    }
    console.log(`Mongo summary: ${ops.length}/${leads.length} leads ${dryRun ? 'would be' : ''} updated.`)
    if (!dryRun && ops.length > 0) {
      await col.bulkWrite(ops, { ordered: false })
    }
  } finally {
    await client.close()
  }
}

if (useFile) {
  await cleanFile()
} else {
  await cleanMongo()
}
