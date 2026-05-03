import type { Ref } from 'vue'
import { ref, watch, onUnmounted } from 'vue'
import { useAxios } from '../useAxios'
import type { PagedData, Resp, Wrapper } from '~/models/resp'
import type { House, HouseQueryWhere } from '~/models/house'

interface OptionalParamsType {
  enableCache?: boolean
  cacheTimeout?: number
  debounceTime?: number
  maxCacheSize?: number
  enableRequestCancellation?: boolean
  onLoadingChange?: (isLoading: boolean) => void
  onError?: (error: Error) => void
  onSuccess?: (houses: House[]) => void
  onCacheHit?: () => void
  onCacheMiss?: () => void
}

interface CacheEntry {
  data: House[]
  timestamp: number
  accessCount: number
}

const housesCache = new Map<string, CacheEntry>()
const MAX_CACHE_SIZE = 50
const DEFAULT_CACHE_TIMEOUT = 60000
const DEFAULT_DEBOUNCE_TIME = 200

function getCacheKey(where: HouseQueryWhere): string {
  return JSON.stringify({
    keywords: where.keywords,
    township: where.township,
    projectId: where.projectId,
    typeName: where.typeName,
    rent: where.rent,
  })
}

function cleanupCache(maxSize: number) {
  if (housesCache.size <= maxSize) {
    return
  }

  const entries = Array.from(housesCache.entries())
  entries.sort((a, b) => {
    const accessDiff = a[1].accessCount - b[1].accessCount
    if (accessDiff !== 0) {
      return accessDiff
    }
    return a[1].timestamp - b[1].timestamp
  })

  const entriesToRemove = entries.slice(0, entries.length - maxSize)
  entriesToRemove.forEach(([key]) => {
    housesCache.delete(key)
  })
}

export function useHousesQuerier(where: Ref<HouseQueryWhere>, {
  enableCache = true,
  cacheTimeout = DEFAULT_CACHE_TIMEOUT,
  debounceTime = DEFAULT_DEBOUNCE_TIME,
  maxCacheSize = MAX_CACHE_SIZE,
  enableRequestCancellation = true,
  onLoadingChange,
  onError,
  onSuccess,
  onCacheHit,
  onCacheMiss,
}: OptionalParamsType = {}) {
  const axios = useAxios()

  const houses = ref<House[]>([])
  const isLoading = ref(false)
  const isError = ref(false)
  const errorMessage = ref('')
  const lastUpdated = ref<number>(0)
  const isFromCache = ref(false)
  const cacheKey = ref('')

  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let abortController: AbortController | null = null
  let isMounted = true

  function updateLoadingState(loading: boolean) {
    isLoading.value = loading
    onLoadingChange && onLoadingChange(loading)
  }

  function abortPendingRequest() {
    if (enableRequestCancellation && abortController) {
      abortController.abort()
      abortController = null
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
  }

  async function executeQuery(forceRefresh = false): Promise<void> {
    if (!isMounted) {
      return
    }

    const currentCacheKey = getCacheKey(where.value)
    cacheKey.value = currentCacheKey

    if (enableCache && !forceRefresh) {
      const cached = housesCache.get(currentCacheKey)
      if (cached && Date.now() - cached.timestamp < cacheTimeout) {
        cached.accessCount++
        houses.value = cached.data
        lastUpdated.value = cached.timestamp
        isFromCache.value = true
        onCacheHit && onCacheHit()
        return
      }
    }

    isFromCache.value = false
    onCacheMiss && onCacheMiss()

    updateLoadingState(true)
    isError.value = false
    errorMessage.value = ''

    abortPendingRequest()
    abortController = new AbortController()

    const postData = {
      where: where.value,
      pageIndex: 0,
      pageSize: 100,
    }

    try {
      const res: Resp<Wrapper<PagedData<House[]>>> = await axios.post(
        '/app/gzf/house/list',
        postData,
      )
      const wrapper = res.data
      if (!wrapper.success) {
        throw new Error(wrapper.message || '获取房源数据失败')
      }

      const data = wrapper.data.data || []

      if (!isMounted) {
        return
      }

      houses.value = data
      lastUpdated.value = Date.now()

      if (enableCache) {
        housesCache.set(currentCacheKey, {
          data: [...data],
          timestamp: Date.now(),
          accessCount: 1,
        })
        cleanupCache(maxCacheSize)
      }

      onSuccess && onSuccess(data)
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        return
      }

      if (!isMounted) {
        return
      }

      isError.value = true
      errorMessage.value = error instanceof Error ? error.message : '未知错误'
      onError && onError(error instanceof Error ? error : new Error(String(error)))
    } finally {
      if (isMounted) {
        updateLoadingState(false)
      }
      abortController = null
    }
  }

  function query(forceRefresh = false) {
    abortPendingRequest()

    if (debounceTime > 0 && !forceRefresh) {
      debounceTimer = setTimeout(() => {
        executeQuery(forceRefresh)
      }, debounceTime)
    } else {
      executeQuery(forceRefresh)
    }
  }

  function refresh() {
    return executeQuery(true)
  }

  function clearCache() {
    housesCache.clear()
  }

  function getCacheInfo() {
    return {
      size: housesCache.size,
      maxSize,
      keys: Array.from(housesCache.keys()),
    }
  }

  const unwatch = watch(
    where,
    () => {
      query()
    },
    { deep: true },
  )

  onUnmounted(() => {
    isMounted = false
    abortPendingRequest()
    unwatch()
  })

  query()

  return {
    houses,
    isLoading,
    isError,
    errorMessage,
    lastUpdated,
    isFromCache,
    cacheKey,
    query,
    refresh,
    clearCache,
    getCacheInfo,
  }
}
