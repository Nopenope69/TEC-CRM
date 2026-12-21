const EXACT_MAP = new Map([
  // ESS
  ['FlexiPOD (Bank Branch DG Replacement)', 'Bank Branches'],
  ['FlexiPOD (NBFC Branch Backup)', 'NBFC Branches'],
  ['Mobile Service Van Battery (FlexiPOD)', 'Mobile Service Vans'],
  ['FlexiPOD (QSR Restaurant)', 'QSR & Restaurants'],
  ['FlexiPOD (Bakery QSR)', 'QSR & Restaurants'],
  ['FlexiPOD (Casual Dining)', 'QSR & Restaurants'],
  ['FlexiPOD (Cloud Kitchen)', 'Cloud Kitchens'],
  ['FlexiPOD (Bakery Café)', 'Cafes, Bakeries & Desserts'],
  ['FlexiPOD (Coffee Chain)', 'Cafes, Bakeries & Desserts'],
  ['FlexiPOD (Tea Chain)', 'Cafes, Bakeries & Desserts'],
  ['FlexiPOD (Beverage Chain)', 'Cafes, Bakeries & Desserts'],
  ['FlexiPOD (Dessert Chain)', 'Cafes, Bakeries & Desserts'],
  ['FlexiPOD (Ice Cream Parlour)', 'Cafes, Bakeries & Desserts'],
  ['FlexiPOD (Hospital Critical Backup)', 'Healthcare & Clinics'],
  ['FlexiPOD (Dental Clinic Backup)', 'Healthcare & Clinics'],
  ['FlexiPOD (Eye Clinic Backup)', 'Healthcare & Clinics'],
  ['FlexiPOD (Lab/Collection Centre Backup)', 'Healthcare & Clinics'],
  ['FlexiPOD (Petrol Pump DG + UPS)', 'Petrol Pumps / Fuel Stations'],
  ['FlexiPOD / Industrial ESS', 'Pharma & Manufacturing'],
  ['FlexiPOD (Beauty & Wellness)', 'Beauty & Wellness'],
  ['FlexiPOD (Retail)', 'Retail'],
  ['FlexiPOD (Education)', 'Education'],
  ['FlexiPOD (PG Rentals)', 'Co-Living / PG Rentals'],
  ['FlexiPOD (Dental Distributor)', 'Distributors & Channel Partners'],
  ['FlexiPOD (Distributor)', 'Distributors & Channel Partners'],
  ['FlexiPOD (Ambulance Manufacturer)', 'Ambulances & Specialty Vehicles'],
  ['FlexiPOD 1285', 'Auto Service & Industrial'],

  // MHE
  ['Forklift / MHE Battery Systems', 'Logistics / 3PL & Warehousing'],
  ['Forklift / MHE Battery Systems + ESS', 'Retail Warehousing'],

  // Mobility
  ['2.7 kWh Battery Pack (2W)', '2W OEM'],
  ['2W Battery Pack (N/A)', '2W OEM'],
  ['BMS (2W)', '2W OEM'],
  ['48V Battery Pack (3W)', '3W OEM'],
  ['9.6 kWh Battery Pack (3W)', '3W OEM'],
  ['Custom Battery Pack (3W)', '3W OEM'],
  ['Custom Battery Pack (3W L3 & L5)', '3W OEM'],
  ['2.7 kWh Battery Pack (Fleet)', 'EV Fleets'],
  ['Custom Battery Pack', 'Commercial EV / Bus OEM'],

  // VPP
  ['Demand Response / VPP', 'DISCOMs / Utilities'],
  ['Demand Flexibility / VPP', 'DISCOMs / Utilities'],
  ['Distributed Storage Aggregation / VPP', 'DISCOMs / Utilities'],
  ['VPP / BESS for Data Centres', 'Data Centres'],
  ['VPP Integration with C&I BESS', 'C&I BESS Partners'],
  ['VPP', 'Development & Policy Agencies'],
])

export function cleanSubSegment(lead) {
  const raw = String(lead.product || '').trim()
  if (!raw) return raw

  if (raw === 'FlexiPOD') {
    if (lead.category === 'Mobility') return 'EV Charging / Mobility Infra'
    return 'C&I Energy'
  }

  if (EXACT_MAP.has(raw)) return EXACT_MAP.get(raw)

  // Generic fallback for any newer records in MongoDB that still contain FlexiPOD / Battery Pack
  const parenMatch = raw.match(/^flexipod\s*\((.+)\)$/i)
  if (parenMatch) return parenMatch[1].replace(/\b(DG Replacement|Branch Backup|Backup|DG \+ UPS)\b/gi, '').trim()

  if (/battery\s*pack/i.test(raw)) {
    if (/\b2w\b/i.test(raw)) return '2W OEM'
    if (/\b3w\b/i.test(raw)) return '3W OEM'
    if (/fleet/i.test(raw)) return 'EV Fleets'
    return 'Commercial EV / Bus OEM'
  }

  if (/forklift|mhe battery/i.test(raw)) return 'Logistics / 3PL & Warehousing'
  if (/flexipod/i.test(raw)) return raw.replace(/flexipod/gi, '').replace(/[()\/\-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'C&I Energy'

  return raw
}
