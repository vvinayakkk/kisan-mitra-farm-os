import { Building2, CloudRain, Droplets, Drone, Egg, Fish, Flower2, HandCoins, Hexagon, Landmark, Leaf, Milk, PiggyBank, Scale, ShieldCheck, Sprout, Store, Sun, TestTube, Tractor, TreeDeciduous, Users, Warehouse, Wheat, type LucideIcon } from 'lucide-react'

export const BRANCHES: [string, string[]][] = [
  ['stage_money', ['income', 'pension']], ['stage_risk', ['insurance', 'credit']],
  ['stage_field', ['irrigation', 'soil', 'seeds', 'organic']], ['stage_machine', ['machinery', 'infrastructure']],
  ['stage_animals', ['livestock', 'horticulture']], ['stage_sell', ['market']],
]
const ICONS: Record<string, LucideIcon> = {
  pmfby: ShieldCheck, kcc: Landmark, 'pm-kusum': Sun, 'tn-solar-pumpset': Sun, 'pmksy-pdmc': Droplets, aif: Warehouse, 'pm-kmy': PiggyBank, nmnf: Leaf, pkvy: Flower2, 'gokul-mission': Milk, nlm: Egg, pmmsy: Fish,
  'fpo-10k': Users, enwr: Wheat, 'pm-aasha': Scale, 'namo-drone-didi': Drone, beekeeping: Hexagon, rkvy: Building2, 'pm-ddky': CloudRain,
}
const KINDS: Record<string, LucideIcon> = { income: HandCoins, pension: PiggyBank, insurance: ShieldCheck, credit: Landmark, irrigation: Droplets, soil: TestTube, seeds: Sprout, organic: Leaf, machinery: Tractor, infrastructure: Building2, livestock: Milk, horticulture: TreeDeciduous, market: Store }
export const schemeIcon = (row: { id: string; category: string }) => ICONS[row.id] ?? KINDS[row.category] ?? Sprout
export const FORM_OF: Record<string, string> = { 'pm-kisan': 'pm_kisan', pmfby: 'crop_loss', kcc: 'kcc', 'soil-health-card': 'soil_test', smam: 'machinery', 'pm-kusum': 'solar_pump' }
export const dial = (number: string) => `tel:${number.replace(/[^\d+]/g, '')}`
