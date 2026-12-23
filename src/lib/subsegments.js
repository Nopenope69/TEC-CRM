export const SUB_SEGMENTS_BY_CATEGORY = {
  ESS: [
    'Bank Branches',
    'NBFC Branches',
    'Mobile Service Vans',
    'QSR & Restaurants',
    'Cloud Kitchens',
    'Cafes, Bakeries & Desserts',
    'Healthcare & Clinics',
    'Petrol Pumps / Fuel Stations',
    'Pharma & Manufacturing',
    'Beauty & Wellness',
    'Retail',
    'Education',
    'Co-Living / PG Rentals',
    'Distributors & Channel Partners',
    'Ambulances & Specialty Vehicles',
    'Auto Service & Industrial',
    'C&I Energy',
  ],
  MHE: [
    'Logistics / 3PL & Warehousing',
    'Retail Warehousing',
    'Manufacturing Warehouses',
    'Cold Chain & Ports',
  ],
  Mobility: [
    '2W OEM',
    '3W OEM',
    'EV Fleets',
    'Commercial EV / Bus OEM',
    'EV Charging / Mobility Infra',
  ],
  VPP: [
    'DISCOMs / Utilities',
    'Data Centres',
    'C&I BESS Partners',
    'Development & Policy Agencies',
  ],
}

export const PRODUCTS_BY_CATEGORY = {
  ESS: ['FlexiPOD', 'Decoupled ESS', '3-Phase ESS'],
  Mobility: ['72V 125Ah', '72V 230Ah'],
  MHE: [],
  VPP: [],
}

export const ALL_SUB_SEGMENTS = [...new Set(Object.values(SUB_SEGMENTS_BY_CATEGORY).flat())]
export const ALL_PRODUCTS = [...new Set(Object.values(PRODUCTS_BY_CATEGORY).flat())]

export function getSubSegmentsForCategory(category, settings = null) {
  const map = settings?.subSegmentsByCategory || SUB_SEGMENTS_BY_CATEGORY
  if (category && Array.isArray(map[category])) return map[category]
  if (category && Array.isArray(SUB_SEGMENTS_BY_CATEGORY[category])) return SUB_SEGMENTS_BY_CATEGORY[category]
  return [...new Set(Object.values(map).flat())]
}

export function getProductsForCategory(category, settings = null) {
  const map = settings?.productsByCategory || PRODUCTS_BY_CATEGORY
  if (category && Array.isArray(map[category])) return map[category]
  if (category && Array.isArray(PRODUCTS_BY_CATEGORY[category])) return PRODUCTS_BY_CATEGORY[category]
  return []
}
