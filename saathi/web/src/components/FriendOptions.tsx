import { Check, ImagePlus } from 'lucide-react'
import { useRef } from 'react'
import { useApp } from '../state'
import { FRIENDS, type Friend } from './friends'
import { Orb } from './Orb'

const SIDE = 384

/** The middle square of a picture, small enough to keep on the phone. */
async function square(file: File): Promise<string> {
  const picture = await createImageBitmap(file)
  const side = Math.min(picture.width, picture.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIDE
  canvas.getContext('2d')!.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, SIDE, SIDE)
  picture.close()
  return canvas.toDataURL('image/webp', 0.9)
}

export function FriendOptions() {
  const { t, friend, setFriend, face, setFace, toast } = useApp()
  const file = useRef<HTMLInputElement>(null)
  const pick = (id: Friend) => (id === 'own' && (!face || friend === 'own') ? file.current?.click() : setFriend(id))
  const use = async (picked?: File) => {
    const kept = picked ? await square(picked).then(setFace).catch(() => false) : true
    if (!kept) toast(t.tryAgain)
  }
  return <div className="friend-grid" role="group" aria-label={t.friendTitle}>
    {[...FRIENDS, 'own' as const].map((id) => <button type="button" key={id} className={`lang-tile friend-tile ${id === friend ? 'on' : ''}`} aria-pressed={id === friend} aria-label={`${t[`friend_${id}`]}, ${t[`friendIs_${id}`]}`} onClick={() => pick(id)}>
      {id === 'own' && !face ? <span className="friend-add"><ImagePlus size={30} strokeWidth={1.6} /></span> : <Orb size={92} friend={id} still={id !== friend} label="" />}
      <b>{t[`friend_${id}`]}</b>
      <small>{t[`friendIs_${id}`]}</small>
      {id === friend && <span className="lang-check"><Check size={13} strokeWidth={3} /></span>}
    </button>)}
    <input ref={file} type="file" accept="image/*" hidden onChange={(event) => { void use(event.target.files?.[0]); event.target.value = '' }} />
  </div>
}
