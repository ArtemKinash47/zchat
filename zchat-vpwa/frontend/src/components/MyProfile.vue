<template>
  <q-dialog v-model="isOpen" :maximized="$q.screen.lt.sm" @show="loadProfile">
    <q-card class="profile-card">
      <q-card-section class="row items-center q-pb-none">
        <div class="text-h6">Profile</div>
        <q-space />
        <q-btn icon="close" flat round dense v-close-popup aria-label="Close profile" />
      </q-card-section>
      <q-card-section class="profile-fields column items-center">
        <div v-if="loading" class="text-grey-7">Loading profile...</div>
        <div v-else-if="profileError" class="text-negative" role="alert">
          {{ profileError }}
        </div>
        <template v-else-if="profile">
          <q-input
            :model-value="profile.firstName || 'Not provided'"
            readonly
            filled
            color="secondary"
            label="Name"
            class="profile-input"
          />
          <q-input
            :model-value="profile.lastName || 'Not provided'"
            readonly
            filled
            color="secondary"
            label="Surname"
            class="profile-input"
          />
          <q-input
            :model-value="profile.nickname || 'Not provided'"
            readonly
            filled
            color="secondary"
            label="Nickname"
            class="profile-input"
          />
          <q-input
            :model-value="profile.email || 'Not provided'"
            readonly
            filled
            color="secondary"
            label="Email"
            class="profile-input"
          />
        </template>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref } from 'vue'

const isOpen = defineModel({ type: Boolean, default: false })
const profile = ref(null)
const loading = ref(false)
const profileError = ref('')

async function loadProfile() {
  const token = localStorage.getItem('token')
  if (!token) {
    profileError.value = 'Sign in to view your profile.'
    return
  }

  loading.value = true
  profileError.value = ''
  profile.value = null

  try {
    const response = await fetch('http://localhost:3333/api/v1/account/profile', {
      headers: { Authorization: `Bearer ${token}` },
    })
    const result = await response.json()
    if (!response.ok) {
      throw new Error(
        result.errors?.[0]?.message ||
          result.message ||
          `Profile request failed (${response.status})`,
      )
    }

    profile.value = result.data ?? result
  } catch (error) {
    console.error('Loading profile failed:', error)
    profileError.value =
      error instanceof TypeError ? 'Could not connect to the server.' : error.message
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.profile-input {
  width: 100%;
  max-width: 400px;
}

.profile-card {
  width: min(750px, 90vw);
  max-height: 90vh;
  overflow-y: auto;
}

.profile-fields {
  gap: 25px;
}

@media (max-width: 599px) {
  .profile-card {
    width: 100%;
    max-width: 100%;
    max-height: 100dvh;
    border-radius: 0;
  }

  .profile-fields {
    gap: 16px;
    padding: 16px;
  }

  .profile-input {
    max-width: none;
  }
}
</style>
