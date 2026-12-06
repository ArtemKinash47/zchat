<template>
  <q-page class="conversation-page" :style-fn="pageStyleFn">
    <div class="title_bar">
      <q-bar class="bg-secondary text-white">
        <div class="title_conv text-h5">
          {{ chatName || 'Select a conversation' }}
        </div>
        <q-btn class="justify-end bg-primary" round icon="more_horiz" @click="ChatInfoOpen = true" />
      </q-bar>
    </div>

    <q-scroll-area ref="messagesScrollArea" class="messages-scroll-area">
      <q-infinite-scroll
        ref="messageHistory"
        reverse
        :scroll-target="messagesScrollArea"
        @load="onLoad"
      >
        <template #loading>
          <div class="row justify-center q-my-md">
            <q-spinner-pie color="primary" size="40px" />
          </div>
        </template>
        <div class="messages">
          <q-chat-message
            v-for="message in msgs"
            :key="message.id"
            :avatar="message.avatar"
            :name="message.sender"
            :stamp="message.time"
            :sent="message.sender === 'You'"
            :bg-color="message.sender === 'You' ? 'secondary' : message.sender === 'ZCHAT SYSTEM' ? 'info' : message.mentionsMe ? 'accent' : 'primary'"
            :text-color="message.sender === 'ZCHAT SYSTEM' ? 'warning' : 'white'"
          >
            <template #default>
              <span>
                <span
                  v-for="(part, index) in messageParts(message.text)"
                  :key="index"
                  :class="{ 'chat-mention': part.isMention }"
                >{{ part.text }}
                </span>
              </span>
            </template>
          </q-chat-message>
        </div>
      </q-infinite-scroll>
    </q-scroll-area>

    <div class="typing-area">
      <div v-if="activeTypists.length > 0" class="typing-status">
        <q-spinner-facebook color="secondary" />
        <span>
          <template v-for="(t, i) in activeTypists" :key="t.userId">
            <a href="#" class="typing-name" @click.prevent="openDraft(t.userId)">{{ t.nickname }}</a>
            <span v-if="i < activeTypists.length - 1">, </span>
          </template>
          {{ activeTypists.length === 1 ? 'is' : 'are' }} typing...
        </span>
      </div>
      <div v-else-if="text.length > 0" class="typing-status">
        <q-spinner-facebook color="secondary" />
        <span>You are typing...</span>
      </div>
      <q-list
        v-if="text.startsWith('/') && !commandSelected"
        class="command-list text-subtitle2 text-grey-7"
      >
        <Commands
          v-for="(info, command) in filCommandInfo"
          :key="command"
          :name="command"
          :info="info"
          @select="selectCommand"
        />
      </q-list>
    </div>

    <q-input
      v-model="text"
      outlined
      class="message-input"
      label="Message"
      color="accent"
      placeholder="Type a message"
      @update:model-value="onTextChanged"
      @keydown.enter.exact.prevent="sendMessage"
    >
      <template #append>
        <div class="composer-icons">
          <q-btn icon="send" flat @click="sendMessage" />
        </div>
      </template>
    </q-input>
  </q-page>

  <ChatInfo
    v-model="ChatInfoOpen"
    v-model:is-private="channelIsPrivate"
    :chat-type="channelType"
    :chat-name="chatName"
    :chat-nickname="chatNickname"
    :chat-avatar="chatAvatar"
    :participants="channelParticipants"
    @add-member="inviteMember"
    @kick-member="kickMember"
    @leave="leaveChannel"
  />

  <q-dialog v-model="draftDialogOpen">
    <q-card v-if="previewingTypist" class="draft-card">
      <q-card-section class="row items-center q-pb-sm">
        <div class="text-h6">{{ previewingTypist.nickname }} is typing</div>
        <q-space />
        <q-btn icon="close" flat round dense aria-label="Close draft preview" @click="draftDialogOpen = false" />
      </q-card-section>
      <q-card-section class="q-pt-none">
        <div class="text-caption text-grey-7 q-mb-sm">Live draft — updates as they type</div>
        <div class="draft-preview">{{ previewingTypist.content || '(empty)' }}</div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, inject, nextTick, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'
import Commands from './Commands.vue'
import ChatInfo from './ChatInfo.vue'
import realtime from '@/services/RealtimeService'

const $q = useQuasar()
const route = useRoute()
const router = useRouter()

const text = ref('')
const commandSelected = ref(false)
const channelLinks = inject('channelLinks', ref([]))
const chatLinks = inject('chatLinks', ref([]))
const upsertChannel = inject('upsertChannel')
const messagesScrollArea = ref(null)
const messageHistory = ref(null)
const ChatInfoOpen = ref(false)

function scrollMessagesToBottom() {
  nextTick(() => {
    requestAnimationFrame(() => {
      const scrollArea = messagesScrollArea.value
      const scrollTarget = scrollArea?.getScrollTarget()
      if (scrollTarget) {
        scrollArea.setScrollPosition('vertical', scrollTarget.scrollHeight)
      }
    })
  })
}

function selectCommand(command) {
  text.value = command
  commandSelected.value = true
}

function onTextChanged() {
  commandSelected.value = false
}

const queryString = (value) => (typeof value === 'string' ? value : '')
const channelQuery = computed(() => queryString(route.query.channel))
const nameQuery = computed(() => queryString(route.query.name))
const normalize = (value) => value.trim().replace(/^@/, '').toLowerCase()

const currentChannel = computed(() =>
  channelQuery.value
    ? channelLinks.value.find(({ name }) => name === channelQuery.value)
    : undefined,
)

const directChat = computed(() => {
  if (!nameQuery.value) return null
  const target = normalize(nameQuery.value)
  return (
    chatLinks.value.find(({ name, nickname }) =>
      [name, nickname].some((id) => typeof id === 'string' && normalize(id) === target),
    ) ?? null
  )
})

const chatName = computed(() =>
  channelQuery.value || (directChat.value?.name ?? nameQuery.value),
)

const chatNickname = computed(() => directChat.value?.nickname ?? '')

const channelType = computed(() => {
  if (channelQuery.value) return 2
  if (nameQuery.value) return 1
  return null
})

const chatAvatar = computed(() =>
  channelQuery.value ? (currentChannel.value?.avatar ?? '') : (directChat.value?.avatar ?? ''),
)

const channelParticipants = computed(() =>
  (currentChannel.value?.usersList ?? []).map((member, index) =>
    typeof member === 'string' ? { id: index, name: member } : { id: index, ...member },
  ),
)

const channelIsPrivate = computed({
  get: () => currentChannel.value?.isPrivate ?? false,
  set: (value) => {
    if (currentChannel.value) currentChannel.value.isPrivate = value
  },
})

const API_URL = 'http://localhost:3333/api/v1/account'
const PAGE_SIZE = 20
const MY_AVATAR = 'https://cdn.quasar.dev/img/avatar4.jpg'

const messagesByConversation = ref({})
const hasMoreByConversation = ref({})
let sysMsgCounter = 0

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` })

const activeConversation = computed(() => {
  if (channelQuery.value && currentChannel.value?.id) {
    return { key: `channel:${currentChannel.value.id}`, type: 'channel', id: currentChannel.value.id }
  }
  if (nameQuery.value && directChat.value?.id) {
    return { key: `direct:${directChat.value.id}`, type: 'direct', id: directChat.value.id }
  }
  return null
})

const msgs = computed(() => {
  const conv = activeConversation.value
  return conv ? (messagesByConversation.value[conv.key] ?? []) : []
})

function formatTime(iso) {
  return iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
}

function mapMessage(m) {
  return {
    id: m.id,
    sender: m.isSystem ? 'ZCHAT SYSTEM' : m.mine ? 'You' : m.sender,
    text: m.content,
    time: formatTime(m.createdAt),
    avatar: m.mine && !m.isSystem ? MY_AVATAR : undefined,
    mentionsMe: Boolean(m.mentionsMe),
  }
}

async function fetchMessages(conv, before) {
  const params = new URLSearchParams({ type: conv.type, limit: PAGE_SIZE })
  if (before) params.set('before', before)
  const res = await fetch(`${API_URL}/chats/${conv.id}/messages?${params}`, { headers: authHeaders() })
  if (!res.ok) throw new Error(`messages ${res.status}`)
  return res.json()
}

async function onLoad(_index, done) {
  const conv = activeConversation.value
  if (!conv || hasMoreByConversation.value[conv.key] === false) return done(true)

  const list = messagesByConversation.value[conv.key] ?? []
  const oldestId = list.find((m) => typeof m.id === 'number')?.id
  try {
    const data = await fetchMessages(conv, oldestId)
    messagesByConversation.value[conv.key] = [...data.messages.map(mapMessage), ...list]
    hasMoreByConversation.value[conv.key] = data.hasMore
    done(!data.hasMore)
  } catch (e) {
    console.error(e)
    done(true)
  }
}

function addMessage(key, raw) {
  const list = messagesByConversation.value[key] ?? []
  if (list.some((m) => m.id === raw.id)) return
  messagesByConversation.value[key] = [...list, mapMessage(raw)]
}
function pushMessage(conv, systemMessage) {
  addMessage(conv.key, systemMessage)
}

function onSocketMessage({ type, chatId, message }) {
  const key = `${type}:${chatId}`
  addMessage(key, message)

  if (!message.mine) {
    const isActiveConversation = activeConversation.value?.key === key
    const link = (type === 'channel' ? channelLinks : chatLinks).value.find((c) => c.id === chatId)
    if (!isActiveConversation && link) {
      link.unreadCount = (link.unreadCount ?? 0) + 1
    }

    const mentionsOnly = localStorage.getItem('mentionsOnlyNotifications') === 'true'
    if (localStorage.getItem('myStatus') === 'dnd' || (mentionsOnly && !message.mentionsMe)) {
      return
    }

    const title =
      type === 'channel'
        ? link?.name
          ? `New message in #${link.name}`
          : 'New channel message'
        : 'New direct message'
    const body = `${message.sender}: ${message.content}`
    const pageFocused = document.visibilityState === 'visible' && document.hasFocus()

    if (!pageFocused && window.Notification?.permission === 'granted') {
      try {
        new window.Notification(title, { body })
      } catch (error) {
        console.error('Could not show browser notification:', error)
      }
    } else if (pageFocused && !isActiveConversation) {
      $q.notify({
        type: 'info',
        position: 'top-right',
        timeout: 5000,
        caption: title,
        message: body,
      })
    }
  }
}

async function refreshActiveMessages() {
  const conv = activeConversation.value
  if (!conv) return
  const existing = messagesByConversation.value[conv.key] ?? []
  try {
    const data = await fetchMessages(conv, null)
    const fresh = data.messages.map(mapMessage)
    const existingIds = new Set(existing.map((m) => m.id))
    const newOnes = fresh.filter((m) => !existingIds.has(m.id))
    if (newOnes.length > 0) {
      messagesByConversation.value[conv.key] = [...existing, ...newOnes]
      scrollMessagesToBottom()
    }
  } catch (e) {
    console.error('[sync] refresh failed', e)
  }
}

const TYPING_THROTTLE_MS = 100
const TYPING_EXPIRE_MS = 3000

const typists = ref(new Map())
const previewingUserId = ref(null)
const draftDialogOpen = ref(false)

const activeTypists = computed(() => {
  const conv = activeConversation.value
  if (!conv) return []
  return [...typists.value.values()].filter((t) => t.type === conv.type && t.chatId === conv.id)
})

const previewingTypist = computed(() => {
  if (!previewingUserId.value) return null
  return typists.value.get(previewingUserId.value) ?? null
})

function openDraft(userId) {
  previewingUserId.value = userId
  draftDialogOpen.value = true
}

watch(draftDialogOpen, (open) => {
  if (!open) previewingUserId.value = null
})

watch(activeTypists, (list) => {
  if (previewingUserId.value && !list.some((t) => t.userId === previewingUserId.value)) {
    draftDialogOpen.value = false
    previewingUserId.value = null
  }
})

function onTypingUpdate({ type, chatId, userId, nickname, content }) {
  const existing = typists.value.get(userId)
  if (existing?.timeout) clearTimeout(existing.timeout)

  const timeout = setTimeout(() => {
    typists.value.delete(userId)
    typists.value = new Map(typists.value)
  }, TYPING_EXPIRE_MS)

  typists.value.set(userId, { type, chatId, userId, nickname, content, timeout })
  typists.value = new Map(typists.value)
}

function onTypingStop({ userId }) {
  const existing = typists.value.get(userId)
  if (existing?.timeout) clearTimeout(existing.timeout)
  typists.value.delete(userId)
  typists.value = new Map(typists.value)
}

let typingSendTimer = null
let lastTypingSentAt = 0

function sendTypingNow(conv, content) {
  lastTypingSentAt = Date.now()
  realtime.sendTyping(conv.type, conv.id, content).catch(() => {})
}

function sendTypingStopNow(conv) {
  if (typingSendTimer) {
    clearTimeout(typingSendTimer)
    typingSendTimer = null
  }
  lastTypingSentAt = 0
  realtime.sendTypingStop(conv.type, conv.id).catch(() => {})
}

watch(text, (newVal) => {
  const conv = activeConversation.value
  if (!conv) return
  if (!realtime.channel) return
  if (newVal.startsWith('/')) return

  if (newVal.length === 0) {
    sendTypingStopNow(conv)
    return
  }

  const now = Date.now()
  const elapsed = now - lastTypingSentAt

  if (elapsed >= TYPING_THROTTLE_MS) {
    sendTypingNow(conv, newVal)
  } else {
    if (typingSendTimer) clearTimeout(typingSendTimer)
    typingSendTimer = setTimeout(() => {
      typingSendTimer = null
      const current = activeConversation.value
      if (current && text.value) sendTypingNow(current, text.value)
    }, TYPING_THROTTLE_MS - elapsed)
  }
})

watch(
  () => activeConversation.value?.key,
  (newKey, oldKey) => {
    if (oldKey && oldKey !== newKey) {
      const [oldType, oldId] = oldKey.split(':')
      if (realtime.channel) {
        realtime.sendTypingStop(oldType, Number(oldId)).catch(() => {})
      }
      if (typingSendTimer) { clearTimeout(typingSendTimer); typingSendTimer = null }
      lastTypingSentAt = 0
      if (text.value) text.value = ''
    }
    nextTick(() => {
      messageHistory.value?.reset()
      messageHistory.value?.resume()
    })
  },
)

watch(() => msgs.value.at(-1)?.id, scrollMessagesToBottom, { flush: 'post' })

async function kickMember(nickname) {
  const conv = activeConversation.value
  if (!conv || conv.type !== 'channel' || !currentChannel.value) {
    $q.notify({ type: 'warning', message: 'You can only kick users in a channel' })
    return false
  }
  try {
    const res = await fetch(`${API_URL}/channels/${conv.id}/kick`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname }),
    })
    const body = await res.json()
    if (!res.ok) {
      throw new Error(body.errors?.[0]?.message || body.message || `kick failed (${res.status})`)
    }
    const channel = currentChannel.value
    if (body.banned) {
      channel.usersList = (channel.usersList ?? []).filter((u) => u.id !== body.member.id)
    } else {
      const member = (channel.usersList ?? []).find((u) => u.id === body.member.id)
      if (member) {
        member.kickVotes = body.votes
        member.kickedByMe = true
      }
    }
    pushMessage(conv, body.systemMessage)
    return true
  } catch (error) {
    console.error('Kick failed:', error)
    $q.notify({ type: 'negative', message: error.message })
    return false
  }
}

async function inviteMember(nickname) {
  const conv = activeConversation.value
  if (!conv || conv.type !== 'channel' || !currentChannel.value) {
    $q.notify({ type: 'warning', message: 'You can only invite users to a channel' })
    return false
  }
  try {
    const res = await fetch(`${API_URL}/channels/${conv.id}/members`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: nickname.replace(/^@/, '') }),
    })
    const body = await res.json()
    if (!res.ok) {
      throw new Error(body.errors?.[0]?.message || body.message || `invite failed (${res.status})`)
    }
    const channel = currentChannel.value
    channel.usersList ??= []
    if (!channel.usersList.some((u) => u.id === body.member.id)) {
      channel.usersList.push({ ...body.member, kickVotes: 0, kickedByMe: false, isMe: false })
    }
    pushMessage(conv, body.systemMessage)
    return true
  } catch (error) {
    console.error('Invite failed:', error)
    $q.notify({ type: 'negative', message: error.message })
    return false
  }
}

async function leaveChannel() {
  const conv = activeConversation.value
  if (!conv || conv.type !== 'channel') return
  try {
    const res = await fetch(`${API_URL}/channels/${conv.id}/cancelsub`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.errors?.[0]?.message || body.message || `leave failed (${res.status})`)

    channelLinks.value = channelLinks.value.filter((c) => c.id !== conv.id)
    await router.push({ path: '/' })
    $q.notify({ type: 'positive', message: body.message })
  } catch (error) {
    $q.notify({ type: 'negative', message: error.message })
  }
}

async function api(path, method = 'GET', body) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { ...authHeaders(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json()
  if (!res.ok) {
    throw new Error(data.errors?.[0]?.message || data.message || `request failed (${res.status})`)
  }
  return data
}

async function joinChannel(name, isPrivate) {
  try {
    const body = await api('/channels/join', 'POST', { name, isPrivate })
    upsertChannel(body.channel)
    await router.push({ path: '/', query: { channel: body.channel.name } })
    if (body.systemMessage) pushMessage({ key: `channel:${body.channel.id}` }, body.systemMessage)
    $q.notify({
      type: 'positive',
      message: body.created ? `Channel ${body.channel.name} created` : `Joined ${body.channel.name}`,
    })
    return true
  } catch (error) {
    $q.notify({ type: 'negative', message: error.message })
    return false
  }
}

async function sendMessage() {
  const conv = activeConversation.value
  const messageText = text.value.trim()
  if (!conv || !messageText) return

  const list = messagesByConversation.value[conv.key] ?? []

  if (messageText === '/list') {
    const members = conv.type === 'channel'
      ? (currentChannel.value?.usersList ?? []).map((m) => (typeof m === 'string' ? m : m.name))
      : ['You', chatName.value]
    messagesByConversation.value[conv.key] = [
      ...list,
      { id: `sys-${sysMsgCounter++}`, sender: 'ZCHAT SYSTEM', text: members.join(', '),
        time: formatTime(new Date().toISOString()) },
    ]
    text.value = ''
    return
  }

  if (messageText === '/quit') {
    if (conv.type !== 'channel' || !currentChannel.value) {
      $q.notify({ type: 'warning', message: 'you can leave from a channel' })
      return
    }
    try {
      const res = await fetch(`${API_URL}/channels/${conv.id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      })
      const body = await res.json()
      if (!res.ok) {
        throw new Error(body.errors?.[0]?.message || body.message || `could not close/delete channel -> ${res.status}`)
      }
      channelLinks.value = channelLinks.value.filter((c) => c.id !== conv.id)
      await router.push({ path: '/' })
      $q.notify({ type: 'positive', message: 'Channel closed' })
      text.value = ''
    } catch (error) {
      console.error('channel failed to close/delete :', error)
      $q.notify({ type: 'negative', message: error.message })
    }
    return
  }

  if (messageText === '/cancel') {
    if (conv.type !== 'channel' || !currentChannel.value) {
      $q.notify({ type: 'warning', message: 'you can leave from a channel' })
      return
    }
    try {
      const res = await fetch(`${API_URL}/channels/${conv.id}/cancelsub`, {
        method: 'DELETE',
        headers: authHeaders(),
      })
      const body = await res.json()
      if (!res.ok) {
        throw new Error(body.errors?.[0]?.message || body.message || `could not close/delete channel -> ${res.status}`)
      }
      channelLinks.value = channelLinks.value.filter((c) => c.id !== conv.id)
      await router.push({ path: '/' })
      $q.notify({ type: 'positive', message: body.message })
      text.value = ''
    } catch (error) {
      console.error('channel failed to close/delete :', error)
      $q.notify({ type: 'negative', message: error.message })
    }
    return
  }

  const messageParts = messageText.split(/\s+/)

  if (messageParts[0] === '/revoke') {
    if (messageParts.length !== 2 || !messageParts[1].replace(/^@/, '')) {
      $q.notify({ type: 'warning', message: 'Usage of command: "/revoke nickname"' })
      return
    }
    const nickname = messageParts[1].replace(/^@/, '')
    if (conv.type !== 'channel' || !currentChannel.value) {
      $q.notify({ type: 'warning', message: 'You can only revoke users as an admin in a channel' })
      return
    }
    try {
      const res = await fetch(`${API_URL}/channels/${conv.id}/members`, {
        method: 'DELETE',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname }),
      })
      const body = await res.json()
      if (!res.ok) {
        throw new Error(body.errors?.[0]?.message || body.message || `deletion failed (${res.status})`)
      }
      const member = body.member
      const channel = currentChannel.value
      channel.usersList ??= []
      channel.usersList = channel.usersList.filter((existing) => existing.id !== member.id)
      pushMessage(conv, body.systemMessage)
      text.value = ''
    } catch (error) {
      console.error('Deletion failed:', error)
      $q.notify({ type: 'negative', message: error.message })
    }
    return
  }

  if (messageParts[0] === '/join') {
    const flag = messageParts[2]?.toLowerCase()
    if (!messageParts[1] || messageParts.length > 3 || (flag && flag !== 'private')) {
      $q.notify({ type: 'warning', message: 'Usage: "/join channelName [private]"' })
      return
    }
    if (await joinChannel(messageParts[1], flag === 'private')) text.value = ''
    return
  }

  if (messageParts[0] === '/kick' || messageParts[0] === '/invite') {
    const nickname = (messageParts[1] ?? '').replace(/^@/, '')
    if (messageParts.length !== 2 || !nickname) {
      $q.notify({ type: 'warning', message: `Usage of command: "${messageParts[0]} nickname"` })
      return
    }
    const ok = messageParts[0] === '/kick' ? await kickMember(nickname) : await inviteMember(nickname)
    if (ok) text.value = ''
    return
  }

  if (!realtime.channel) {
    $q.notify({ type: 'warning', message: 'You are offline. Switch to online to send messages.' })
    return
  }

  try {
    sendTypingStopNow(conv)
    const message = await realtime.sendMessage(conv.type, conv.id, messageText)
    addMessage(conv.key, message)
    text.value = ''
  } catch (e) {
    console.error(e)
    $q.notify({ type: 'negative', message: e?.message || 'Message was not sent' })
  }
}

const commandInfo = {
  '/join channelName [private]':
    'Create a channel, if not exists, and join it. If "private" is specified, the channel will be private.',
  '/join channelName': 'Join or create the public channel',
  '/invite nickname': 'Invite a user through their nickname',
  '/revoke nickname': "Revoke a user's access to the specified channel",
  '/kick nickname': 'Kick a user from the specified channel',
  '/quit': 'Close/delete the channel(if admin)',
  '/cancel': 'Leave current channel / delete if admin',
  '/list': 'List all members of the chat/channel',
}

function pageStyleFn(offset) {
  return { height: `calc(100dvh - ${offset}px)` }
}

function messageParts(message) {
  const known = new Set([
    ...(currentChannel.value?.usersList ?? []).map((u) => u.name.toLowerCase()),
    chatNickname.value.toLowerCase(),
  ])
  return message
    .split(/(@[A-Za-z0-9_]+)/g)
    .filter(Boolean)
    .map((text) => ({
      text,
      isMention: text.startsWith('@') && known.has(text.slice(1).toLowerCase()),
    }))
}

const filCommandInfo = computed(() => {
  const typedCommand = text.value.trim().split(/\s+/)[0].toLowerCase()
  return Object.fromEntries(
    Object.entries(commandInfo).filter(([command]) =>
      command.split(' ')[0].toLowerCase().startsWith(typedCommand),
    ),
  )
})

let offMessage = null
let offSync = null
let offTypingUpdate = null
let offTypingStop = null

onMounted(() => {
  offMessage = realtime.on('message:new', onSocketMessage)
  offSync = realtime.on('sync:requested', refreshActiveMessages)
  offTypingUpdate = realtime.on('typing:update', onTypingUpdate)
  offTypingStop = realtime.on('typing:stop', onTypingStop)
})

onBeforeUnmount(() => {
  offMessage?.()
  offSync?.()
  offTypingUpdate?.()
  offTypingStop?.()

  const conv = activeConversation.value
  if (conv && realtime.channel) realtime.sendTypingStop(conv.type, conv.id).catch(() => {})
  if (typingSendTimer) clearTimeout(typingSendTimer)
})
</script>

<style scoped>
.title_bar .q-bar {
  height: 3rem;
  min-height: 3rem;
}
.chat-mention {
  color: #ffeb3b;
  font-weight: 700;
}
.title_conv {
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.conversation-page {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.messages-scroll-area {
  width: 100%;
  flex: 1 1 0;
  min-height: 0;
}
.messages {
  padding-inline: 16px;
  margin-top: 12px;
}
.title_bar,
.typing-area {
  flex: 0 0 auto;
}
.message-input {
  flex: 0 0 auto;
  margin: 0 16px 12px;
}
.typing-status {
  margin-inline: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
}
.typing-name {
  color: var(--q-secondary);
  cursor: pointer;
  font-weight: 600;
}
.typing-name:hover {
  color: var(--q-accent);
}
.command-list {
  border: 1px solid var(--q-primary);
  border-radius: 4px;
  box-sizing: border-box;
  max-height: 35dvh;
  margin: 0 16px 8px;
  overflow-x: hidden;
  overflow-y: auto;
}
.composer-icons {
  display: flex;
  align-items: center;
  gap: 15px;
}
.draft-card {
  width: min(560px, 92vw);
}
.draft-preview {
  background: rgba(0, 0, 0, 0.05);
  padding: 12px;
  border-radius: 8px;
  min-height: 60px;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: 'Fira Mono', 'Consolas', monospace;
  font-size: 14px;
}
@media (max-width: 599px) {
  .title_conv {
    font-size: 1.2rem;
  }
  .command-list {
    max-height: 30dvh;
    margin-inline: 10px;
  }
  .typing-status {
    margin-inline: 10px;
  }
}
</style>