import {
  AlarmClock, Apple, Banana, BarChart3, Bean, Bell, BookOpen, Brush, Bug, Calculator, Camera, CheckCheck, Citrus, Clock3, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudRainWind, CloudSnow, CloudSun, Eye,
  Coins, Compass, Droplets, Factory, FileText, Flame, FlaskConical, Fuel, Heart, Grape, Handshake, House, Landmark, Leaf, LeafyGreen, Lightbulb, Lock, Map, MapPin, Milk, Moon, Nut, Package, Phone, Repeat2, Scale, Scissors, Search, ShieldCheck, ShoppingBasket, ShoppingCart,
  Sprout, SprayCan, Sun, TestTube, Thermometer, Tractor, TreeDeciduous, TriangleAlert, Truck, UserRound, Wallet, Wheat, Wind, type LucideIcon,
} from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  alarm: AlarmClock, apple: Apple, banana: Banana, chart: BarChart3, bean: Bean, bell: Bell, bug: Bug, calculator: Calculator, camera: Camera, done: CheckCheck, citrus: Citrus, clock: Clock3, cloud: Cloud, drizzle: CloudDrizzle,
  fog: CloudFog, storm: CloudLightning, 'cloud-moon': CloudMoon, rain: CloudRain, 'heavy-rain': CloudRainWind, snow: CloudSnow, 'cloud-sun': CloudSun, coins: Coins, compass: Compass, water: Droplets, factory: Factory, file: FileText,
  flask: FlaskConical, fuel: Fuel, grape: Grape, handshake: Handshake, house: House, bank: Landmark, leaf: Leaf, greens: LeafyGreen, idea: Lightbulb, map: Map, pin: MapPin, milk: Milk, moon: Moon, nut: Nut, package: Package, phone: Phone,
  swap: Repeat2, scale: Scale, search: Search, basket: ShoppingBasket, cart: ShoppingCart, sprout: Sprout, spray: SprayCan, sun: Sun, soil: TestTube, tractor: Tractor, tree: TreeDeciduous, warning: TriangleAlert, truck: Truck, person: UserRound,
  wallet: Wallet, wheat: Wheat, brush: Brush, lock: Lock, shield: ShieldCheck, heat: Thermometer, wind: Wind, scissors: Scissors, fire: Flame, heart: Heart, book: BookOpen, eye: Eye,
}

/** Crops the icon set does not have, drawn on the same 24 px grid and stroke. */
const DRAWN: Record<string, string> = {
  onion: 'M12 3v4M9 4l3 3 3-3M12 7c-1 2.5-7.5 3-7.5 8 0 3.3 3.3 5 7.5 5s7.5-1.700 7.500-5c0-5-6.500-5.500-7.500-8M12 7c-3 4-3 9 0 13M12 7c3 4 3 9 0 13',
  garlic: 'M12 3c0 3-1.500 4-3.500 5.500C6 10.500 5 12.500 5 15c0 3 2 5 4 5 1.200 0 2-.500 3-1.500 1 1 1.800 1.500 3 1.500 2 0 4-2 4-5 0-2.500-1-4.500-3.500-6.500C13.500 7 12 6 12 3M12 9v9.500',
  tomato: 'M12 7.500C7 5.500 4 9 4 13c0 4.200 3.300 7.500 8 7.500s8-3.300 8-7.500c0-4-3-7.500-8-5.500M12 7.500V4M12 7.500 8.500 6M12 7.500 15.500 6M12 7.500 10 10.500M12 7.500l2 3',
  potato: 'M8 5.500C4.500 7 3 11 4.500 14.500 6 18.500 10 20 14 19c4.500-1 7-5 6-9-1-4.500-7-6.500-12-4.500M9 10h.01M14 9h.01M11.500 14h.01M16 13.500h.01M8 14.500h.01',
  brinjal: 'M15 8c-2-1.500-4-1-5.500 1C7.500 12 4 13 4 16.500 4 19 6 20.500 8.500 20.500 14 20.500 18 16 18 11.500c0-1.500-1-2.700-3-3.500M15 8l3.500-4.500M12.500 7.200 16 5.800l2 3.700',
  chilli: 'M16 7.500c0 6-4 12-12 12.500 5.500-2 6.500-6 6.500-9.500 0-3.500 5.500-5 5.500-3M13.500 6.500C14 4.500 16 3 18.500 3.500M11 7.500c2-1.500 4.500-1 5.500 1',
  okra: 'M17 5.500C12 6 5 12 4 20c8-1 14-8 14.500-13zM17 5.500l2.500-2M7 17 16 8M6.500 14.500l5-5M9.500 17.500l5-5',
  corn: 'M12 3c-2.500 1.500-3.500 4.500-3.500 8s1.500 7 3.500 7 3.500-3.500 3.500-7S14.500 4.500 12 3M8.500 10c-3 1-4 4-3.500 7 2 .500 5 2 7 4 2-2 5-3.500 7-4 .500-3-.500-6-3.500-7M12 6v9M10 8.500h4M9.800 11.500h4.400',
  cauliflower: 'M7 12a3 3 0 0 1 .500-5.500A3.500 3.500 0 0 1 14 5a3.500 3.500 0 0 1 4 5 2.500 2.500 0 0 1-1 3M4 11c0 5 3.500 9 8 9s8-4 8-9c-2 0-3.500 1-4 3-1.500-1-6.500-1-8 0-.500-2-2-3-4-3M12 14v6',
  cotton: 'M12 13a3.200 3.200 0 0 1-4.500-3.500A3.200 3.200 0 0 1 9 4.500a3.500 3.500 0 0 1 6 0 3.200 3.200 0 0 1 1.500 5A3.200 3.200 0 0 1 12 13M12 13v8M12 17c-2.500 0-4.500-1-5.500-3.500M12 17c2.500 0 4.500-1 5.500-3.500',
  cane: 'M9 21V5M13 21V3M9 9H9M7.500 9h3M7.500 14h3M11.500 7h3M11.500 12h3M11.500 17h3M13 5c2-2 4-2 6-1M13 9c2-1.500 4-1 5.500.500M9 7C7.500 5 5.500 5 4 6',
  ginger: 'M5 14c-1.500-2 0-4 2-3.500C7 8 9.500 7.500 11 9c0-3 2-4.500 3.500-3.500S16 9 15 10.500c2.500-1 4.500 0 4.500 2s-2 3-4 2.500c.500 2-1 4-3 3.500-1 0-1.500-1-1.500-2-2 1.500-5 .500-6-2.500',
  pod: 'M4 18C3 10 9 4 20 5c0 10-7 15-16 13M8.500 14.500h.01M11.500 11.500h.01M14.500 9h.01M4 18l-1 2',
  mango: 'M14 6c4 0 6.500 3.500 5.500 8-1 4.500-5.500 7-10 6C5.500 19 4 15.500 5.500 12.500 7 9 10 6 14 6M14 6c0-1.500.500-2.500 2-3.500M15 5c2-1 3.500-.800 5 .500',
  coconut: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M9 9h.01M14 8.500h.01M11.500 12h.01',
  pomegranate: 'M9.500 6C6 7 4 10 4 13.500A8 7.500 0 0 0 12 21a8 7.500 0 0 0 8-7.500C20 10 18 7 14.500 6M9.500 6 8.500 3l3.500 1.500L15.500 3l-1 3c-1.500.700-3.500.700-5 0',
  sunflower: 'M12 9a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M12 9V4.500M12 20.500V16M8.500 12.500H4M20 12.500h-4.500M9.500 10 6.500 7M14.500 10l3-3M9.500 15l-3 3M14.500 15l3 3',
  flower: 'M12 12c-3-1-4-3.500-3-6 1.300-1 4.700-1 6 0 1 2.500 0 5-3 6M12 12v9M12 17c-2-2-4-2.500-6-2 .500 2.500 3 4 6 4M12 17c2-2 4-2.500 6-2-.500 2.500-3 4-6 4',
}

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const Lucide = ICONS[name]
  if (Lucide) return <Lucide size={size} strokeWidth={1.8} aria-hidden />
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={DRAWN[name] ?? DRAWN.flower} /></svg>
}

/** A line icon inside an outlined circle. */
export const Glyph = ({ of, size = 38 }: { of: string; size?: number }) => <span className="glyph" style={{ width: size, height: size }}><Icon name={of} size={Math.round(size * 0.52)} /></span>
