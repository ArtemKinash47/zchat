import { BaseChannel } from '@rlanz/socket'
import { onMessage } from '@rlanz/socket/decorators'
import type { AuthenticatedSocket, PresenceInfo } from '@rlanz/socket/types'
import type User from '#models/user'
import socketService from '@rlanz/socket/services/main'

type Status = 'online' | 'offline' | 'dnd'
const VALID: Status[] = ['online', 'offline', 'dnd']

const statuses = new Map<number, Status>()

export default class ActivityChannel extends BaseChannel<User> {
  static pattern = 'activity'
  static options = { presence: true }

  getPresenceInfo(socket: AuthenticatedSocket<User>): PresenceInfo {
    const user = socket.getUserOrFail()
    return { id: String(user.id), data: { nickname: user.nickname } }
  }
  @onMessage('updateStatus')
  async updateStatus(socket: AuthenticatedSocket<User>, data: { status: string }) {
    const user = socket.getUserOrFail()
    const status = data?.status as Status
    if (!VALID.includes(status)) throw new Error('Invalid status')

    statuses.set(user.id, status)
    socketService.to('activity').emit('status:changed', { id: user.id, status })
    return { ok: true }
  }

  @onMessage('syncStatuses')
  async syncStatuses() {
    return {
      statuses: [...statuses.entries()].map(([id, status]) => ({ id, status })),
    }
  }
}