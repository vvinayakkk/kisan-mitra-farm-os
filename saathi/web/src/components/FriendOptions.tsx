import { Check } from 'lucide-react'
import { useApp } from '../state'
import { FRIENDS } from './friends'
import { Orb } from './Orb'

export function FriendOptions() {
  const { t, friend, setFriend } = useApp()
  return <div className="friend-grid" role="group" aria-label={t.friendTitle}>
    {FRIENDS.map((id) => <button type="button" key={id} className={`lang-tile friend-tile ${id === friend ? 'on' : ''}`} aria-pressed={id === friend} aria-label={`${t[`friend_${id}`]}, ${t[`friendIs_${id}`]}`} onClick={() => setFriend(id)}>
      <Orb size={92} friend={id} still={id !== friend} label="" />
      <b>{t[`friend_${id}`]}</b>
      <small>{t[`friendIs_${id}`]}</small>
      {id === friend && <span className="lang-check"><Check size={13} strokeWidth={3} /></span>}
    </button>)}
  </div>
}
