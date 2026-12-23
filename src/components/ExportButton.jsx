import { useContext } from 'react'
import { Download } from 'lucide-react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'

function fmtDate(d) {
  if (!d) return ''
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function daysSinceStage(lead) {
  const last = lead.stageHistory?.[lead.stageHistory.length - 1]
  if (!last) return 0
  return Math.floor((Date.now() - new Date(last.movedAt)) / (1000 * 60 * 60 * 24))
}

export default function ExportButton() {
  const { settings } = useContext(AppContext)

  async function doExport() {
    // Dynamically import xlsx
    const XLSX = await import('xlsx')
    const data = await apiFetch('/api/export-data')

    const wb = XLSX.utils.book_new()

    // Sheet 1: Pipeline Summary
    const summary = []
    settings.stages.forEach(stage => {
      const stageLeads = data.allLeads.filter(l => l.stage === stage)
      if (stageLeads.length === 0) return
      stageLeads.forEach(l => {
        const primary = l.contacts?.find(c => c.isPrimary) || l.contacts?.[0]
        summary.push({
          'Company': l.company,
          'Business Line': l.category,
          'Sub-Segment': l.product,
          'Product / Model': l.tecProduct || '',
          'Stage': l.stage,
          'Days in Stage': daysSinceStage(l),
          'Owner': l.owner,
          'Priority': l.priority,
          'Expected Volume': l.expectedVolume ? Number(l.expectedVolume) : '',
          'Unit Price (₹)': l.unitPrice ? Number(l.unitPrice) : '',
          'Deal Value (₹)': l.dealValue ? Number(l.dealValue) : '',
          'Primary Contact': primary?.name || '',
          'Contact Email': primary?.email || '',
          'Next Action': l.nextAction || '',
          'Due': fmtDate(l.nextActionDue),
          'Added': fmtDate(l.createdAt),
          'Last Updated': fmtDate(l.updatedAt),
          'Notes': l.notes || ''
        })
      })
    })
    const ws1 = XLSX.utils.json_to_sheet(summary)
    styleSheet(ws1, summary.length)
    XLSX.utils.book_append_sheet(wb, ws1, 'Pipeline Summary')

    // Sheet 2: Moved This Week
    const moved = data.movedThisWeek.map(l => {
      const last = l.stageHistory?.[l.stageHistory.length - 1]
      const prev = l.stageHistory?.[l.stageHistory.length - 2]
      return {
        'Company': l.company,
        'Category': l.category,
        'From Stage': prev?.stage || '—',
        'To Stage': l.stage,
        'Moved On': fmtDate(last?.movedAt),
        'Moved By': last?.movedBy || '',
        'Owner': l.owner,
        'Note': last?.note || ''
      }
    })
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(moved.length ? moved : [{ Info: 'No stage movements this week' }]), 'Moved This Week')

    // Sheet 3: New This Week
    const newLeads = data.newThisWeek.map(l => {
      const primary = l.contacts?.find(c => c.isPrimary) || l.contacts?.[0]
      return {
        'Company': l.company,
        'Business Line': l.category,
        'Sub-Segment': l.product,
        'Product / Model': l.tecProduct || '',
        'Stage': l.stage,
        'Owner': l.owner,
        'Source': l.source,
        'Primary Contact': primary?.name || '',
        'Email': primary?.email || '',
        'Added': fmtDate(l.createdAt)
      }
    })
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(newLeads.length ? newLeads : [{ Info: 'No new leads this week' }]), 'New This Week')

    // Sheet 4: Stuck (14+ days)
    const stuck = data.stuck.map(l => ({
      'Company': l.company,
      'Category': l.category,
      'Stage': l.stage,
      'Days in Stage': daysSinceStage(l),
      'Owner': l.owner,
      'Next Action': l.nextAction || '',
      'Notes': l.notes || ''
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stuck.length ? stuck : [{ Info: 'No stuck leads — great!' }]), 'Stuck')

    // Sheet 5: Activity Log (last 7 days)
    const acts = data.recentActivities.map(a => ({
      'Company': a.company,
      'Stage': a.stage,
      'Activity Type': a.type,
      'Date': fmtDate(a.date),
      'Owner': a.owner,
      'Note': a.note
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(acts.length ? acts : [{ Info: 'No activities this week' }]), 'Activity Log')

    // Generate file with date stamp
    const dateStamp = new Date().toISOString().slice(0,10)
    XLSX.writeFile(wb, `TEC_BD_Pipeline_${dateStamp}.xlsx`)
  }

  return (
    <button type="button" onClick={doExport} className="tec-btn-secondary" title="Export multi-sheet Excel workbook (Pipeline, Moved This Week, New This Week, Stuck 14+d, Activity Log)">
      <Download size={14} /> Export Report
    </button>
  )
}

function styleSheet(ws, rowCount) {
  // Set column widths
  ws['!cols'] = [
    {wch: 25}, {wch: 12}, {wch: 22}, {wch: 16}, {wch: 12},
    {wch: 10}, {wch: 10}, {wch: 15}, {wch: 14}, {wch: 16},
    {wch: 20}, {wch: 25}, {wch: 30},
    {wch: 12}, {wch: 14}, {wch: 14}, {wch: 40}
  ]
}
