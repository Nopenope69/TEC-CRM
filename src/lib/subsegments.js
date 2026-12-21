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

export const ALL_SUB_SEGMENTS = [...new Set(Object.values(SUB_SEGMENTS_BY_CATEGORY).flat())]

export function getSubSegmentsForCategory(category) {
  return SUB_SEGMENTS_BY_CATEGORY[category] || ALL_SUB_SEGMENTS
}
