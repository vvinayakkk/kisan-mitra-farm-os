import { Handshake, Repeat2, ShoppingCart, Tractor, Truck, Users, Wheat, type LucideIcon } from 'lucide-react'
import { cropArt, hintArt } from '../../lib/art'
import type { Json, Listing } from '../../lib/types'
import { useApp } from '../../state'

export const KINDS = ['sell', 'buy', 'rent', 'labour', 'transport', 'barter'] as const
export type Kind = (typeof KINDS)[number]
export type Row = Listing & { lat?: number; lon?: number }
export type Offer = { id: string; listing_id: string; item: string; farmer: string; village?: string; text: string; price?: number | null; status: 'sent' | 'accepted' | 'declined'; received: boolean; contact?: { name?: string; phone?: string }; created_at?: string }
export interface Draft { kind: Kind; item: string; quantity: number; unit: string; price: number; want: string; note: string }
export type Board = { rows: Row[]; swaps: Json[]; offers: Offer[] }

export const KIND_ICON: Record<Kind, LucideIcon> = { sell: Wheat, buy: ShoppingCart, rent: Tractor, labour: Users, transport: Truck, barter: Repeat2 }
export const PER: Record<Kind, string[]> = { sell: ['quintal', 'kg', 'bag', 'crate', 'piece'], buy: ['quintal', 'kg', 'bag', 'trolley', 'piece'], rent: ['hour', 'day', 'acre'], labour: ['day', 'acre'], transport: ['km', 'trip'], barter: ['quintal', 'kg', 'bag', 'trolley', 'hour'] }
export const TRADE: Kind[] = ['sell', 'buy', 'barter']
/** Saved in plain English so every farmer can read it, shown in the farmer's own words. */
export const THINGS: Record<string, [string, string, string][]> = {
  goods: [['Seedlings', 'ex_i_seedlings', 'sprout'], ['Cow dung manure', 'ex_i_manure', 'leaf'], ['Straw', 'ex_i_straw', 'wheat'], ['Green fodder', 'ex_i_fodder', 'greens'], ['Milk', 'ex_i_milk', 'milk']],
  rent: [['Tractor', 'ex_i_tractor', 'tractor'], ['Rotavator', 'ex_i_rotavator', 'tractor'], ['Power sprayer', 'ex_i_sprayer', 'spray'], ['Drone spraying', 'ex_i_drone', 'wind'], ['Water pump', 'ex_i_pump', 'water'], ['Thresher', 'ex_i_thresher', 'wheat'], ['Storage room', 'ex_i_store', 'house']],
  labour: [['Harvesting workers', 'ex_i_harvest', 'basket'], ['Weeding workers', 'ex_i_weed', 'leaf'], ['Planting workers', 'ex_i_plant', 'sprout'], ['Spraying workers', 'ex_i_spray', 'spray'], ['Tractor driver', 'ex_i_driver', 'tractor']],
  transport: [['Pickup to mandi', 'ex_i_pickup', 'truck'], ['Small tempo', 'ex_i_tempo', 'truck'], ['Truck', 'ex_i_truck', 'truck'], ['Tractor trolley', 'ex_i_trolley', 'tractor']],
}
export const START: Draft = { kind: 'sell', item: '', quantity: 10, unit: 'quintal', price: 0, want: '', note: '' }
export const ofKind = (kind: Kind): Partial<Draft> => ({ kind, unit: PER[kind][0], quantity: TRADE.includes(kind) ? 10 : 0, price: 0 })
/** One listing price turned into rupees for a quintal, or 0 when the unit has no weight. */
export const factor = (per?: string) => (per === 'quintal' ? 1 : per === 'kg' ? 0.01 : 0)

export function useNames() {
  const { t, tr, cropName, crops } = useApp()
  const goods = Object.values(THINGS).flat()
  const item = (text?: string | null, crop?: string | null) => {
    if (crop) return cropName(crop)
    const found = goods.find(([name]) => name.toLowerCase() === (text ?? '').toLowerCase())
    const grown = crops.find((row) => row.name.toLowerCase() === (text ?? '').toLowerCase() || row.id === (text ?? '').toLowerCase())
    return found ? t[found[1] as 'ex_i_tractor'] : grown ? cropName(grown.id) : tr(text)
  }
  const art = (row: { kind?: string; item?: string; crop?: string | null }) => {
    const text = (row.item ?? '').toLowerCase()
    const grown = row.crop ?? crops.find((one) => one.name.toLowerCase() === text || one.id === text)?.id
    if (grown) return cropArt(grown)
    return goods.find(([name]) => name.toLowerCase() === text)?.[2] ?? ({ transport: 'truck', labour: 'person' }[row.kind ?? ''] ?? (/straw|hay|भूस|पुआल|पराली|कडबा|कड़बा/.test(text) ? 'wheat' : /manure|compost|fodder|खाद|खत|चारा/.test(text) ? 'leaf' : hintArt(row.item ?? '')))
  }
  return { item, art }
}

export const Safe = () => { const { t } = useApp(); return <p className="ex-safe"><Handshake size={17} aria-hidden />{t.ex_safe}</p> }
