import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import DirectChat from '#models/direct_chat'
import User from '#models/user'
import Channel from '#models/channel'
import Message from '#models/message'
import { emitToUsers, channelMemberIds } from '#services/realtime'

export default class ChatsController {
  async index({ auth }: HttpContext) {
    const me = auth.use('api').getUserOrFail()

    const affectedUserIds = await this.deleteInactiveChannels()
    if (affectedUserIds.length) {
      emitToUsers(affectedUserIds, 'chats:changed', () => ({}))
    }

    const channels = await me.related('channels').query().wherePivot('is_banned', false)
    const directChats = await DirectChat.query()
      .where('userId1', me.id)
      .orWhere('userId2', me.id)
      .preload('chatter1')
      .preload('chatter2')
    const directChatMemberships = await db
      .from('direct_chat_users')
      .where('user_id', me.id)
      .whereIn(
        'direct_chat_id',
        directChats.map((chat) => chat.id)
      )
      .select('direct_chat_id', 'is_new')
    const newDirectChatIds = new Set(
      directChatMemberships
        .filter((membership) => membership.is_new)
        .map((membership) => membership.direct_chat_id)
    )

    return {
      directChats: directChats.map((chat) => {
        const other = chat.userId1 === me.id ? chat.chatter2 : chat.chatter1
        return {
          id: chat.id,
          userId: other.id,  
          name: [other.firstName, other.lastName].filter(Boolean).join(' ') || other.nickname,
          hasNickname: true,
          nickname: other.nickname,
          avatar: null,
          isOnline: 0,
          unreadCount: 0,
          new: newDirectChatIds.has(chat.id),
        }
      }),
      channels: await Promise.all(channels.map((c) => this.channelPayload(c, me))),
    }
  }

  private async deleteInactiveChannels() {
    return db.transaction(async (trx) => {
      const staleChannels = await trx
        .from('channels')
        .whereRaw(
          `COALESCE(
            (
              SELECT MAX(datetime(messages.created_at))
              FROM messages
              WHERE messages.channel_id = channels.id
                AND messages.chat_type = ?
            ),
            datetime(channels.created_at)
          ) < datetime('now', '-30 days')`,
          [false]
        )
        .select('channels.id')

      const channelIds = staleChannels.map(({ id }) => Number(id))
      if (!channelIds.length) return []

      const members = await trx
        .from('channel_users')
        .whereIn('channel_id', channelIds)
        .select('user_id')

      await trx
        .from('messages')
        .whereIn('channel_id', channelIds)
        .where('chat_type', false)
        .delete()
      await trx.from('kick_directions').whereIn('channel_id', channelIds).delete()
      await trx.from('channel_users').whereIn('channel_id', channelIds).delete()
      await trx.from('channels').whereIn('id', channelIds).delete()

      return [...new Set(members.map(({ user_id }) => Number(user_id)))]
    })
  }

  async storeDirect({ auth, request, response }: HttpContext) {
    const me = auth.use('api').getUserOrFail()
    const nickname = String(request.input('nickname', '')).trim().replace(/^@/, '')
    if (!nickname) return response.badRequest({ message: 'Nickname is required' })

    const other = await User.query()
      .whereRaw('LOWER(nickname) = ?', [nickname.toLowerCase()])
      .first()
    if (!other) return response.notFound({ message: 'User not found' })
    if (other.id === me.id) return response.badRequest({ message: 'You cannot chat with yourself' })

    const [u1, u2] = me.id < other.id ? [me.id, other.id] : [other.id, me.id]
    const chat = await db.transaction(async (trx) => {
      let existingChat = await DirectChat.query({ client: trx })
        .where('userId1', u1)
        .where('userId2', u2)
        .first()
      const isNewChat = !existingChat

      if (!existingChat) {
        existingChat = await DirectChat.create({ userId1: u1, userId2: u2 }, { client: trx })
      }

      for (const userId of [me.id, other.id]) {
        const membership = await trx
          .from('direct_chat_users')
          .where('direct_chat_id', existingChat.id)
          .where('user_id', userId)
          .first()

        if (!membership) {
          await trx.table('direct_chat_users').insert({
            direct_chat_id: existingChat.id,
            user_id: userId,
            is_new: isNewChat && userId !== me.id,
          })
        } else if (userId === me.id && membership.is_new) {
          await trx
            .from('direct_chat_users')
            .where('direct_chat_id', existingChat.id)
            .where('user_id', me.id)
            .update({ is_new: false, updated_at: new Date() })
        }
      }

      return existingChat
    })
    emitToUsers([other.id], 'chats:changed', () => ({}))
    return {
      chat: {
        id: chat.id,
        userId: other.id,
        name: [other.firstName, other.lastName].filter(Boolean).join(' ') || other.nickname,
        hasNickname: true,
        nickname: other.nickname,
        avatar: null,
        isOnline: 0,
        unreadCount: 0,
        new: false,
      },
    }
  }

  async markDirectChatRead({ auth, params, response }: HttpContext) {
    const me = auth.use('api').getUserOrFail()
    const chatId = Number(params.id)

    if (!Number.isInteger(chatId) || chatId <= 0) {
      return response.badRequest({ message: 'Invalid chat id' })
    }

    const chat = await DirectChat.query()
      .where('id', chatId)
      .where((query) => query.where('userId1', me.id).orWhere('userId2', me.id))
      .first()

    if (!chat) return response.notFound({ message: 'Chat not found' })

    await db
      .from('direct_chat_users')
      .where('direct_chat_id', chatId)
      .where('user_id', me.id)
      .update({ is_new: false, updated_at: new Date() })

    return { new: false }
  }

  async markChannelRead({ auth, params, response }: HttpContext) {
    const me = auth.use('api').getUserOrFail()
    const channelId = Number(params.id)

    if (!Number.isInteger(channelId) || channelId <= 0) {
      return response.badRequest({ message: 'Invalid channel id' })
    }

    const membership = await db
      .from('channel_users')
      .where('channel_id', channelId)
      .where('user_id', me.id)
      .where('is_banned', false)
      .first()

    if (!membership) return response.notFound({ message: 'Channel not found' })

    await db
      .from('channel_users')
      .where('channel_id', channelId)
      .where('user_id', me.id)
      .update({ is_new: false, updated_at: new Date() })

    return { new: false }
  }

  async searchUsers({ auth, request }: HttpContext) {
    const me = auth.use('api').getUserOrFail()
    const search = String(request.input('search', '')).trim().slice(0, 20)
    if (!search) return { nicknames: [] }

    const users = await User.query()
      .whereNot('id', me.id)
      .whereNotNull('nickname')
      .whereRaw('LOWER(nickname) LIKE ?', [`%${search.toLowerCase()}%`])
      .orderBy('nickname')
      .limit(50)

    return {
      nicknames: users
        .map((user) => user.nickname)
        .filter((nickname): nickname is string => nickname !== null),
    }
  }

  async storeChannel({ auth, request, response }: HttpContext) {
    const me = auth.use('api').getUserOrFail()
    const name = String(request.input('name', '')).trim()
    const isPrivate = request.input('isPrivate') === true
    const membersInput: unknown = request.input('members', [])

    if (!name) {
      return response.badRequest({ message: 'Channel name is required' })
    }

    if (
      !Array.isArray(membersInput) ||
      membersInput.some((member: unknown) => typeof member !== 'string')
    ) {
      return response.badRequest({ message: 'Members must be a list of nicknames' })
    }

    const memberNicknames = [
      ...new Set(
        membersInput
          .map((nickname: string) => nickname.trim().replace(/^@/, '').toLowerCase())
          .filter(Boolean)
      ),
    ]

    if (memberNicknames.length > 50) {
      return response.badRequest({ message: 'A channel can have at most 50 invited members' })
    }

    const existingChannel = await Channel.query()
      .whereRaw('LOWER(name) = ?', [name.toLowerCase()])
      .first()

    if (existingChannel) {
      return response.conflict({ message: 'A channel with this name already exists' })
    }

    const members = memberNicknames.length
      ? await User.query().whereRaw(
          `LOWER(nickname) IN (${memberNicknames.map(() => '?').join(', ')})`,
          memberNicknames.map((nickname) => nickname.toLowerCase())
        )
      : []

    if (members.length !== memberNicknames.length) {
      return response.notFound({ message: 'One or more members were not found' })
    }
    const channel = await this.createChannelWithAdmin(
      name,
      isPrivate,
      me.id,
      members.map((m) => m.id)
    )
    await this.notifyChannel(channel.id)
    return { channel: await this.channelPayload(channel, me) }
    
  }
  async addChannelMember({auth, params, request, response}: HttpContext){
    const user = auth.use('api').getUserOrFail()
    const channelId = Number(params.id)
    const nickname = String(request.input('nickname', '')).trim().replace(/^@/, '')

    if (!Number.isInteger(channelId) || channelId <= 0){
      return response.badRequest({message: 'invalid channel id'})
    }

    if (!nickname) {
      return response.badRequest({message: 'no nickname, nickname is required'})
    }

    const channel = await Channel.find(channelId)
    if(!channel) return response.badRequest({message: 'no channel found'})

    const inviterMembership = await db.from('channel_users').where('channel_id', channelId).where('user_id', user.id).first()

    if (!inviterMembership) return response.forbidden({message: 'must be a channel member to invite another user'})
    if (channel.isPrivate && !inviterMembership.is_admin) return response.forbidden({message: 'only admins can invite another user'})
    if (inviterMembership.is_banned) {
      return response.forbidden({ message: 'you are banned from this channel' })
    }  
    const newUser = await User.query().whereRaw('LOWER(nickname) = ?', [nickname.toLowerCase()]).first()

    if (!newUser) return response.notFound({message: 'user not found'})

    const existingMembership = await db.from('channel_users')
      .where('channel_id', channelId).where('user_id', newUser.id).first()

    let restored = false
    if (existingMembership) {
      if (!existingMembership.is_banned) {
        return response.conflict({ message: 'User is already a channel member' })
      }
      if (!inviterMembership.is_admin) {
        return response.forbidden({ message: 'only admins can restore access of a banned user' })
      }
      await db.from('channel_users')
        .where('channel_id', channelId).where('user_id', newUser.id)
        .update({ is_banned: false, is_new: true })
      await db.from('kick_directions')
        .where('channel_id', channelId).where('kicked_id', newUser.id).delete()
      restored = true
    } else {
      await db.table('channel_users').insert({
        channel_id: channelId, user_id: newUser.id, is_admin: false, is_new: true,
      })
    }
    const systemMessage = await this.createSystemMessage(
      channelId,
      restored
        ? `${newUser.nickname ?? newUser.email} access was restored in the channel ${channel.name}`
        : `${newUser.nickname ?? newUser.email} was added to the channel ${channel.name}`,
      user.id
    )
    await this.notifyChannel(channelId, systemMessage, [newUser.id])
    return {
      member: {
        id: newUser.id,
        name: newUser.nickname ?? newUser.email,
        isOnline: 0,
        admin: false,
      },
      systemMessage: systemMessage,
    }
  }

  async revokeUser({ auth, response, params, request}: HttpContext){
    const user = auth.use('api').getUserOrFail()
    const channelId = Number(params.id)
    const nickname = String(request.input('nickname', '')).trim().replace(/^@/, '')

    if (!Number.isInteger(channelId) || channelId <= 0){
      return response.badRequest({message: 'invalid channel id'})
    }

    if (!nickname) {
      return response.badRequest({message: 'no nickname, nickname is required'})
    }

    const channel = await Channel.find(channelId)
    if(!channel) return response.badRequest({message: 'no channel found'})

    const isAdminInChannelCheck = await db
      .from('channel_users')
      .where('channel_id', channelId)
      .where('user_id', user.id)
      .first()

    if (!isAdminInChannelCheck?.is_admin) {
      return response.forbidden({ message: 'only channel admins can revoke members' })
    }

     const target = await User.query()
      .whereRaw('LOWER(nickname) = ?', [nickname.toLowerCase()])
      .first()

    if (!target) {
      return response.notFound({ message: 'user not found' })
    }
    if (target.id === user.id) {
      return response.badRequest({ message: 'use /cancel to delete/leave your own channel' })
    }

    const targetUser = await db.from('channel_users').where('channel_id', channelId).where('user_id', target.id).first()

    if (!targetUser) return response.notFound({message: 'user has not been found'})

    const systemMessage = await db.transaction(async (trx) => {
      await trx.from('channel_users').where('channel_id', channelId).where('user_id', target.id).delete()
      return this.createSystemMessage(
        channelId,
        `${target.nickname ?? target.email} was removed from the channel ${channel.name}`,
        user.id,
        trx
      )
    })
    await this.notifyChannel(channelId, systemMessage, [target.id])
    return {
      member: {
        id: target.id,
        name: target.nickname ?? target.email,
      },
      systemMessage: systemMessage,
  }
}

  async destroyChannel({ auth, response, params }: HttpContext){
    const user = auth.use('api').getUserOrFail()
    const channelId = Number(params.id)

    if (!Number.isInteger(channelId) || channelId <= 0) return response.badRequest({message: 'invalid channel id'})
    
    const channel = await Channel.find(channelId)
    if (!channel) return response.notFound({message: 'channel is not found'})

    const isInChat = await db.from('channel_users').where('channel_id', channelId).where('user_id', user.id).first()

    if(!isInChat || !isInChat.is_admin) {
      return response.forbidden({message: 'only admins can delete channel'})
    }
    const memberIds = await channelMemberIds(channelId)
    await db.transaction(async (trx) => {
      await trx.from('messages').where('channel_id', channelId).where('chat_type', false).delete()
      await trx.from('channel_users').where('channel_id', channelId).delete()
      await trx.from('channels').where('id', channelId).delete()
    })
    emitToUsers(memberIds, 'chats:changed', () => ({}))
    return {message: 'channel closed/deleted successfully'}
  }

  async cancelSub ({auth, response, params}: HttpContext) {
    const user = auth.use('api').getUserOrFail()
    const channelId = Number(params.id)

    if (!Number.isInteger(channelId) || channelId <= 0) return response.badRequest({message: 'invalid channel id'})
    
    const channel = await Channel.find(channelId)
    if (!channel) return response.notFound({message: 'channel is not found'})

    const sub = await db.from('channel_users').where('user_id', user.id).where('channel_id', channelId).first()
    if(!sub) return response.forbidden({message: 'you are not a member'})

    if (sub.is_admin) {
      const memberIds = await channelMemberIds(channelId) 
      await db.transaction(async (trx) => {
        await trx
          .from('messages')
          .where('channel_id', channelId)
          .where('chat_type', false)
          .delete()
        
        await trx.from('channel_users').where('channel_id', channelId).delete()
        await trx.from('channels').where('id', channelId).delete()
      })
      emitToUsers(memberIds, 'chats:changed', () => ({}))
      return {message: 'channel deleted successfully'}
    }

    await db.from('channel_users').where('channel_id', channelId).where('user_id', user.id).delete()
    await this.notifyChannel(channelId, undefined, [user.id])
    return {message: 'you left the channel'}
  }
  async kickUser({ auth, response, params, request }: HttpContext) {
    const me = auth.use('api').getUserOrFail()
    const channelId = Number(params.id)
    const nickname = String(request.input('nickname', '')).trim().replace(/^@/, '')

    if (!Number.isInteger(channelId) || channelId <= 0) {
      return response.badRequest({ message: 'invalid channel id' })
    }
    if (!nickname) return response.badRequest({ message: 'nickname is required' })

    const channel = await Channel.find(channelId)
    if (!channel) return response.notFound({ message: 'channel not found' })

    const myMembership = await db.from('channel_users')
      .where('channel_id', channelId).where('user_id', me.id).first()
    if (!myMembership || myMembership.is_banned) {
      return response.forbidden({ message: 'you are not a member of this channel' })
    }

    const target = await User.query().whereRaw('LOWER(nickname) = ?', [nickname.toLowerCase()]).first()
    if (!target) return response.notFound({ message: 'user not found' })
    if (target.id === me.id) return response.badRequest({ message: 'you cannot kick yourself' })

    const targetMembership = await db.from('channel_users')
      .where('channel_id', channelId).where('user_id', target.id).first()
    if (!targetMembership || targetMembership.is_banned) {
      return response.notFound({ message: 'user is not an active member of this channel' })
    }
    if (targetMembership.is_admin) {
      return response.forbidden({ message: 'admin cannot be kicked' })
    }

    const KICKS_TO_BAN = 3
    let banned = false
    let votes = 0

    if (myMembership.is_admin) {
      banned = true
    } else {
      const already = await db.from('kick_directions')
        .where('channel_id', channelId)
        .where('kicked_id', target.id)
        .where('kicker_id', me.id)
        .first()
      if (already) return response.conflict({ message: 'you already kicked this user' })

      await db.table('kick_directions').insert({
        channel_id: channelId,
        kicked_id: target.id,
        kicker_id: me.id,
        created_at: new Date(),
        updated_at: new Date(),
      })

      const [{ total }] = await db.from('kick_directions')
        .where('channel_id', channelId)
        .where('kicked_id', target.id)
        .count('* as total')
      votes = Number(total)
      banned = votes >= KICKS_TO_BAN
    }

    if (banned) {
      await db.from('channel_users')
        .where('channel_id', channelId).where('user_id', target.id)
        .update({ is_banned: true })
    }

    const name = target.nickname ?? target.email
    const systemMessage = await this.createSystemMessage(
      channelId,
      banned
        ? `${name} was banned from the channel ${channel.name}`
        : `${name} was kicked by ${me.nickname ?? me.email} (${votes}/${KICKS_TO_BAN})`,
      me.id
    )
    await this.notifyChannel(channelId, systemMessage, [target.id])
    return {
      banned,
      votes,
      member: { id: target.id, name },
      systemMessage: systemMessage,
    }
  }
  private async createChannelWithAdmin(
    name: string,
    isPrivate: boolean,
    adminId: number,
    memberIds: number[] = []
  ) {
    return db.transaction(async (trx) => {
      const ch = await Channel.create({ name, isPrivate }, { client: trx })
      await trx.table('channel_users').insert([
        { channel_id: ch.id, user_id: adminId, is_admin: true, is_new: false },
        ...memberIds.map((id) => ({ channel_id: ch.id, user_id: id, is_admin: false, is_new: true })),
      ])
      return ch
    })
  }

  private async channelPayload(channel: Channel, me: User) {
    const members = await db
      .from('channel_users')
      .join('users', 'users.id', 'channel_users.user_id')
      .where('channel_users.channel_id', channel.id)
      .where('channel_users.is_banned', false)
      .select(
        'users.id',
        'users.nickname',
        'users.email',
        'channel_users.is_admin',
        'channel_users.is_new'
      )
    const votes = await db.from('kick_directions').where('channel_id', channel.id)
    const myMembership = members.find((member) => member.id === me.id)

    return {
      id: channel.id,
      name: channel.name,
      isPrivate: Boolean(channel.isPrivate),
      unreadCount: 0,
      onlineCount: 0,
      new: Boolean(myMembership?.is_new),
      usersList: members.map((u) => ({
        id: u.id,
        name: u.nickname ?? u.email,
        isOnline: 0,
        admin: Boolean(u.is_admin),
        isMe: u.id === me.id,
        kickVotes: votes.filter((v) => v.kicked_id === u.id).length,
        kickedByMe: votes.some((v) => v.kicked_id === u.id && v.kicker_id === me.id),
      })),
    }
  }

  private async createSystemMessage(
    channelId: number,
    content: string,
    createdBy: number,
    client?: any
  ) {
    const m = await Message.create(
      { channelId, chatType: false, content, createdBy, isSystem: true },
      client ? { client } : undefined
    )
    return {
      id: m.id,
      content: m.content,
      createdAt: m.createdAt?.toISO(),
      mine: false,
      sender: 'ZCHAT SYSTEM',
      isSystem: true,
    }
  }
  async joinChannel({ auth, request, response }: HttpContext) {
    const me = auth.use('api').getUserOrFail()
    const name = String(request.input('name', '')).trim()
    const wantsPrivate = request.input('isPrivate') === true

    if (!name) return response.badRequest({ message: 'Channel name is required' })
    if (name.length > 50) return response.badRequest({ message: 'Channel name is too long' })

    const existing = await Channel.query().whereRaw('LOWER(name) = ?', [name.toLowerCase()]).first()

    if (!existing) {
      const created = await this.createChannelWithAdmin(name, wantsPrivate, me.id)
      await this.notifyChannel(created.id)
      return { created: true, channel: await this.channelPayload(created, me) }
    }

    const membership = await db
      .from('channel_users')
      .where('channel_id', existing.id)
      .where('user_id', me.id)
      .first()

    if (membership?.is_banned) {
      return response.forbidden({ message: 'you are banned from this channel' })
    }

    let systemMessage = null
    if (!membership) {
      if (existing.isPrivate) {
        return response.forbidden({ message: 'this channel is private, you need an invite' })
      }
      await db.table('channel_users').insert({
        channel_id: existing.id,
        user_id: me.id,
        is_admin: false,
        is_new: false,
      })
      systemMessage = await this.createSystemMessage(
        existing.id,
        `${me.nickname ?? me.email} joined the channel ${existing.name}`,
        me.id
      )
    }
    await this.notifyChannel(existing.id, systemMessage ?? undefined)
    return { created: false, channel: await this.channelPayload(existing, me), systemMessage }
  }
  private async notifyChannel(channelId: number, systemMessage?: object, extraUserIds: number[] = []) {
    const ids = await channelMemberIds(channelId)
    if (systemMessage) {
      emitToUsers(ids, 'message:new', () => ({ type: 'channel', chatId: channelId, message: systemMessage }))
    }
    emitToUsers([...ids, ...extraUserIds], 'chats:changed', () => ({}))
  }


}
