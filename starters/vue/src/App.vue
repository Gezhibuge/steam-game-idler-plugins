<script setup lang="ts">
import type { Game } from './background'
import { onMounted, onUnmounted, ref } from 'vue'

const games = ref<Game[] | null>(null)
const error = ref<string | null>(null)

async function load() {
  try {
    games.value = await sgi.background.call<Game[]>('most-played')
    error.value = null
  } catch (problem) {
    error.value = String(problem)
  }
}

onMounted(load)
onUnmounted(sgi.on('settings-changed', load))
</script>

<template>
  <main class="mx-auto flex max-w-4xl flex-col gap-4 px-8 py-7">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">Most played</h1>
      <button class="h-9 rounded-full bg-secondary px-4 font-medium hover:bg-accent" @click="load">
        Refresh
      </button>
    </div>
    <section class="divide-y rounded-xl bg-card px-5 py-2">
      <p v-if="error" class="py-3 text-destructive">{{ error }}</p>
      <p v-else-if="games?.length === 0" class="py-3 text-muted-foreground">
        Open the Games page in SGI first, then refresh.
      </p>
      <div v-for="game in games" :key="game.appId" class="flex justify-between gap-4 py-3">
        <span>{{ game.name }}</span>
        <span class="text-muted-foreground">{{ Math.round(game.playtimeMinutes / 60) }} hours</span>
      </div>
    </section>
  </main>
</template>
