<template>
  <div>
    <q-btn flat round color="white" icon="settings" aria-label="Settings">
      <q-menu>
        <q-list role="menu">
          <q-item class="settings-item">
            <div class="q-pa-lg">
              <q-toggle
                :model-value="Dark.isActive"
                color="secondary"
                :label="Dark.isActive ? 'Dark Mode' : 'Light Mode'"
                @update:model-value="Dark.set"
              />
            </div>
          </q-item>
          <q-item class="settings-item">
            <div class="q-pa-md">
              <q-option-group
                :options="options"
                type="radio"
                v-model="group"
                style="display: flex"
                @update:model-value="onStatusChange"
              />
            </div>
          </q-item>
          <q-item class="settings-item">
            <div class="q-pa-lg">
              <p>Filter out messages regarding only you</p>
              <q-toggle
                v-model="direct"
                color="secondary"
                :label="direct ? 'Direct Messages Only' : 'All Messages'"
              />
            </div>
          </q-item>

          <q-item id="logout" v-close-popup @click="onItemClick">
            <q-item-section>
              <q-item-label>LOGOUT</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import realtime from '@/services/RealtimeService'
import { Dark } from 'quasar'

const emit = defineEmits(['status-change'])
const router = useRouter()
const group = ref('onl')
const { logout } = useAuth()
const direct = ref(false)

onMounted(() => {
  const saved = localStorage.getItem('myStatus') || 'online'
  group.value = saved === 'dnd' ? 'dnd' : saved === 'offline' ? 'offl' : 'onl'
})

function onStatusChange(value) {
  const status = value === 'onl' ? 'online' : value === 'offl' ? 'offline' : 'dnd'
  emit('status-change', status)
}

async function onItemClick() {
  Dark.set(false)
  try {
    await realtime.leave()
  } catch (e) {
    console.error('[socket]', e)
  }
  logout()
  localStorage.removeItem('token')
  localStorage.removeItem('userId')
  localStorage.removeItem('myStatus')
  router.push('/auth')
}

const options = [
  { label: 'Online', value: 'onl', color: 'positive' },
  { label: 'Offline', value: 'offl', color: 'grey' },
  { label: 'Do Not Disturb', value: 'dnd', color: 'negative' },
]
</script>

<style scoped>
.settings-item {
  margin-bottom: 6px;
}

#logout:hover {
  color: red;
}
</style>