import type { FormView } from '../../lib/types'

export type Box = FormView['fields'][number]
export type Kind = 'hand' | 'long' | 'date' | 'year' | 'number' | 'money' | 'percent' | 'phone' | 'gender' | 'water' | 'state' | 'crop' | 'cause' | 'text'

const KINDS: Record<string, Kind> = {
  age: 'number', acres: 'number', pump_hp: 'number', phone: 'phone', gender: 'gender', irrigation: 'water', state: 'state', crop: 'crop', cause: 'cause', loss_percent: 'percent', limit: 'money', price: 'money', advance: 'money',
  sown_on: 'date', loss_date: 'date', sample_date: 'date', delivery: 'date', payment: 'date', owner_since: 'year',
}
export const kindOf = (field: Box): Kind => (field.kind === 'hand' ? 'hand' : field.kind === 'long' ? 'long' : KINDS[field.key] ?? 'text')
export const past = (key: string) => ['sown_on', 'loss_date', 'sample_date'].includes(key)
export const isDone = (field: Box) => Boolean(field.value) || field.kind === 'hand'
export const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Jammu and Kashmir', 'Ladakh', 'Delhi', 'Puducherry']
export const GENDERS = [['Female', 'fm_female'], ['Male', 'fm_male'], ['Other', 'fm_other']] as const
export const WATERS = [['Well', 'fm_well'], ['Borewell', 'fm_bore'], ['Canal', 'fm_canal'], ['Farm pond', 'fm_pond'], ['Rain only', 'fm_rain']] as const
export const CAUSES = [['Flood or standing water', 'fm_flood'], ['Hailstorm', 'fm_hail'], ['Heavy rain', 'fm_heavy'], ['Drought', 'fm_dry'], ['Pest or disease', 'fm_pest'], ['Fire', 'fm_fire']] as const
