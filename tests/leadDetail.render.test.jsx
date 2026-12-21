// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { AppContext } from '../src/App.jsx'
import LeadDetail from '../src/components/LeadDetail.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const SAMPLE_LEAD = {
  id: 'lead-1',
  version: 1,
  company: 'SolarGrid India',
  website: 'solargrid.in',
  industry: 'Energy',
  size: '50-200',
  category: 'ESS',
  product: 'Grid-Scale BESS',
  stage: 'Prospected',
  owner: 'Vishvender',
  source: 'manual',
  priority: 'medium',
  notes: 'Initial note',
  expectedVolume: '',
  unitPrice: '',
  dealValue: '',
  nextAction: 'Schedule intro call',
  nextActionDue: null,
  expectedCloseDate: null,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  contacts: [],
  activities: [],
  stageHistory: [{ id: 'sh-1', stage: 'Prospected', movedAt: '2026-12-20T10:00:00.000Z', movedBy: 'Vishvender', note: '' }],
}

const SETTINGS = {
  stages: ['Prospected', 'Outreached', 'Connected', 'Meeting Done', 'Site Audit', 'Proposal Sent', 'Negotiation', 'Pilot', 'Customer'],
  categories: ['ESS', 'Mobility', 'MHE', 'VPP'],
  owners: ['Vishvender', 'Rahul'],
  activityTypes: ['Email', 'WhatsApp', 'Call'],
  lossReasons: ['Price / Budget', 'Competitor'],
  templates: [],
}

describe('LeadDetail render smoke test', () => {
  let container
  let root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => SAMPLE_LEAD,
    }))
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  it('renders a newly created lead and enters edit mode without crashing', async () => {
    const ctx = {
      leads: [SAMPLE_LEAD],
      settings: SETTINGS,
      owner: 'Vishvender',
      setOwner: vi.fn(),
      currentUser: { name: 'Vishvender', role: 'admin' },
      refresh: vi.fn(),
      openLead: vi.fn(),
      showToast: vi.fn(),
      setView: vi.fn(),
    }

    await act(async () => {
      root.render(
        <AppContext.Provider value={ctx}>
          <LeadDetail leadId="lead-1" onBack={vi.fn()} />
        </AppContext.Provider>
      )
    })

    // Flush async apiFetch microtasks
    await act(async () => {
      await Promise.resolve()
    })

    expect(container.textContent).toContain('SolarGrid India')
    expect(container.textContent).toContain('Schedule intro call')

    // Click Edit to verify EditField components render cleanly
    const editBtn = [...container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Edit')
    expect(editBtn).toBeTruthy()

    await act(async () => {
      editBtn.click()
    })

    expect(container.textContent).toContain('Save')
    expect(container.querySelectorAll('input').length).toBeGreaterThan(0)
  })
})
