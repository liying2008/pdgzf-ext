import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { AutoRefreshConfig } from '~/models/options'
import { useOptions } from '../useOptions'
import { StorageService } from '~/libs/storage'

interface AutoRefreshCallbacks {
  onRefresh?: () => void
  onRefreshStart?: () => void
  onRefreshEnd?: () => void
  onRefreshError?: (error: Error) => void
}

const DEFAULT_INTERVAL_OPTIONS = [
  { label: '30秒', value: 30000 },
  { label: '1分钟', value: 60000 },
  { label: '5分钟', value: 300000 },
  { label: '10分钟', value: 600000 },
  { label: '30分钟', value: 1800000 },
  { label: '1小时', value: 3600000 },
]

export function useAutoRefresh(callbacks: AutoRefreshCallbacks = {}) {
  const { options } = useOptions()

  const autoRefreshConfig = ref<AutoRefreshConfig>({
    enabled: false,
    interval: 60000,
    lastRefreshTime: 0,
  })

  const isAutoRefreshing = ref(false)
  const nextRefreshTime = ref<number | null>(null)

  let refreshTimer: ReturnType<typeof setTimeout> | null = null
  let isInitialized = false

  const intervalOptions = computed(() => DEFAULT_INTERVAL_OPTIONS)

  const timeUntilNextRefresh = computed(() => {
    if (!nextRefreshTime.value) {
      return null
    }
    return Math.max(0, nextRefreshTime.value - Date.now())
  })

  const formattedTimeUntilNextRefresh = computed(() => {
    const time = timeUntilNextRefresh.value
    if (time === null) {
      return '-'
    }

    const seconds = Math.floor(time / 1000)
    if (seconds < 60) {
      return `${seconds}秒`
    }

    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) {
      return `${minutes}分${seconds % 60}秒`
    }

    const hours = Math.floor(minutes / 60)
    return `${hours}小时${minutes % 60}分`
  })

  watch(
    () => options.value.autoRefreshConfig,
    (config) => {
      if (config) {
        autoRefreshConfig.value = { ...config }
        if (isInitialized) {
          updateRefreshTimer()
        }
      }
    },
    { deep: true, immediate: true },
  )

  onMounted(() => {
    isInitialized = true
    updateRefreshTimer()
  })

  onUnmounted(() => {
    clearRefreshTimer()
    isInitialized = false
  })

  function clearRefreshTimer() {
    if (refreshTimer) {
      clearTimeout(refreshTimer)
      refreshTimer = null
    }
    nextRefreshTime.value = null
  }

  function updateRefreshTimer() {
    clearRefreshTimer()

    if (!autoRefreshConfig.value.enabled) {
      return
    }

    const elapsed = Date.now() - autoRefreshConfig.value.lastRefreshTime
    const remaining = Math.max(0, autoRefreshConfig.value.interval - elapsed)

    nextRefreshTime.value = Date.now() + remaining

    refreshTimer = setTimeout(async () => {
      await performRefresh()
      updateRefreshTimer()
    }, remaining)
  }

  async function performRefresh() {
    if (isAutoRefreshing.value) {
      return
    }

    isAutoRefreshing.value = true
    callbacks.onRefreshStart && callbacks.onRefreshStart()

    try {
      callbacks.onRefresh && callbacks.onRefresh()

      autoRefreshConfig.value.lastRefreshTime = Date.now()
      await saveAutoRefreshConfig()
    } catch (error) {
      callbacks.onRefreshError &&
        callbacks.onRefreshError(
          error instanceof Error ? error : new Error(String(error)),
        )
    } finally {
      isAutoRefreshing.value = false
      callbacks.onRefreshEnd && callbacks.onRefreshEnd()
    }
  }

  async function toggleAutoRefresh(enabled: boolean) {
    autoRefreshConfig.value.enabled = enabled
    await saveAutoRefreshConfig()
    updateRefreshTimer()
  }

  async function setAutoRefreshInterval(interval: number) {
    autoRefreshConfig.value.interval = interval
    await saveAutoRefreshConfig()
    updateRefreshTimer()
  }

  async function saveAutoRefreshConfig() {
    await StorageService.savePartialOptions({
      autoRefreshConfig: { ...autoRefreshConfig.value },
    })
  }

  async function manualRefresh() {
    await performRefresh()
    updateRefreshTimer()
  }

  return {
    autoRefreshConfig,
    isAutoRefreshing,
    nextRefreshTime,
    timeUntilNextRefresh,
    formattedTimeUntilNextRefresh,
    intervalOptions,
    toggleAutoRefresh,
    setAutoRefreshInterval,
    manualRefresh,
    performRefresh,
  }
}
