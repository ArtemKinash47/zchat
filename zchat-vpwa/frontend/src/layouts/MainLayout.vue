<template>
  <q-layout view="hHh LpR fFr">
    <q-header elevated>
      <q-toolbar>
        <q-btn flat dense round icon="menu" aria-label="Menu" @click="toggleLeftDrawer" />
        <q-toolbar-title class="absolute-center"> ZCHAT </q-toolbar-title>
        <q-space />
        <div class="nav_btns">
          <q-btn round flat aria-label="Open profile" @click="profileWindowOpen = true">
            <q-avatar class="profile-avatar" color="white" text-color="primary">
              <img src="https://cdn.quasar.dev/img/avatar4.jpg" />
            </q-avatar>
          </q-btn>
          <Settings @status-change="onStatusChange" />
        </div>
      </q-toolbar>
    </q-header>

    <q-drawer v-model="leftDrawerOpen" show-if-above bordered>
      <div class="column fit">
        <q-tabs v-model="tab" align="justify" narrow-indicator no-caps class="col-auto">
          <q-tab class="text-accent" name="Direct Messages" label="Direct Messages" />
          <q-tab class="text-secondary" name="Channels" label="Channels" />
        </q-tabs>

        <q-separator />

        <q-scroll-area class="col">
          <q-tab-panels
            v-model="tab"
            animated
            transition-prev="fade"
            transition-next="fade"
            class="bg-transparent"
          >
            <q-tab-panel name="Direct Messages" class="q-pa-none">
              <q-list>
                <ChatLink
                  v-for="chat in sortedChatLinks"
                  :key="chat.id"
                  v-bind="chat"
                  @clear-unread="clearChatUnread"
                />
              </q-list>
            </q-tab-panel>

            <q-tab-panel name="Channels" class="q-pa-none">
              <q-list>
                <ChannelLink
                  v-for="channel in sortedChannelLinks"
                  :key="channel.id"
                  v-bind="channel"
                  @clear-unread-channel="clearChannelUnread"
                />
              </q-list>
            </q-tab-panel>
          </q-tab-panels>
        </q-scroll-area>

        <q-separator />

        <div class="q-pa-md">
          <q-btn
            push
            color="primary"
            text-color="white"
            label="Add Chat"
            class="full-width"
            no-caps
            @click="openAddChat"
          />
        </div>
      </div>
    </q-drawer>

    <q-page-container>
      <slot />
    </q-page-container>

    <MyProfile v-model="profileWindowOpen" />

    <q-dialog v-model="addChatOpen" backdrop-filter="blur(4px) saturate(150%)">
      <q-card class="add-chat-card">
        <q-tabs v-model="tab_addChat" class="text-accent">
          <q-tab label="Add Chat" name="one" />
          <q-tab label="Create Channel" name="two" />
        </q-tabs>
        <q-separator />
        <q-tab-panels v-model="tab_addChat" animated>
          <q-tab-panel name="one">
            <q-select
              class="add_chat"
              v-model="text_200"
              outlined
              use-input
              hide-selected
              fill-input
              hide-dropdown-icon
              bottom-slots
              :options="options_fill"
              @filter="filterFn"
              @input-value="setChatInput"
              label="Enter nickname"
              stack-label
              color="accent"
              maxlength="20"
              :dense="dense"
            >
              <template #before>
                <q-avatar>
                  <img alt="User avatar" src="https://cdn.quasar.dev/img/avatar5.jpg" />
                </q-avatar>
              </template>

              <template #append>
                <q-icon
                  v-if="text_200 !== ''"
                  name="close"
                  class="cursor-pointer"
                  @click="text_200 = ''"
                />
              </template>

              <template #after>
                <q-btn
                  round
                  dense
                  flat
                  icon="send"
                  aria-label="Add chat"
                  :disable="!text_200.trim()"
                  @click="addChat"
                />
              </template>
            </q-select>
          </q-tab-panel>
          <q-tab-panel name="two">
            <q-input
              outlined
              v-model="text_300"
              bottom-slots
              label="Enter channel name"
              stack-label
              :dense="dense"
              color="accent"
            >
            </q-input>
            <div class="q-pa-md">
              <q-option-group :options="options" type="radio" v-model="group" style="display: flex" />
            </div>
            <q-select
              outlined
              v-model="text_400"
              use-input
              hide-selected
              fill-input
              hide-dropdown-icon
              hide-no-option
              maxlength="20"
              color="accent"
              input-debounce="150"
              :options="options_fill"
              @filter="filterFn"
              @input-value="setModel"
              behavior="menu"
              popup-content-style="max-height: 240px"
              label="Enter nickname or channel name"
              stack-label
              bottom-slots
              :dense="dense"
            >
              <template #no-option>
                <q-item>
                  <q-item-section class="text-grey">No suggestions found</q-item-section>
                </q-item>
              </template>

              <template #append>
                <q-icon
                  v-if="text_400 !== ''"
                  name="close"
                  class="cursor-pointer"
                  @click.stop="text_400 = ''"
                />
              </template>

              <template #after>
                <q-btn
                  v-if="text_400.trim() !== ''"
                  round
                  dense
                  flat
                  icon="add"
                  aria-label="Add channel member"
                  @click="addChannelMember"
                />
              </template>
            </q-select>
            <div class="channel-members-scroll q-pa-md">
              <div class="channel-members">
                <div
                  v-for="member in selectedChannelMembers"
                  :key="member.nickname"
                  class="selected-channel-member"
                >
                  <q-avatar size="40px">
                    <img :alt="`${member.nickname} avatar`" :src="member.avatar" />
                    <q-tooltip anchor="bottom middle" self="top middle" :offset="[0, 8]">
                      {{ member.nickname }}
                    </q-tooltip>
                  </q-avatar>
                  <q-btn
                    class="remove-channel-member"
                    round
                    dense
                    size="xs"
                    color="negative"
                    icon="close"
                    :aria-label="`Remove ${member.nickname}`"
                    @click="removeChannelMember(member.nickname)"
                  />
                </div>
              </div>
            </div>
            <div class="row justify-end q-mt-md">
              <q-btn
                color="positive"
                label="Create channel"
                :disable="!text_300.trim()"
                @click="createChannel"
              />
            </div>
          </q-tab-panel>
        </q-tab-panels>
      </q-card>
    </q-dialog>
  </q-layout>
</template>

<script setup>
import { computed, provide, ref, onMounted, onBeforeUnmount } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import ChatLink from '@/components/ChatLink.vue'
import ChannelLink from '@/components/ChannelLink.vue'
import MyProfile from '@/components/MyProfile.vue'
import Settings from '@/components/Settings.vue'
import realtime from '@/services/RealtimeService'

const $q = useQuasar()
const route = useRoute()
const router = useRouter()

const onlineStatuses = ref(new Map())

const text_200 = ref('')
const text_300 = ref('')
const text_400 = ref('')
const dense = ref(false)
const selectedChannelMembers = ref([])
const chatLinks = ref([])
const channelLinks = ref([])

async function loadChats() {
  try {
    const res = await fetch('http://localhost:3333/api/v1/account/chats', {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    })
    if (!res.ok) return
    const data = await res.json()

    const keep = (list, c) => {
      const old = list.value.find((o) => o.id === c.id)
      return { ...c, unreadCount: old?.unreadCount ?? 0 }
    }
    chatLinks.value = data.directChats.map((c) => ({
      ...keep(chatLinks, c),
      avatar: c.avatar ?? getAvatarUrl(c.nickname ?? c.name),
    }))
    channelLinks.value = data.channels.map((c) => keep(channelLinks, c))
    applyPresence()
  } catch (e) {
    console.error('loadChats failed:', e)
  }
}

const options_fill = ref([])
let userSearchRequest = 0

async function filterFn(val, update) {
  const search = val.trim()
  const requestId = ++userSearchRequest

  if (!search) {
    update(() => { options_fill.value = [] })
    return
  }

  try {
    const token = localStorage.getItem('token')
    if (!token) throw new Error('You are signed out. Sign in again to search users.')

    const res = await fetch(
      `http://localhost:3333/api/v1/account/users?search=${encodeURIComponent(search)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    const body = await res.json()
    if (res.status === 401) throw new Error('Your session expired. Sign in again to search users.')
    if (!res.ok) throw new Error(body.errors?.[0]?.message || body.message || `User search failed (${res.status})`)

    if (requestId === userSearchRequest) {
      update(() => { options_fill.value = body.nicknames })
    }
  } catch (e) {
    console.error('User search failed:', e)
    if (requestId === userSearchRequest) {
      update(() => { options_fill.value = [] })
      $q.notify({
        type: 'negative',
        message: e instanceof TypeError
          ? 'Could not connect to the server. Check that the backend is running.'
          : e.message,
      })
    }
  }
}

function setModel(val) { text_400.value = val.slice(0, 67) }
function setChatInput(val) { text_200.value = val.slice(0, 67) }

function getAvatarUrl(nickname) {
  const hash = [...nickname.toLowerCase()].reduce((v, c) => v + c.charCodeAt(0), 0)
  return `https://cdn.quasar.dev/img/avatar${(hash % 6) + 1}.jpg`
}

function addChannelMember() {
  const nickname = text_400.value.trim()
  if (!nickname) return
  if (!selectedChannelMembers.value.some((m) => m.nickname === nickname)) {
    selectedChannelMembers.value.push({ nickname, avatar: getAvatarUrl(nickname) })
  }
  text_400.value = ''
}

function removeChannelMember(nickname) {
  selectedChannelMembers.value = selectedChannelMembers.value.filter((m) => m.nickname !== nickname)
}

async function addChat() {
  const nickname = text_200.value.trim().replace(/^@/, '')
  if (!nickname) return

  const routeName = nickname.toLowerCase()
  let chat = chatLinks.value.find(({ name, nickname: savedNickname }) =>
    [name, savedNickname].some(
      (id) => typeof id === 'string' && id.trim().replace(/^@/, '').toLowerCase() === routeName,
    ),
  )

  if (!chat) {
    try {
      const res = await fetch('http://localhost:3333/api/v1/account/chats/direct', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({ nickname }),
      })
      const body = await res.json()
      if (!res.ok) {
        $q.notify({ type: 'negative', message: body.message || 'Could not create chat' })
        return
      }
      chat = { ...body.chat, avatar: body.chat.avatar ?? getAvatarUrl(body.chat.nickname ?? body.chat.name) }
      chatLinks.value.push(chat)
    } catch (e) {
      console.error(e)
      $q.notify({ type: 'negative', message: 'Server is not reachable' })
      return
    }
  }

  tab.value = 'Direct Messages'
  addChatOpen.value = false
  text_200.value = ''
  router.push({ path: '/', query: { name: (chat.nickname ?? chat.name).replace(/^@/, '').toLowerCase() } })
}

async function createChannel() {
  const name = text_300.value.trim()
  if (!name) return

  const routeName = name.toLowerCase()
  const existingChannel = channelLinks.value.find(
    (channel) => channel.name.trim().toLowerCase() === routeName,
  )
  if (existingChannel?.id) {
    tab.value = 'Channels'
    addChatOpen.value = false
    router.push({ path: '/', query: { channel: existingChannel.name } })
    return
  }

  const token = localStorage.getItem('token')
  if (!token) {
    $q.notify({ type: 'negative', message: 'Sign in again to create a channel' })
    return
  }

  try {
    const res = await fetch('http://localhost:3333/api/v1/account/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name,
        isPrivate: group.value === 'private',
        members: selectedChannelMembers.value.map(({ nickname }) => nickname),
      }),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.errors?.[0]?.message || body.message || 'Could not create channel')

    const channel = body.channel
    channelLinks.value.push(channel)
    tab.value = 'Channels'
    addChatOpen.value = false
    text_300.value = ''
    text_400.value = ''
    selectedChannelMembers.value = []
    group.value = 'public'
    router.push({ path: '/', query: { channel: channel.name } })
  } catch (error) {
    console.error('Create channel failed:', error)
    $q.notify({
      type: 'negative',
      message: error instanceof TypeError
        ? 'Could not connect to the server. Check that the backend is running.'
        : error.message,
    })
  }
}

const tab = ref('Direct Messages')

const sortedChatLinks = computed(() =>
  [...chatLinks.value].sort((a, b) => Number(b.new) - Number(a.new)),
)
const sortedChannelLinks = computed(() =>
  [...channelLinks.value].sort((a, b) => Number(b.new) - Number(a.new)),
)

provide('channelLinks', channelLinks)
provide('chatLinks', chatLinks)

const leftDrawerOpen = ref(false)
const profileWindowOpen = ref(false)
const addChatOpen = ref(false)
const tab_addChat = ref('one')

function openAddChat() { addChatOpen.value = true }

async function clearChatUnread(chatId) {
  const chat = chatLinks.value.find(({ id }) => id === chatId)
  if (!chat) return
  chat.unreadCount = 0
  if (!chat.new) return
  try {
    const res = await fetch(`http://localhost:3333/api/v1/account/chats/${chat.id}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    })
    if (!res.ok) throw new Error(`Could not mark chat as read (${res.status})`)
    chat.new = false
  } catch (error) {
    console.error('Mark chat as read failed:', error)
    $q.notify({ type: 'negative', message: error.message })
  }
}

async function clearChannelUnread(channelId) {
  const channel = channelLinks.value.find(({ id }) => id === channelId)
  if (!channel) return
  channel.unreadCount = 0
  if (!channel.new) return
  try {
    const res = await fetch(`http://localhost:3333/api/v1/account/channels/${channel.id}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    })
    if (!res.ok) throw new Error(`Could not mark channel as read (${res.status})`)
    channel.new = false
  } catch (error) {
    console.error('Mark channel as read failed:', error)
    $q.notify({ type: 'negative', message: error.message })
  }
}

function toggleLeftDrawer() { leftDrawerOpen.value = !leftDrawerOpen.value }

const group = ref('public')
const options = [
  { label: 'Public', value: 'public', color: 'positive' },
  { label: 'Private', value: 'private', color: 'negative' },
]

function upsertChannel(channel) {
  const existing = channelLinks.value.find((c) => c.id === channel.id)
  if (existing) Object.assign(existing, channel)
  else channelLinks.value.push(channel)
}
provide('upsertChannel', upsertChannel)

function statusToNumber(status) {
  if (status === 'online') return 1
  if (status === 'dnd') return -1
  return 0
}

function applyPresence() {
  for (const c of chatLinks.value) {
    c.isOnline = statusToNumber(onlineStatuses.value.get(Number(c.userId)))
  }
  for (const ch of channelLinks.value) {
    for (const u of ch.usersList ?? []) {
      u.isOnline = statusToNumber(onlineStatuses.value.get(Number(u.id)))
    }
    ch.onlineCount = (ch.usersList ?? []).filter((u) => u.isOnline !== 0).length
  }
}

const presence = {
  here: (ids) => {
    const map = new Map(ids.map((id) => [id, 'online']))
    map.set(Number(localStorage.getItem('userId')), 'online')
    onlineStatuses.value = map
    applyPresence()
  },
  joining: (id) => {
    onlineStatuses.value.set(id, 'online')
    onlineStatuses.value = new Map(onlineStatuses.value)
    applyPresence()
  },
  leaving: (id) => {
    onlineStatuses.value.delete(id)
    onlineStatuses.value = new Map(onlineStatuses.value)
    applyPresence()
  },
}

async function onChatsChanged() {
  await loadChats()
  const current = route.query.channel
  if (typeof current === 'string' && current && !channelLinks.value.some((c) => c.name === current)) {
    router.push('/')
    $q.notify({ type: 'warning', message: 'You no longer have access to this channel' })
  }
}

async function onStatusChange(status) {
  const previous = localStorage.getItem('myStatus') || 'online'
  localStorage.setItem('myStatus', status)

  try {
    if (status === 'offline') {
      await realtime.leave()
      return
    }

    const wasOffline = previous === 'offline'
    if (!realtime.channel) {
      await realtime.join(Number(localStorage.getItem('userId')), presence)
      await loadChats()
    } else {

      await realtime.updateStatus(status)
    }

    if (wasOffline) realtime.requestSync()
  } catch (e) {
    console.error('[socket] status change failed', e)
  }
}

let offChanged = null
let offStatusChanged = null
let offStatusesSync = null

onMounted(async () => {
  offChanged = realtime.on('chats:changed', onChatsChanged)

  offStatusChanged = realtime.on('status:changed', ({ id, status }) => {
    if (!onlineStatuses.value.has(id)) return
    onlineStatuses.value.set(id, status)
    onlineStatuses.value = new Map(onlineStatuses.value)
    applyPresence()
  })

  offStatusesSync = realtime.on('statuses:sync', (list) => {
    for (const { id, status } of list) {
      if (onlineStatuses.value.has(id)) {
        onlineStatuses.value.set(id, status)
      }
    }
    onlineStatuses.value = new Map(onlineStatuses.value)
    applyPresence()
  })

  const savedStatus = localStorage.getItem('myStatus') || 'online'
  if (savedStatus === 'offline') return

  try {
    await realtime.join(Number(localStorage.getItem('userId')), presence)
    await loadChats()
  } catch (e) {
    console.error('[socket]', e)
  }
})

onBeforeUnmount(() => {
  offChanged?.()
  offStatusChanged?.()
  offStatusesSync?.()
})
</script>

<style scoped>
.nav_btns {
  display: flex;
  align-items: center;
  gap: 2px;
}

:deep(.profile-avatar) {
  width: clamp(32px, 8vw, 40px);
  height: clamp(32px, 8vw, 40px);
}
.channel-members-scroll {
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
}
.channel-members {
  display: flex;
  flex-wrap: nowrap;
  width: max-content;
  gap: 12px;
}
.selected-channel-member {
  position: relative;
  flex: 0 0 auto;
}
.remove-channel-member {
  position: absolute;
  top: -6px;
  right: -6px;
  z-index: 1;
}
.add-chat-card {
  width: 520px;
  max-width: 92vw;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 12px 32px rgb(0 0 0 / 20%);
}
</style>