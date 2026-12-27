import { Check } from 'lucide-react'
import { useApp } from '../state'
import { FRIENDS, MOVES, useMoves, type Friend } from './friends'
import { Orb } from './Orb'

function Tile({ id, start }: { id: Friend; start: number }) {
  const { t, friend, setFriend } = useApp()
  const move = useMoves(MOVES, start)
  return <button type="button" className={`lang-tile friend-tile ${id === friend ? 'on' : ''}`} aria-pressed={id === friend} aria-label={`${t[`friend_${id}`]}, ${t[`friendIs_${id}`]}`} onClick={() => setFriend(id)}>
    <Orb size={124} friend={id} move={move} label="" />
    <b>{t[`friend_${id}`]}</b>
    <small>{t[`friendIs_${id}`]}</small>
    {id === friend && <span className="lang-check"><Check size={13} strokeWidth={3} /></span>}
  </button>
}

export function FriendOptions() {
  const { t } = useApp()
  return <div className="friend-grid" role="group" aria-label={t.friendTitle}>{FRIENDS.map((id, i) => <Tile key={id} id={id} start={1 + i * 5} />)}</div>
}
