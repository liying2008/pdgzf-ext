<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import {
  LocalFireDepartmentFilled,
  RefreshOutlined,
  StarFilled,
  TuneFilled,
  FilterListOutlined,
  AccessTimeFilled,
  AlarmOnFilled,
  AlarmOffFilled,
} from '@vicons/material'
import {
  NIcon,
  NPopover,
  NSpace,
  NInput,
  NSelect,
  NSwitch,
  useMessage,
  useLoadingBar,
} from 'naive-ui'
import { homepage } from '../../../../package.json'
import HouseList from './HouseList.vue'
import { useHousesQuerier } from '~/compositions/useHousesQuerier'
import { usePPV } from '~/compositions/usePPV'
import { useFavorites } from '~/compositions/useFavorites'
import { useAutoRefresh } from '~/compositions/useAutoRefresh'
import type { House } from '~/models/house'
import { HouseQueryWhere } from '~/models/house'
import type { Project } from '~/models/project'

const message = useMessage()
const loadingBar = useLoadingBar()

const houseQueryWhere = ref(new HouseQueryWhere())

const {
  houses,
  isLoading,
  isError,
  errorMessage,
  lastUpdated,
  refresh: refreshHouses,
} = useHousesQuerier(houseQueryWhere, {
  onError: (err) => {
    message.error(`数据加载失败: ${err.message}`)
  },
})

const { ppv } = usePPV()
const {
  favoriteHouses,
  favoriteHouseIds,
  quickFilterConfig,
  toggleHouseFavorite,
  saveQuickFilterConfig,
  filterAndSortHouses,
} = useFavorites()

const {
  autoRefreshConfig,
  isAutoRefreshing,
  formattedTimeUntilNextRefresh,
  intervalOptions,
  toggleAutoRefresh,
  setAutoRefreshInterval,
} = useAutoRefresh({
  onRefreshStart: () => {
    loadingBar.start()
  },
  onRefresh: async () => {
    await refreshHouses()
  },
  onRefreshEnd: () => {
    loadingBar.finish()
    message.success('自动刷新完成')
  },
  onRefreshError: (err) => {
    loadingBar.error()
    message.error(`自动刷新失败: ${err.message}`)
  },
})

const showAutoRefreshPanel = ref(false)

const newProjectNames = new Set<string>()
const newProjects = ref<Project[]>([])
const newHouses = ref<House[]>([])

const showFilterPanel = ref(false)
const localFilterConfig = ref({
  minRent: '',
  maxRent: '',
  minArea: '',
  maxArea: '',
  keywords: '',
  typeNames: [] as number[],
  townships: [] as string[],
  onlyFavorite: false,
  sortBy: 'default' as 'rent' | 'area' | 'queueCount' | 'default',
  sortOrder: 'asc' as 'asc' | 'desc',
})

const houseTypeOptions = [
  { label: '一室', value: 1 },
  { label: '一室一厅', value: 2 },
  { label: '两室', value: 3 },
  { label: '两室一厅', value: 4 },
  { label: '三室', value: 5 },
  { label: '三室一厅', value: 6 },
  { label: '四室', value: 7 },
  { label: '五室', value: 8 },
]

const availableTownships = computed(() => {
  const townships = new Set<string>()
  houses.value.forEach((h) => townships.add(h.project.townshipName))
  return Array.from(townships).sort()
})

const townshipOptions = computed(() => {
  return availableTownships.value.map(t => ({ label: t, value: t }))
})

const filteredHouses = computed(() => {
  return filterAndSortHouses(houses.value)
})

const houseNum = computed(() => {
  return filteredHouses.value.length
})

const projectNum = computed(() => {
  const projectSet = new Set<string>()
  filteredHouses.value.forEach((house) => {
    projectSet.add(house.project.name)
  })
  return projectSet.size
})

const favoriteCount = computed(() => {
  return favoriteHouses.value.length
})

const lastUpdatedTime = computed(() => {
  if (lastUpdated.value === 0) return '-'
  const date = new Date(lastUpdated.value)
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
})

function resolve() {
  newProjectNames.clear()
  newProjects.value = []
  newHouses.value = []
  filteredHouses.value.forEach((house) => {
    const projectName = house.project.name
    if (!(projectName in ppv.value)) {
      if (!newProjectNames.has(projectName)) {
        newProjects.value.push(house.project)
        newProjectNames.add(projectName)
      }
      newHouses.value.push(house)
    }
  })
}

watch([filteredHouses, ppv], () => {
  resolve()
}, { deep: true })

function openActionPage() {
  browser.tabs.create({
    url: 'dist/action/index.html',
  })
}

function openOptionsPage() {
  browser.runtime.openOptionsPage()
}

async function handleRefresh() {
  message.loading('正在刷新数据...', { duration: 0 })
  try {
    await refreshHouses()
    message.success('数据已刷新')
  } catch {
    message.error('刷新失败')
  }
}

function toggleFilterPanel() {
  showFilterPanel.value = !showFilterPanel.value
}

function applyFilter() {
  saveQuickFilterConfig({
    minRent: localFilterConfig.value.minRent ? parseFloat(localFilterConfig.value.minRent) : null,
    maxRent: localFilterConfig.value.maxRent ? parseFloat(localFilterConfig.value.maxRent) : null,
    minArea: localFilterConfig.value.minArea ? parseFloat(localFilterConfig.value.minArea) : null,
    maxArea: localFilterConfig.value.maxArea ? parseFloat(localFilterConfig.value.maxArea) : null,
    keywords: localFilterConfig.value.keywords,
    typeNames: localFilterConfig.value.typeNames,
    townships: localFilterConfig.value.townships,
    onlyFavorite: localFilterConfig.value.onlyFavorite,
    sortBy: localFilterConfig.value.sortBy,
    sortOrder: localFilterConfig.value.sortOrder,
  })
  message.success('筛选条件已应用')
  showFilterPanel.value = false
}

function resetFilter() {
  localFilterConfig.value = {
    minRent: '',
    maxRent: '',
    minArea: '',
    maxArea: '',
    keywords: '',
    typeNames: [],
    townships: [],
    onlyFavorite: false,
    sortBy: 'default',
    sortOrder: 'asc',
  }
  houseQueryWhere.value = new HouseQueryWhere()
  message.info('筛选条件已重置')
}

async function handleToggleFavorite(house: House) {
  const isFavorite = await toggleHouseFavorite(house)
  if (isFavorite) {
    message.success('已添加到收藏')
  } else {
    message.info('已取消收藏')
  }
}

function toggleAutoRefreshPanel() {
  showAutoRefreshPanel.value = !showAutoRefreshPanel.value
}

async function handleToggleAutoRefresh() {
  await toggleAutoRefresh(!autoRefreshConfig.value.enabled)
  if (autoRefreshConfig.value.enabled) {
    message.success('自动刷新已开启')
  } else {
    message.info('自动刷新已关闭')
  }
}

async function handleIntervalChange(value: number) {
  await setAutoRefreshInterval(value)
  message.success('刷新间隔已更新')
}
</script>

<template>
  <div class="wrapper">
    <n-page-header subtitle="选房好运爆棚">
      <n-grid :cols="6" class="stats-grid">
        <n-gi>
          <n-statistic
            label="小区数"
            :value="projectNum"
          />
        </n-gi>
        <n-gi>
          <n-statistic
            label="房源数"
            :value="houseNum"
          />
        </n-gi>
        <n-gi>
          <n-statistic
            label="收藏数"
            :value="favoriteCount"
          >
            <template #prefix>
              <n-icon :component="StarFilled" style="color: #f5222d" />
            </template>
          </n-statistic>
        </n-gi>
      </n-grid>
      <template #title>
        <a
          :href="homepage"
          style=" color: inherit;text-decoration: none;"
        >浦东公租房扩展</a>
      </template>
      <template #avatar>
        <n-avatar
          class="no-background-color"
          src="../../img/logo.svg"
        />
      </template>
      <template #extra>
        <n-space>
          <n-popover trigger="hover" :show-arrow="false">
            <template #trigger>
              <n-button
                quaternary
                circle
                type="success"
                title="刷新数据"
                :loading="isLoading"
                @click="handleRefresh"
              >
                <template #icon>
                  <n-icon><RefreshOutlined /></n-icon>
                </template>
              </n-button>
            </template>
            <span>最后更新: {{ lastUpdatedTime }}</span>
          </n-popover>
          <n-popover trigger="hover" :show-arrow="false">
            <template #trigger>
              <n-button
                quaternary
                circle
                :type="autoRefreshConfig.enabled ? 'warning' : 'default'"
                title="自动刷新"
                :class="{ 'auto-refresh-active': autoRefreshConfig.enabled }"
                :loading="isAutoRefreshing"
                @click="toggleAutoRefreshPanel"
              >
                <template #icon>
                  <n-icon>
                    <AlarmOnFilled v-if="autoRefreshConfig.enabled" />
                    <AlarmOffFilled v-else />
                  </n-icon>
                </template>
              </n-button>
            </template>
            <div v-if="autoRefreshConfig.enabled" class="auto-refresh-info">
              <span>下次刷新: {{ formattedTimeUntilNextRefresh }}</span>
            </div>
            <span v-else>自动刷新已关闭</span>
          </n-popover>
          <n-button
            quaternary
            circle
            type="info"
            title="筛选"
            :class="{ 'filter-active': showFilterPanel }"
            @click="toggleFilterPanel"
          >
            <template #icon>
              <n-icon><FilterListOutlined /></n-icon>
            </template>
          </n-button>
          <n-button
            quaternary
            circle
            type="primary"
            title="更多功能"
            @click="openActionPage"
          >
            <template #icon>
              <n-icon><LocalFireDepartmentFilled /></n-icon>
            </template>
          </n-button>
          <n-button
            quaternary
            circle
            type="default"
            title="打开选项页面"
            @click="openOptionsPage"
          >
            <template #icon>
              <n-icon><TuneFilled /></n-icon>
            </template>
          </n-button>
        </n-space>
      </template>
      <template #footer>
        <div class="summary">
          当前共新增 <span class="count">{{ newProjects.length }}</span> 个小区， <span class="count">{{ newHouses.length }}</span> 个房源。
        </div>
      </template>
    </n-page-header>

    <div v-if="showFilterPanel" class="filter-panel">
      <n-card size="small" title="筛选条件">
        <n-form :label-placement="'left'" :label-width="80">
          <n-form-item label="关键词">
            <n-input
              v-model:value="localFilterConfig.keywords"
              placeholder="搜索小区名、地址..."
              clearable
            />
          </n-form-item>

          <n-form-item label="租金范围">
            <n-space>
              <n-input
                v-model:value="localFilterConfig.minRent"
                type="number"
                placeholder="最低"
                style="width: 100px"
              />
              <span>-</span>
              <n-input
                v-model:value="localFilterConfig.maxRent"
                type="number"
                placeholder="最高"
                style="width: 100px"
              />
            </n-space>
          </n-form-item>

          <n-form-item label="面积范围">
            <n-space>
              <n-input
                v-model:value="localFilterConfig.minArea"
                type="number"
                placeholder="最小"
                style="width: 100px"
              />
              <span>-</span>
              <n-input
                v-model:value="localFilterConfig.maxArea"
                type="number"
                placeholder="最大"
                style="width: 100px"
              />
            </n-space>
          </n-form-item>

          <n-form-item label="户型">
            <n-select
              v-model:value="localFilterConfig.typeNames"
              :options="houseTypeOptions"
              multiple
              placeholder="选择户型"
              max-tag-count="3"
            />
          </n-form-item>

          <n-form-item label="区域">
            <n-select
              v-model:value="localFilterConfig.townships"
              :options="townshipOptions"
              multiple
              placeholder="选择区域"
              max-tag-count="3"
            />
          </n-form-item>

          <n-form-item label="排序方式">
            <n-space>
              <n-select
                v-model:value="localFilterConfig.sortBy"
                :options="[
                  { label: '默认排序', value: 'default' },
                  { label: '按租金', value: 'rent' },
                  { label: '按面积', value: 'area' },
                  { label: '按已选人数', value: 'queueCount' },
                ]"
                placeholder="排序字段"
                style="width: 150px"
              />
              <n-select
                v-model:value="localFilterConfig.sortOrder"
                :options="[
                  { label: '升序', value: 'asc' },
                  { label: '降序', value: 'desc' },
                ]"
                placeholder="排序方式"
                style="width: 100px"
              />
            </n-space>
          </n-form-item>

          <n-form-item label="仅显示收藏">
            <n-switch v-model:value="localFilterConfig.onlyFavorite" />
          </n-form-item>
        </n-form>

        <n-space justify="end" style="margin-top: 16px">
          <n-button size="small" @click="resetFilter">重置</n-button>
          <n-button size="small" type="primary" @click="applyFilter">应用</n-button>
        </n-space>
      </n-card>
    </div>

    <div v-if="showAutoRefreshPanel" class="auto-refresh-panel">
      <n-card size="small" title="自动刷新设置">
        <n-form :label-placement="'left'" :label-width="100">
          <n-form-item label="开启自动刷新">
            <n-switch
              v-model:value="autoRefreshConfig.enabled"
              @update:value="handleToggleAutoRefresh"
            />
          </n-form-item>

          <n-form-item label="刷新间隔">
            <n-select
              v-model:value="autoRefreshConfig.interval"
              :options="intervalOptions"
              placeholder="选择刷新间隔"
              :disabled="!autoRefreshConfig.enabled"
              style="width: 150px"
              @update:value="handleIntervalChange"
            />
          </n-form-item>

          <n-form-item v-if="autoRefreshConfig.enabled" label="下次刷新">
            <n-space>
              <n-icon><AccessTimeFilled /></n-icon>
              <span>{{ formattedTimeUntilNextRefresh }}</span>
            </n-space>
          </n-form-item>
        </n-form>

        <n-alert v-if="autoRefreshConfig.enabled" type="info" style="margin-top: 12px">
          自动刷新将按设定的间隔自动获取最新房源数据，帮助您及时发现可租房源。
        </n-alert>
      </n-card>
    </div>

    <div v-if="isLoading" class="loading-container">
      <n-spin size="large">
        <template #description>
          加载中...
        </template>
      </n-spin>
    </div>

    <div v-else-if="isError" class="error-container">
      <n-alert type="error" title="加载失败">
        {{ errorMessage }}
        <n-button text type="error" style="margin-left: 8px" @click="handleRefresh">
          重试
        </n-button>
      </n-alert>
    </div>

    <div v-else class="house-list">
      <HouseList
        :houses="filteredHouses"
        :show-favorite="true"
        :favorite-ids="Array.from(favoriteHouseIds)"
        @toggle-favorite="handleToggleFavorite"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.wrapper {
  min-height: 500px;

  .no-background-color {
    background-color: transparent;
  }

  .stats-grid {
    margin-bottom: 8px;
  }

  .summary {
    .count {
      font-size: 16px;
      font-weight: bold;
      color: #52c41a;
    }
  }

  .filter-active {
    background-color: rgba(32, 128, 240, 0.1);
  }

  .auto-refresh-active {
    background-color: rgba(250, 173, 20, 0.1);
  }

  .auto-refresh-info {
    display: flex;
    flex-direction: column;
    gap: 4px;

    span {
      font-size: 12px;
      color: #faad14;
      font-weight: 500;
    }
  }

  .filter-panel,
  .auto-refresh-panel {
    margin: 12px 16px;
    animation: slideInUp 0.2s ease-out;
  }

  .loading-container,
  .error-container {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 60px 20px;
  }

  .house-list {
    margin-top: 12px;
    padding: 0 16px 16px;
  }
}

@keyframes slideInUp {
  from {
    transform: translateY(-10px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}
</style>
