import { useEffect, useState } from 'react'

export const FRIENDS = ['mitra', 'bholu'] as const
export type Friend = (typeof FRIENDS)[number]
export const isFriend = (value: unknown): value is Friend => FRIENDS.includes(value as Friend)

export const MOVES = ['idle', 'wave', 'listen', 'talk', 'think', 'happy', 'rain', 'water', 'market', 'check', 'letter', 'run', 'sleep'] as const
export type Move = (typeof MOVES)[number]

const FILES = import.meta.glob<string>('../assets/friends/*.webp', { eager: true, query: '?url', import: 'default' })
/** The living picture of a move, the same character standing still, or a close-up of the face. */
export const picture = (friend: Friend, scarf: boolean, move: Move | 'still' | 'face') => FILES[`../assets/friends/${friend}${scarf ? 'scarf' : ''}_${move}.webp`]
/** Until the farmer decides, only the cub wears one. */
export const usualScarf = (friend: Friend) => friend === 'bholu'

const TOPICS: Partial<Record<Move, string[]>> = {
  rain: ['weather', 'spray'],
  water: ['water', 'crop', 'grow', 'guide', 'task', 'land'],
  market: ['price', 'sell', 'alert', 'listing', 'listings', 'offers', 'swaps', 'profit', 'money', 'wallet'],
  check: ['scan', 'symptoms', 'dose', 'camera'],
  letter: ['schemes', 'form', 'loan', 'file', 'whatsapp'],
  happy: ['done', 'harvest'],
}
/** What the character does while it talks about a card. */
export const moveFor = (kind?: string): Move => MOVES.find((move) => TOPICS[move]?.includes(kind ?? '')) ?? 'talk'

export function dayMoves(hour: number, sky = ''): Move[] {
  if (hour >= 21 || hour < 5) return ['sleep']
  if (/rain|storm|drizzle|shower/.test(sky)) return ['rain', 'idle', 'wave']
  return ['wave', 'idle', 'water', 'market', 'run', 'idle', 'check', 'letter', 'happy']
}

/** Goes through the moves one after the other, three rounds of each. */
export function useMoves(moves: readonly Move[], start = 0): Move {
  const [turn, setTurn] = useState(start)
  useEffect(() => {
    const timer = window.setInterval(() => setTurn((now) => now + 1), 7500)
    return () => window.clearInterval(timer)
  }, [])
  return moves[turn % moves.length]
}
