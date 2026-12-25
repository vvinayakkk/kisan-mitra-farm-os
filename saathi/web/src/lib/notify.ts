import { Capacitor } from '@capacitor/core'
import { api } from './api'
import type { Task } from './types'

let listening = false
const number = (text: string) => Math.abs([...text].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) | 0, 7)) % 2_000_000_000

/** Put the next reminders into the phone so they ring without internet. */
export async function syncReminders(tasks: Task[], label: { done: string; later: string; open: string }, name: (title: string) => string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  const now = await LocalNotifications.checkPermissions()
  const allowed = now.display === 'prompt' && tasks.length ? await LocalNotifications.requestPermissions() : now
  if (allowed.display !== 'granted') return
  if (!listening) {
    listening = true
    await LocalNotifications.addListener('localNotificationActionPerformed', ({ actionId, notification }) => {
      const id = (notification.extra as { task?: string } | undefined)?.task
      if (actionId === 'done' && id) void api.post(`/tasks/${id}/done`).catch(() => undefined)
      if (actionId === 'later') void LocalNotifications.schedule({ notifications: [{ ...notification, id: (notification.id + 7) % 2_000_000_000, schedule: { at: new Date(Date.now() + 1_800_000), allowWhileIdle: true } }] })
    })
  }
  await LocalNotifications.registerActionTypes({ types: [{ id: 'task', actions: [{ id: 'done', title: label.done }, { id: 'later', title: label.later }] }] }).catch(() => undefined)
  const { notifications: old } = await LocalNotifications.getPending()
  if (old.length) await LocalNotifications.cancel({ notifications: old.map(({ id }) => ({ id })) })
  const exact = await LocalNotifications.checkExactNotificationSetting().then((setting) => setting.exact_alarm === 'granted').catch(() => false)
  const notifications = tasks.slice(0, 60).flatMap((task) => {
    const time = task.time || '07:00'
    const at = new Date(`${task.day}T${time}:00`)
    const [hour, minute] = time.split(':').map(Number)
    const daily = task.repeat === 'daily'
    if (!daily && at.getTime() <= Date.now()) return []
    return [{ id: number(task.id), title: name(task.title), body: label.open, actionTypeId: 'task', extra: { task: task.id }, isExactNotification: exact, schedule: daily ? { on: { hour, minute }, allowWhileIdle: true } : { at, allowWhileIdle: true } }]
  })
  if (notifications.length) await LocalNotifications.schedule({ notifications })
}

export async function registerPush(open: (screen: string) => void): Promise<void> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('PushNotifications')) return
  const { PushNotifications } = await import('@capacitor/push-notifications')
  const now = await PushNotifications.checkPermissions()
  const allowed = now.receive === 'prompt' ? await PushNotifications.requestPermissions() : now
  if (allowed.receive !== 'granted') return
  await PushNotifications.removeAllListeners()
  await PushNotifications.addListener('registration', ({ value }) => void api.post('/devices', { token: value }).catch(() => undefined))
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => open(notification.data?.screen ?? 'home'))
  await PushNotifications.register()
}
