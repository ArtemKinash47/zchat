import socketManager, { debug } from './SocketManager'

const EVENTS = ['message:new', 'chats:changed', 'typing:update', 'typing:stop']

class RealtimeService {
  channel = null
  activity = null
  handlers = new Map()

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set())
    this.handlers.get(event).add(fn)
    return () => this.handlers.get(event)?.delete(fn)
  }

  async join(userId, presence) {
    if (this.channel) return
    const socket = await socketManager.connect()

    const channel = socket.channel(`users/${userId}`)
    for (const event of EVENTS) {
      channel.listen(event, (data) => {
        debug('<-', event, data)
        this.handlers.get(event)?.forEach((fn) => fn(data))
      })
    }
    await channel.subscribe()
    this.channel = channel

    const activity = socket.channel('activity')
    activity
      .here((users) => presence.here(users.map((u) => Number(u.id))))
      .joining((u) => presence.joining(Number(u.id)))
      .leaving((u) => presence.leaving(Number(u.id)))

    activity.listen('status:changed', (data) => {
      debug('<-', 'status:changed', data)
      this.handlers.get('status:changed')?.forEach((fn) =>
        fn({ id: Number(data.id), status: data.status })
      )
    })
    await activity.subscribe()
    this.activity = activity

    try {
      const myStatus = localStorage.getItem('myStatus') || 'online'
      await this.updateStatus(myStatus)
      const { statuses } = await this.activity.sendWithAck('syncStatuses', {})
      this.handlers.get('statuses:sync')?.forEach((fn) =>
        fn(statuses.map((s) => ({ id: Number(s.id), status: s.status })))
      )
    } catch (e) {
      console.error('[socket] status sync failed', e)
    }
  }

  async updateStatus(status) {
    if (!this.activity) throw new Error('Not connected')
    return this.activity.sendWithAck('updateStatus', { status })
  }

  requestSync() {
    this.handlers.get('sync:requested')?.forEach((fn) => fn())
  }

  async sendMessage(type, chatId, content) {
    debug('->', 'sendMessage', { type, chatId, content })
    return this.channel.sendWithAck('sendMessage', { type, chatId, content })
  }

  async sendTyping(type, chatId, content) {
    if (!this.channel) return
    return this.channel.sendWithAck('typing:update', { type, chatId, content })
  }

  async sendTypingStop(type, chatId) {
    if (!this.channel) return
    return this.channel.sendWithAck('typing:stop', { type, chatId })
  }

  async leave() {
    await this.channel?.unsubscribe()
    await this.activity?.unsubscribe()
    this.channel = this.activity = null
    socketManager.disconnect()
  }
}
export default new RealtimeService()