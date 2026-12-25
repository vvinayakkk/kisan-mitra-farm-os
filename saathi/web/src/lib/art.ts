const CROPS: Record<string, string> = {
  rice: 'wheat', wheat: 'wheat', maize: 'corn', bajra: 'wheat', jowar: 'wheat', ragi: 'wheat', barley: 'wheat', tur: 'pod', gram: 'bean', moong: 'pod', urad: 'bean', masoor: 'bean', soybean: 'pod', groundnut: 'nut',
  mustard: 'flower', sunflower: 'sunflower', sesame: 'leaf', cotton: 'cotton', sugarcane: 'cane', jute: 'leaf', onion: 'onion', potato: 'potato', tomato: 'tomato', brinjal: 'brinjal', chilli: 'chilli', okra: 'okra',
  cabbage: 'greens', cauliflower: 'cauliflower', garlic: 'garlic', ginger: 'ginger', turmeric: 'ginger', coriander: 'greens', cumin: 'sprout', banana: 'banana', mango: 'mango', grapes: 'grape', pomegranate: 'pomegranate', papaya: 'mango',
  lemon: 'citrus', coconut: 'coconut',
}
const SKY: Record<string, string> = { clear: 'sun', partly: 'cloud-sun', cloudy: 'cloud', fog: 'fog', drizzle: 'drizzle', rain: 'rain', heavy_rain: 'heavy-rain', storm: 'storm', snow: 'snow' }
export const cropArt = (crop?: string | null) => CROPS[crop ?? ''] ?? 'sprout'
export const skyArt = (sky?: string, hour = 12) => {
  const name = SKY[sky ?? ''] ?? 'cloud-sun'
  return hour < 6 || hour > 18 ? ({ sun: 'moon', 'cloud-sun': 'cloud-moon' }[name] ?? name) : name
}

const HINTS: [RegExp, string][] = [
  [/water|irrig|drain|moist|pani|पानी/i, 'water'], [/spray|pesticid|fungicid|neem|दवा/i, 'spray'], [/fertil|urea|nitrogen|manure|compost|खाद|top dress/i, 'flask'],
  [/seed|sow|nursery|plant|बीज/i, 'sprout'], [/weed|hoe|earth/i, 'leaf'], [/pest|borer|insect|scout|कीट/i, 'bug'], [/harvest|cut|thresh|कटाई/i, 'basket'],
  [/sell|market|mandi|price|बेच/i, 'scale'], [/dry|store|sun|सुखा/i, 'sun'], [/loan|bank|money|₹|पैसा/i, 'coins'], [/soil|मिट्टी/i, 'soil'],
  [/cow|milk|cattle|गाय/i, 'milk'], [/tractor|machine|plough|level/i, 'tractor'], [/call|phone/i, 'phone'], [/prun|trim|scissor|shear/i, 'scissors'], [/tree|stake/i, 'tree'],
  [/clean|wash|sweep|brush/i, 'brush'], [/seal|lock|close|shut|cover/i, 'lock'], [/safe|protect|shield|trap|guard|mask|glove/i, 'shield'], [/temp|heat|warm|cold|cool|frost/i, 'heat'],
  [/\bair|wind|ventil/i, 'wind'], [/burn|fire|smoke/i, 'fire'], [/health|heart|feed|fodder|diet/i, 'heart'], [/check|look|watch|inspect|monitor|eye/i, 'eye'], [/time|\bday|hour|week|clock|wait/i, 'clock'],
  [/\bbag|box|crate|pack|bottle/i, 'package'], [/person|people|expert|profession|doctor|worker|help/i, 'person'], [/book|record|write|note/i, 'book'], [/\brot|\bbad|danger|warn|avoid/i, 'warning'],
  [/transport|truck/i, 'truck'], [/grain|wheat|rice|rotation|crop/i, 'wheat'], [/leaf|green|natural|repel|organic|mulch/i, 'leaf'], [/house|home|shed|room/i, 'house'],
]
export const hintArt = (text: string) => HINTS.find(([pattern]) => pattern.test(text))?.[1] ?? 'idea'
export const CATEGORY_ART: Record<string, string> = { seed: 'sprout', fertiliser: 'flask', pesticide: 'spray', labour: 'person', diesel: 'fuel', machine: 'tractor', water: 'water', transport: 'truck', sale: 'coins', other: 'wallet' }
