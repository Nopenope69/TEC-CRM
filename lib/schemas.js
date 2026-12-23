import { z } from 'zod'

const optStr = z.string().trim().optional().default('')
const optNullableStr = z.union([z.string().trim(), z.null()]).optional()
const optNumOrStr = z.union([z.number(), z.string(), z.null()]).optional()

export const contactCreateSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, 'Contact name is required').max(200),
  title: z.string().trim().max(200).optional().default(''),
  email: z.string().trim().max(200).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  whatsapp: z.string().trim().max(60).optional().default(''),
  linkedin: z.string().trim().max(300).optional().default(''),
  isPrimary: z.boolean().optional().default(false),
})

export const contactUpdateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  title: z.string().trim().max(200).optional(),
  email: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(60).optional(),
  whatsapp: z.string().trim().max(60).optional(),
  linkedin: z.string().trim().max(300).optional(),
  isPrimary: z.boolean().optional(),
})

export const activityCreateSchema = z.object({
  type: z.string().trim().min(1, 'Activity type is required').max(80),
  note: z.string().trim().min(1, 'Activity note is required').max(10000),
  subject: z.string().trim().max(300).optional().default(''),
  owner: z.string().trim().max(120).optional(),
  contactId: z.string().trim().max(120).optional().default(''),
  date: z.string().optional(),
})

export const leadCreateSchema = z.object({
  company: z.string().trim().min(1, 'Company name is required').max(250),
  website: optStr,
  industry: optStr,
  size: optStr,
  category: optStr,
  product: optStr,
  tecProduct: optStr,
  stage: z.string().trim().max(80).optional(),
  owner: z.string().trim().max(120).optional(),
  source: z.string().trim().max(120).optional().default('manual'),
  priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
  notes: z.string().max(50000).optional().default(''),
  expectedVolume: optNumOrStr,
  unitPrice: optNumOrStr,
  dealValue: optNumOrStr,
  stageNote: optStr,
  contacts: z.array(contactCreateSchema).optional().default([]),
  nextAction: optStr,
  nextActionDue: optNullableStr,
  expectedCloseDate: optNullableStr,
})

export const leadUpdateSchema = z.object({
  version: z.number().int().positive().optional(),
  company: z.string().trim().min(1, 'Company name cannot be empty').max(250).optional(),
  website: z.string().trim().max(300).optional(),
  industry: z.string().trim().max(200).optional(),
  size: z.string().trim().max(80).optional(),
  category: z.string().trim().max(120).optional(),
  product: z.string().trim().max(250).optional(),
  tecProduct: z.string().trim().max(250).optional(),
  stage: z.string().trim().min(1).max(80).optional(),
  owner: z.string().trim().min(1).max(120).optional(),
  source: z.string().trim().max(120).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  pinned: z.boolean().optional(),
  notes: z.string().max(50000).optional(),
  expectedVolume: optNumOrStr,
  unitPrice: optNumOrStr,
  dealValue: optNumOrStr,
  nextAction: z.string().trim().max(500).optional(),
  nextActionDue: optNullableStr,
  expectedCloseDate: optNullableStr,
  movedBy: z.string().trim().max(120).optional(),
  stageNote: z.string().trim().max(1000).optional(),
  lossReason: z.union([z.string().trim().max(120), z.null()]).optional(),
  lossNote: z.string().trim().max(2000).optional(),
})

export const settingsUpdateSchema = z.object({
  stages: z.array(z.string().trim().min(1)).min(1).optional(),
  categories: z.array(z.string().trim().min(1)).optional(),
  owners: z.array(z.string().trim().min(1)).min(1).optional(),
  activityTypes: z.array(z.string().trim().min(1)).optional(),
  lossReasons: z.array(z.string().trim().min(1)).optional(),
  subSegmentsByCategory: z.record(z.string(), z.array(z.string().trim().min(1))).optional(),
  productsByCategory: z.record(z.string(), z.array(z.string().trim().min(1))).optional(),
  cadence: z.object({
    emailFollowUpDays: z.number().int().min(0).max(365),
    whatsappFollowUpDays: z.number().int().min(0).max(365),
  }).optional(),
  templates: z.array(z.object({
    id: z.string(),
    name: z.string().trim().min(1),
    type: z.enum(['Email', 'WhatsApp']),
    subject: z.string().optional().default(''),
    body: z.string().min(1),
  })).optional(),
})

export const catalogAddSchema = z.object({
  catalog: z.enum(['subSegmentsByCategory', 'productsByCategory']),
  category: z.string().trim().min(1, 'Business line is required').max(120),
  value: z.string().trim().min(1, 'Name is required').max(200),
})

export const intakeSchema = z.object({
  company: z.string().trim().min(1, 'Company name is required').max(250),
  website: optStr,
  industry: optStr,
  category: z.string().trim().max(120).optional().default('ESS'),
  product: optStr,
  tecProduct: optStr,
  notes: z.string().max(10000).optional().default(''),
  contactName: z.string().trim().min(1, 'Contact name is required').max(200),
  contactTitle: optStr,
  contactEmail: optStr,
  contactPhone: optStr,
})

export const bootstrapSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Valid email is required').max(200),
  password: z.string().min(6, 'Password must be at least 6 characters').max(200),
  passcode: z.string().min(1, 'Team passcode is required'),
})

export const userCreateSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Valid email is required').max(200),
  password: z.string().min(6, 'Password must be at least 6 characters').max(200),
  role: z.enum(['admin', 'member']).optional().default('member'),
})

export const userUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().max(200).optional(),
  password: z.string().min(6).max(200).optional(),
  role: z.enum(['admin', 'member']).optional(),
  active: z.boolean().optional(),
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(200),
})
