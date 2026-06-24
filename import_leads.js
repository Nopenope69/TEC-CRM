import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_PATH = path.join(__dirname, 'db.json')

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }

function makeStageHistory(stage, owner, note = '') {
  // Build a plausible history based on current stage
  const stagesOrder = ['Prospected','Outreached','Connected','Meeting Done','Site Audit','Proposal Sent','Negotiation','Pilot','Customer']
  const idx = stagesOrder.indexOf(stage)
  const history = []
  const now = new Date()
  for (let i = 0; i <= (idx === -1 ? 0 : idx); i++) {
    const daysBack = (idx - i) * 7
    const date = new Date(now - daysBack * 24 * 60 * 60 * 1000)
    history.push({
      id: 'sh-' + uid(),
      stage: stagesOrder[i] || stage,
      movedAt: date.toISOString(),
      movedBy: owner,
      note: i === (idx === -1 ? 0 : idx) ? note : ''
    })
  }
  return history
}

function lead(company, category, product, stage, owner, industry, notes, nextAction, priority = 'medium', contacts = []) {
  const now = new Date().toISOString()
  return {
    id: 'lead-' + uid(),
    company,
    website: '',
    industry,
    size: '',
    category,
    product,
    stage,
    owner,
    source: 'manual',
    priority,
    notes,
    stuckDays: 0,
    createdAt: now,
    updatedAt: now,
    stageHistory: makeStageHistory(stage, owner, ''),
    contacts: contacts.map(c => ({ id: 'c-' + uid(), name: c.name || '', title: c.title || '', email: c.email || '', phone: c.phone || '', whatsapp: c.phone || '', linkedin: '', isPrimary: true, ...c })),
    activities: [],
    nextAction: nextAction || '',
    nextActionDue: null
  }
}

// ── LEADS FROM SPREADSHEET ───────────────────────────────────────────────────

const leads = [

  // ── ESS: Automotive / Mobile Service Vans ────────────────────────────────
  lead('Maruti Suzuki', 'ESS', 'Mobile Service Van Battery (FlexiPOD)', 'Customer', 'Rahul', 'Automotive',
    'Scale to 500 units FY26–27. ARR at scale ₹11 Cr. Market size 2000 vans - ₹44 Cr.',
    'Increase battery size for 1st gen deployed products (1MWh visibility only by upgrading smaller units)', 'high'),

  lead('Mahindra & Mahindra', 'ESS', 'Mobile Service Van Battery (FlexiPOD)', 'Customer', 'Rahul', 'Automotive',
    'Scale to 500 units FY26–27. ARR at scale ₹9 Cr. Market size 1000 vans - ₹22 Cr.',
    'Plan FY27 fleet rollout', 'high'),

  lead('Montra Electric', 'ESS', 'Mobile Service Van Battery (FlexiPOD)', 'Customer', 'Rahul', 'Automotive',
    'Scale to 300 units FY26–27. Market size 1000 vans - ₹22 Cr.',
    'Scale deployment plan', 'high'),

  lead('TVS Motor', 'ESS', 'Mobile Service Van Battery (FlexiPOD)', 'Pilot', 'Rahul', 'Automotive',
    'Demo done. Field pilot to be planned. Market size 2200 MY TVS locations - ₹50 Cr.',
    'Next steps discussion after pilot', 'high'),

  lead('MG Motor', 'ESS', 'Mobile Service Van Battery (FlexiPOD)', 'Connected', 'Polli', 'Automotive',
    'Working on second life of batteries for service vans & dealer site backup.',
    'Pilot planned — schedule date', 'medium'),

  lead('Tata Motors', 'ESS', 'Mobile Service Van Battery (FlexiPOD)', 'Connected', 'Polli', 'Automotive',
    'EV service van deployment. Market size 3000+ vans - ₹60 Cr.',
    'Pilot planned — schedule date', 'high'),

  lead('Euler Motors', 'ESS', 'Mobile Service Van Battery (FlexiPOD)', 'Outreached', 'Polli', 'Automotive',
    'AMC enrolled customers, 90 min service via mobile van. Initial discussions via Ajay\'s friend.',
    'Warm intro via Ajay — follow up', 'medium'),

  lead('Kia India', 'ESS', 'Mobile Service Van Battery (FlexiPOD)', 'Outreached', 'Polli', 'Automotive',
    'Currently do not operate mobile service vans but has fleet of roadside assistance vehicles.',
    'Direct reach out — Lico India lead is dead', 'medium'),

  // ── ESS: Healthcare ───────────────────────────────────────────────────────
  lead('Clove Dental', 'ESS', 'FlexiPOD (Dental Clinic Backup)', 'Customer', 'Polli', 'Healthcare',
    'Empanelled. Looking to work alongside for 100% attach rate across all new outlets. Pricing locked in.',
    'Expand to 60+ units immediately in JAS', 'high'),

  lead('Ampro Dental (Distributor)', 'ESS', 'FlexiPOD (Dental Distributor)', 'Customer', 'Polli', 'Healthcare',
    '1 distributor appointed. Successful paid deployments done at 2 most premium dental chains. Market: 60000+ clinics - ₹1500 Cr.',
    'Scale distributor channel', 'high'),

  lead('Apollo Dental', 'ESS', 'FlexiPOD (Dental Clinic Backup)', 'Pilot', 'Polli', 'Healthcare',
    'Under discussion. Market size 200 clinics - ₹4.4 Cr.',
    'Discuss pilot terms and timeline', 'high'),

  lead('Redcliffe Labs', 'ESS', 'FlexiPOD (Lab/Collection Centre Backup)', 'Outreached', 'Polli', 'Healthcare',
    'Market size: 2000+ collection centres & 80+ labs - ₹50 Cr.',
    'Initial outreach — schedule intro call', 'medium'),

  lead('Spencers (Ambulance)', 'ESS', 'FlexiPOD (Ambulance Manufacturer)', 'Pilot', 'Polli', 'Healthcare',
    'Deploys 300+ ambulances yearly, 2000+ deployed to date. Through Ampro Dental channel.',
    'Through Ampro — coordinate P2 pilot', 'high'),

  lead('Lenskart', 'ESS', 'FlexiPOD (Eye Clinic Backup)', 'Outreached', 'Polli', 'Retail',
    'COCO based ops. Market size 2000+ stores (70% standalone) + 600 new stores to be added.',
    'Initial outreach — find right POC', 'medium'),

  // ── ESS: QSR / F&B ────────────────────────────────────────────────────────
  lead('Burger Singh', 'ESS', 'FlexiPOD (QSR Restaurant)', 'Customer', 'Polli', 'QSR / F&B',
    'Empanelled. Looking to work alongside for 100% attach rate across all new outlets. One unit deployed successfully.',
    'Expand to 60+ units immediately in JAS', 'high'),

  lead('Wow Momo', 'ESS', 'FlexiPOD (QSR Restaurant)', 'Meeting Done', 'Polli', 'QSR / F&B',
    'Market size 800+ outlets (mix standalone & malls). Discussion held with expansion team.',
    'Pilot to be planned after meeting', 'high'),

  lead('Rebel Foods', 'ESS', 'FlexiPOD (Cloud Kitchen)', 'Connected', 'Polli', 'QSR / F&B',
    'Market size 450+ multi-brand cloud kitchens - ₹11 Cr. Discussion with ops team done.',
    'Field visit to be done', 'high'),

  lead('EatClub', 'ESS', 'FlexiPOD (Cloud Kitchen)', 'Connected', 'Polli', 'QSR / F&B',
    'Market size 300+ multi-brand cloud kitchens - ₹9 Cr. Discussion with ops team done.',
    'Field visit to be done', 'high'),

  lead('CureFoods (EatFit)', 'ESS', 'FlexiPOD (Cloud Kitchen)', 'Outreached', 'Polli', 'QSR / F&B',
    'Market size 300+ cloud kitchens, 150+ restaurants - ₹11 Cr.',
    'Draft and send outreach email', 'medium'),

  lead('LaPinos Pizza', 'ESS', 'FlexiPOD (QSR Restaurant)', 'Connected', 'Polli', 'QSR / F&B',
    'Market size 600+ outlets (80% standalone stores ~500 outlets) - ₹11 Cr. Discussed with founder.',
    'Pilot to be planned', 'high'),

  lead('BlueTokai Coffee', 'ESS', 'FlexiPOD (Coffee Chain)', 'Connected', 'Polli', 'QSR / F&B',
    'Market size 100+ stores (80 standalone) - ₹1.8 Cr. Discussed with founder.',
    'Pilot to be planned', 'medium'),

  lead('Chaayos', 'ESS', 'FlexiPOD (Tea Chain)', 'Connected', 'Polli', 'QSR / F&B',
    '200+ locations. 12kVA 25kWh is a direct fit. Discussed with founder.',
    'Pilot to be planned', 'high'),

  lead('Subway India', 'ESS', 'FlexiPOD (QSR Restaurant)', 'Connected', 'Polli', 'QSR / F&B',
    '1000+ outlets. Pinged procurement head Twazo — said he will review and get back.',
    'Follow up with Twazo on proposal review', 'high'),

  lead('Haldirams', 'ESS', 'FlexiPOD (QSR Restaurant)', 'Connected', 'Polli', 'QSR / F&B',
    '80 COCO outlets, load is 50kVA+. High value per unit.',
    'Schedule meeting with ops team', 'high'),

  lead('Barbeque Nation', 'ESS', 'FlexiPOD (Casual Dining)', 'Connected', 'Polli', 'QSR / F&B',
    '200 outlets. Single phase + kitchen backup positioning.',
    'Pilot to be planned', 'medium'),

  lead('Theobroma', 'ESS', 'FlexiPOD (Bakery Café)', 'Connected', 'Polli', 'QSR / F&B',
    '200 outlets. Discussed with founder.',
    'Pilot to be planned', 'medium'),

  lead('Monginis', 'ESS', 'FlexiPOD (Bakery QSR)', 'Connected', 'Polli', 'QSR / F&B',
    '700+ stores. Discussed with founder.',
    'Pilot to be planned', 'medium'),

  lead('Belgian Waffle & Co', 'ESS', 'FlexiPOD (Dessert Chain)', 'Connected', 'Polli', 'QSR / F&B',
    '700+ stores. Discussed with founder.',
    'Pilot to be planned', 'medium'),

  lead('Keventers', 'ESS', 'FlexiPOD (Beverage Chain)', 'Connected', 'Polli', 'QSR / F&B',
    '200+ stores. Discussed with founder.',
    'Pilot to be planned', 'medium'),

  lead('Salad Days', 'ESS', 'FlexiPOD (Cloud Kitchen)', 'Connected', 'Polli', 'QSR / F&B',
    '30+ cloud kitchens - ₹0.66 Cr. Discussed with founder.',
    'Pilot to be planned', 'low'),

  lead('Taco Bell India', 'ESS', 'FlexiPOD (QSR Restaurant)', 'Connected', 'Polli', 'QSR / F&B',
    'Messaged CEO on LinkedIn 26-Aug. Connected to head of projects. Proposal shared over email.',
    'Follow up on proposal', 'medium'),

  // ── ESS: Petrol Pumps ─────────────────────────────────────────────────────
  lead('HPCL', 'ESS', 'FlexiPOD (Petrol Pump DG + UPS)', 'Site Audit', 'Rahul', 'Petrol Pumps',
    'Got in touch with retail engineering team. Proposal to be shared. Getting empanelled as approved product by Central Ops team. Market size 24000 outlets - ₹744 Cr.',
    'Pilot → getting empanelled as approved product', 'high'),

  lead('BPCL', 'ESS', 'FlexiPOD (Petrol Pump DG + UPS)', 'Outreached', 'Rahul', 'Petrol Pumps',
    'Got in touch with retail engineering team. Market size 24000 outlets - ₹744 Cr.',
    'Follow up with retail engineering team', 'high'),

  lead('IOCL', 'ESS', 'FlexiPOD (Petrol Pump DG + UPS)', 'Outreached', 'Rahul', 'Petrol Pumps',
    'Market size 41000 outlets - ₹1271 Cr.',
    'Reach out to retail engineering team', 'high'),

  // ── ESS: Retail / Beauty / Education ──────────────────────────────────────
  lead('Max Fashion India', 'ESS', 'FlexiPOD (Retail)', 'Prospected', 'Polli', 'Retail',
    '500+ stores. Load in range of 35-50kVA.',
    'Identify POC and reach out', 'medium'),

  lead('Lakme Salon', 'ESS', 'FlexiPOD (Beauty & Wellness)', 'Prospected', 'Polli', 'Beauty & Wellness',
    '450+ salons, 10-15kVA load.',
    'Identify POC and reach out', 'medium'),

  lead('VLCC', 'ESS', 'FlexiPOD (Beauty & Wellness)', 'Prospected', 'Polli', 'Beauty & Wellness',
    '220+ salons, 20kVA load.',
    'Identify POC and reach out', 'medium'),

  lead('Physics Wallah', 'ESS', 'FlexiPOD (Education)', 'Prospected', 'Polli', 'Education',
    '350+ offline centres.',
    'Identify POC and reach out', 'medium'),

  lead('RentOK (RushGro PGs)', 'ESS', 'FlexiPOD (PG Rentals)', 'Pilot', 'Polli', 'Co-living / PG',
    '82k+ people staying at their PGs. Paid pilot with 5 units at a single site. Call held with founder.',
    'Pilot site to be confirmed — follow up founder', 'high'),

  // ── ESS: Ice Cream ────────────────────────────────────────────────────────
  lead('Hocco Ice Cream', 'ESS', 'FlexiPOD (Ice Cream Parlour)', 'Prospected', 'Polli', 'Ice Cream / F&B',
    '150 outlets. Playbook: pilot at largest player → get empanelled.',
    'Reach out and pitch pilot', 'medium'),

  lead('Naturals Ice Cream', 'ESS', 'FlexiPOD (Ice Cream Parlour)', 'Prospected', 'Polli', 'Ice Cream / F&B',
    '170+ outlets.',
    'Reach out and pitch pilot', 'medium'),

  lead('Baskin Robbins India', 'ESS', 'FlexiPOD (Ice Cream Parlour)', 'Prospected', 'Polli', 'Ice Cream / F&B',
    '1000+ stores, 5-10kVA load profile.',
    'Reach out — large market size', 'high'),

  // ── VPP ───────────────────────────────────────────────────────────────────
  lead('Tata Power Mumbai', 'VPP', 'Demand Response / VPP', 'Pilot', 'Rahul', 'DISCOM',
    'Proposal submitted. Expecting paid pilot in May/June. Market size 10k locations - ₹230 Cr. May not be direct sale but more of aggregation model.',
    'Confirm paid pilot timeline', 'high'),

  lead('Nxtra by Airtel', 'VPP', 'VPP / BESS for Data Centres', 'Meeting Done', 'Polli', 'Telecom / Data Centre',
    'Exploration as to how TEC with VPP or BESS can support their data centre operations. POC: Priyam Handa.',
    'Follow up with Priyam on VPP proposal', 'high',
    [{ name: 'Priyam Handa', title: 'Business Development', email: '', phone: '' }]),

  lead('Volt Seal', 'VPP', 'VPP Integration with C&I BESS', 'Connected', 'Polli', 'Energy / BESS',
    'VPP integration with their C&I BESS. POC: Garima Raj.',
    'Follow up on integration proposal', 'medium',
    [{ name: 'Garima Raj', title: '', email: '', phone: '8130474343' }]),

  lead('GIZ GmbH', 'VPP', 'VPP', 'Connected', 'Polli', 'Development / NGO',
    'International development organization interested in VPP. POC: Bernard Max Voelcker.',
    'Follow up on VPP scope discussion', 'medium',
    [{ name: 'Bernard Max Voelcker', title: '', email: 'Bernhard.voelcker@giz.de', phone: '8448831668' }]),

  lead('PVVNL', 'VPP', 'Demand Flexibility / VPP', 'Outreached', 'Rahul', 'DISCOM',
    'Proposal under discussion for demand flexibility.',
    'Follow up on proposal', 'medium'),

  lead('GUVNL', 'VPP', 'Distributed Storage Aggregation / VPP', 'Outreached', 'Rahul', 'DISCOM',
    'Proposal under discussion for distributed storage aggregation via VPP.',
    'Follow up on proposal', 'medium'),

  // ── MOBILITY: 2W / 3W OEM ────────────────────────────────────────────────
  lead('Motovolt', 'Mobility', '2.7 kWh Battery Pack (2W)', 'Pilot', 'Rahul', '2W EV OEM',
    'Homologation completed. Dominos pilot to be scheduled. Certification complete. Commercials and deployment plan to be done.',
    'Schedule Dominos pilot. Discuss 3-year BaaS with Tushar.',
    'high',
    [{ name: 'Tushar Chaudhary', title: 'MD', email: '', phone: '' }]),

  lead('Konwert', 'Mobility', '9.6 kWh Battery Pack (3W)', 'Pilot', 'Rahul', '3W EV OEM',
    'Pilot completed. 2 batteries sent to Sri Lanka. Volumes visibility expected next month. Pre-homologation to start.',
    'Track volumes from Sri Lanka pilot. PO expected.',
    'high',
    [{ name: 'Nickendra', title: 'CEO', email: '', phone: '' }]),

  lead('DSR Mobility', 'Mobility', '9.6 kWh Battery Pack (3W)', 'Pilot', 'Rahul', '3W EV OEM',
    'Pilot underway in cargo vehicle. Pricing negotiations at ₹84k. Bolt charger installed at DSR plant. Business dependent on Konwert certification.',
    'Finalise pricing and communicate cell price increase. Check charger evaluation.',
    'high',
    [{ name: 'Rakesh Sharma', title: 'Director', email: '', phone: '' }]),

  lead('Atul Auto', 'Mobility', 'Custom Battery Pack (3W L3 & L5)', 'Outreached', 'Polli', '3W EV OEM',
    'Planning F2F with MD. Ahmedabad visit planned April. Email and product brochures sent.',
    'F2F with MD — Ahmedabad visit',
    'medium',
    [{ name: 'Jai Prakash Chaurasia', title: 'Plant Head', email: '', phone: '' }]),

  lead('Bgauss', 'Mobility', '2W Battery Pack (N/A)', 'Outreached', 'Rahul', '2W EV OEM',
    'Warm lead. Email and product brochures sent.',
    'Follow up — schedule call', 'medium'),

  lead('Piaggio', 'Mobility', 'Custom Battery Pack (3W)', 'Outreached', 'Polli', '3W EV OEM',
    'Cold lead. Email and product brochures sent.',
    'Follow up email',
    'medium',
    [{ name: 'Ajay Kumar Bajpai', title: '', email: '', phone: '' }]),

  lead('Royal Enfield', 'Mobility', 'BMS (2W)', 'Outreached', 'Rahul', '2W EV OEM',
    'Cold lead. Email and product brochures sent. Contacts: Thanigaivel, Harish.',
    'Follow up — request meeting', 'medium'),

  lead('Lohia Auto', 'Mobility', '48V Battery Pack (3W)', 'Outreached', 'Polli', '3W EV OEM',
    'Warm lead. Email and product brochures sent.',
    'Follow up — schedule call', 'medium'),

  lead('Hala Mobility', 'Mobility', '2.7 kWh Battery Pack (Fleet)', 'Prospected', 'Rahul', 'Fleet Operator',
    'Cold. Not connected yet. Hyderabad potential visit.',
    'Identify POC and reach out', 'low'),

  lead('Astro Motors', 'Mobility', 'Custom Battery Pack (3W)', 'Outreached', 'Rahul', '3W EV OEM',
    'Warm lead. Email and product brochures sent.',
    'Follow up — schedule call', 'medium'),

  lead('Vorc Motors', 'Mobility', 'Custom Battery Pack (3W)', 'Connected', 'Polli', '3W EV OEM',
    'NDA pending/done. Good engagement.',
    'Finalise NDA and share proposal',
    'medium',
    [{ name: 'Rajmohan Selvaraj', title: '', email: '', phone: '' }]),

  lead('OLS', 'Mobility', 'FlexiPOD', 'Customer', 'Rahul', 'Other',
    'Business won. Deployed.',
    'Account management and scale', 'high'),

  lead('OBSS', 'Mobility', 'FlexiPOD', 'Customer', 'Rahul', 'Other',
    'Business won. Deployed.',
    'Account management and scale', 'high'),

  lead('ATS Elgi', 'ESS', 'FlexiPOD 1285', 'Connected', 'Rahul', 'Industrial / Auto Service',
    'NDA done. FlexiPOD for auto service centres. Market size 2200 locations - ₹50 Cr.',
    'Share proposal after NDA signing', 'high'),

  lead('Nexilon', 'ESS', 'FlexiPOD', 'Connected', 'Rahul', 'Energy',
    'NDA done. Warm lead.',
    'Share proposal after NDA signing', 'medium'),

  lead('JBM Auto', 'Mobility', 'Custom Battery Pack', 'Outreached', 'Polli', 'EV OEM / Bus',
    'Cold. Email and product brochures sent.',
    'Follow up — schedule call',
    'medium',
    [{ name: 'Arun Kapur', title: '', email: '', phone: '' }]),

  lead('L&T EV', 'Mobility', 'Custom Battery Pack', 'Outreached', 'Rahul', 'Industrial / EV',
    'Warm. Email and product brochures sent.',
    'Follow up — schedule call', 'medium'),

  lead('Honda 2 Wheelers (HMSI)', 'Mobility', '2.7 kWh Battery Pack (2W)', 'Prospected', 'Rahul', '2W EV OEM',
    'Cold. Not connected yet.',
    'Identify POC and reach out', 'medium'),

  lead('Universal Power Systems', 'ESS', 'FlexiPOD (Distributor)', 'Outreached', 'Polli', 'ESS Distributor',
    'Warm. Email and product brochures sent. Potential ESS distribution partner.',
    'Follow up — scope distributor opportunity', 'medium'),

  // ── NEW LEADS: BANKS / NBFCs (100+ branches, ESS DG/UPS replacement) ──────
  lead('State Bank of India', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Polli', 'Banking',
    '22,000+ branches pan India. Every branch runs a DG set / UPS — massive replacement opportunity. Central procurement via corporate office.',
    'Identify central procurement POC via RFP/tender route', 'high'),

  lead('HDFC Bank', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Polli', 'Banking',
    '8,000+ branches pan India. ESG committed — strong alignment with battery backup replacement.',
    'Reach out to head of facilities / sustainability', 'high'),

  lead('ICICI Bank', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Polli', 'Banking',
    '6,000+ branches pan India. Energy cost reduction is a key ops priority.',
    'Reach out to facilities / green ops team', 'high'),

  lead('Axis Bank', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Polli', 'Banking',
    '5,000+ branches pan India.',
    'Reach out to facilities head', 'medium'),

  lead('Punjab National Bank', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Rahul', 'Banking',
    '10,000+ branches pan India. PSU bank — tender/RFP procurement route.',
    'Research tender portal for energy backup tenders', 'medium'),

  lead('Bank of Baroda', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Rahul', 'Banking',
    '5,400+ branches pan India. PSU bank.',
    'Research tender portal for energy backup tenders', 'medium'),

  lead('Canara Bank', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Rahul', 'Banking',
    '10,000+ branches pan India. PSU bank.',
    'Research tender portal for energy backup tenders', 'medium'),

  lead('Union Bank of India', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Rahul', 'Banking',
    '8,700+ branches pan India. PSU bank.',
    'Research tender portal for energy backup tenders', 'medium'),

  lead('Kotak Mahindra Bank', 'ESS', 'FlexiPOD (Bank Branch DG Replacement)', 'Prospected', 'Polli', 'Banking',
    '2,000+ branches pan India. Private bank — faster procurement cycle.',
    'Reach out to facilities head', 'medium'),

  lead('Bajaj Finance', 'ESS', 'FlexiPOD (NBFC Branch Backup)', 'Prospected', 'Polli', 'NBFC',
    '3,000+ branches, 50M+ customers. Strong ESG commitment. Fast-growing NBFC infrastructure.',
    'Reach out to facilities / infra head', 'high'),

  lead('Shriram Finance', 'ESS', 'FlexiPOD (NBFC Branch Backup)', 'Prospected', 'Polli', 'NBFC',
    '2,500+ branches across India. Strong rural and semi-urban presence — high power outage areas = high ESS value.',
    'Reach out to facilities / operations head', 'high'),

  lead('HDB Financial Services', 'ESS', 'FlexiPOD (NBFC Branch Backup)', 'Prospected', 'Rahul', 'NBFC',
    '1,600+ branches in 27 states. HDFC Bank subsidiary.',
    'Reach out via HDFC Bank channel — same facilities team likely', 'medium'),

  lead('Cholamandalam Finance', 'ESS', 'FlexiPOD (NBFC Branch Backup)', 'Prospected', 'Rahul', 'NBFC',
    '1,600+ branches pan India. Murugappa Group. Strong South India presence.',
    'Reach out to infra / facilities head', 'medium'),

  lead('Piramal Capital & Housing Finance', 'ESS', 'FlexiPOD (NBFC Branch Backup)', 'Prospected', 'Polli', 'NBFC',
    '300+ branches. Piramal Group — ESG focus.',
    'Reach out to facilities head', 'medium'),

  // ── NEW LEADS: MHE (50+ warehouses) ──────────────────────────────────────
  lead('Delhivery', 'MHE', 'Forklift / MHE Battery Systems', 'Prospected', 'Rahul', 'Logistics / 3PL',
    '150+ fulfillment centres, 18,000+ pin codes. One of India\'s largest logistics companies. Heavy MHE use in sortation centres.',
    'Identify head of fleet / operations and reach out', 'high'),

  lead('Safexpress', 'MHE', 'Forklift / MHE Battery Systems', 'Prospected', 'Rahul', 'Logistics / 3PL',
    '84 warehouses and logistical parks across India, 19.2M sq ft combined area. High MHE intensity.',
    'Reach out to head of operations', 'high'),

  lead('Blue Dart', 'MHE', 'Forklift / MHE Battery Systems', 'Prospected', 'Rahul', 'Logistics / Courier',
    '500+ facilities and service centres pan India. DHL subsidiary — ESG committed.',
    'Reach out to head of ground operations / facilities', 'high'),

  lead('Amazon India', 'MHE', 'Forklift / MHE Battery Systems', 'Prospected', 'Polli', 'E-commerce / Logistics',
    '60+ fulfilment centres, 200+ delivery stations across India. Very high MHE density in fulfilment centres.',
    'Reach out to India ops / sustainability team', 'high'),

  lead('Reliance Retail', 'MHE', 'Forklift / MHE Battery Systems + ESS', 'Prospected', 'Polli', 'Retail / Logistics',
    '15,000+ stores, 50+ warehouses. Largest retailer in India. Both MHE in warehouses and ESS in stores.',
    'Identify facilities procurement POC', 'high'),

  lead('DMart (Avenue Supermarts)', 'MHE', 'Forklift / MHE Battery Systems + ESS', 'Prospected', 'Polli', 'Retail',
    '370+ stores pan India with in-store warehousing. Strong focus on cost reduction — ESS aligns with their opex model.',
    'Reach out to head of store operations', 'high'),

  lead('Mahindra Logistics', 'MHE', 'Forklift / MHE Battery Systems', 'Prospected', 'Rahul', 'Logistics / 3PL',
    'Listed Mahindra Group company. 50+ warehouses across India serving multiple sectors.',
    'Reach out to ops / fleet head', 'high'),

  lead('TVS Supply Chain Solutions', 'MHE', 'Forklift / MHE Battery Systems', 'Prospected', 'Rahul', 'Logistics / 3PL',
    'Part of TVS Group. 100+ warehouses pan India.',
    'Reach out — leverage TVS Motor relationship', 'high'),

  lead('Apollo Hospitals', 'ESS', 'FlexiPOD (Hospital Critical Backup)', 'Prospected', 'Polli', 'Healthcare',
    '70+ hospitals pan India. Critical power backup is mandatory for hospitals. ESS + DG hybrid use case.',
    'Reach out to head of engineering / facilities', 'high'),

  lead('Fortis Healthcare', 'ESS', 'FlexiPOD (Hospital Critical Backup)', 'Prospected', 'Polli', 'Healthcare',
    '27+ hospitals pan India. Regulated backup power requirement.',
    'Reach out to head of facilities', 'medium'),

  lead('Cipla (Manufacturing Plants)', 'ESS', 'FlexiPOD / Industrial ESS', 'Prospected', 'Polli', 'Pharma / Manufacturing',
    '50+ manufacturing and R&D facilities. Power quality and uptime are critical for pharma manufacturing.',
    'Reach out to head of energy / facilities', 'medium'),

  lead('Sun Pharma', 'ESS', 'FlexiPOD / Industrial ESS', 'Prospected', 'Rahul', 'Pharma / Manufacturing',
    'Largest pharma company in India. 50+ manufacturing plants. Power reliability is critical.',
    'Reach out to head of energy / EHS', 'medium'),
]

// ── WRITE TO DB ──────────────────────────────────────────────────────────────
const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'))
db.leads = leads
fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
console.log(`✅ Imported ${leads.length} leads into db.json`)

// Summary by category and stage
const byCat = {}
leads.forEach(l => { byCat[l.category] = (byCat[l.category] || 0) + 1 })
console.log('\nBy category:')
Object.entries(byCat).forEach(([k,v]) => console.log(` ${k}: ${v}`))

const byStage = {}
leads.forEach(l => { byStage[l.stage] = (byStage[l.stage] || 0) + 1 })
console.log('\nBy stage:')
Object.entries(byStage).forEach(([k,v]) => console.log(` ${k}: ${v}`))
