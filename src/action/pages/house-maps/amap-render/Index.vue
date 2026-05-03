<script setup lang="ts">
import AMapLoader from '@amap/amap-jsapi-loader'
import { computed, reactive, ref, watch, onUnmounted, nextTick } from 'vue'
import {
  FullscreenExitOutlined,
  FullscreenOutlined,
  StarBorderRound,
  ZoomInOutlined,
  ZoomOutOutlined,
  MyLocationOutlined,
  LayersOutlined,
  SearchOutlined,
  RefreshOutlined,
} from '@vicons/material'
import { useMessage, useLoadingBar } from 'naive-ui'
import StarLocationModal from '../components/StarLocationModal.vue'
import StarLocationManagerModal from '../components/StarLocationManagerModal.vue'
import { LngLat } from './models'
import type { Project } from '~/models/project'
import type { MapAuthCode } from '~/models/map-auth-code'
import type { ProjectProperty } from '~/models/project-property'
import type { ProjectPropertyValues } from '~/models/property-value'
import { MapLocation } from '~/models/map-location'

interface Props {
  isReady: boolean
  mapAuthCode: MapAuthCode
  projects: Project[]
  projectProperties: ProjectProperty[]
  ppv: ProjectPropertyValues
  starLocations: MapLocation[]
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'addStarLocation', location: MapLocation): void
  (e: 'updateStarLocations', locations: MapLocation[]): void
}>()

const message = useMessage()
const loadingBar = useLoadingBar()

const _amap = ref<any>(null)
const _map = ref<any>(null)
const _infoWindow = ref<any>(null)
const _projectMarkers = ref<any[]>([])
const _starMarkers = ref<any[]>([])
const _tempMarkers = ref<any[]>([])
const _markerClusterer = ref<any>(null)

const contextMenuPositon = ref(new LngLat())
const tempMarkerCount = ref(0)
const isFullScreen = ref(false)
const isMapLoading = ref(false)
const isMarkersUpdating = ref(false)
const mapContainerRef = ref<HTMLElement | null>(null)
const searchKeyword = ref('')
const showSearchPanel = ref(false)
const currentZoom = ref(12)
const isUserInteracting = ref(false)

const poiMarkerBlueUrl = browser.runtime.getURL('img/poi-marker-blue.png')
const poiMarkerRedUrl = browser.runtime.getURL('img/poi-marker-red.png')
const poiMarkerStarUrl = browser.runtime.getURL('img/poi-marker-star.png')

const starLocationModalVisible = ref(false)
const starLocationManagerModalVisible = ref(false)
const editedStarLocation = reactive(new MapLocation())

const CLUSTER_THRESHOLD = 50
const DEBOUNCE_DELAY = 150
const LABEL_ZOOM_THRESHOLD = 14

let updateMarkersTimer: ReturnType<typeof setTimeout> | null = null
let mapMoveTimer: ReturnType<typeof setTimeout> | null = null

const mapCenter = computed(() => {
  if (props.projects.length === 0) {
    return [121.4737, 31.2304]
  }
  let totalLng = 0
  let totalLat = 0
  props.projects.forEach((project) => {
    totalLng += project.longitude
    totalLat += project.latitude
  })
  return [totalLng / props.projects.length, totalLat / props.projects.length]
})

const filteredProjects = computed(() => {
  if (!searchKeyword.value.trim()) {
    return props.projects
  }
  const keyword = searchKeyword.value.toLowerCase().trim()
  return props.projects.filter(p =>
    p.name.toLowerCase().includes(keyword)
    || p.townshipName.toLowerCase().includes(keyword),
  )
})

const shouldUseCluster = computed(() => {
  return filteredProjects.value.length > CLUSTER_THRESHOLD
})

function debounce<T extends (...args: any[]) => any>(fn: T, delay: number): T {
  let timer: ReturnType<typeof setTimeout> | null = null
  return function (this: any, ...args: Parameters<T>) {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => fn.apply(this, args), delay)
  } as T
}

function throttledRAF(callback: () => void) {
  requestAnimationFrame(() => {
    requestAnimationFrame(callback)
  })
}

watch(() => props.isReady, (newVal) => {
  if (newVal) {
    initMap()
  }
})

watch(() => props.starLocations, () => {
  if (_amap.value && _map.value) {
    debouncedUpdateStarMarkers()
  }
}, { deep: true })

watch(() => props.projects, () => {
  if (_amap.value && _map.value) {
    debouncedUpdateProjectMarkers()
  }
}, { deep: true })

watch(filteredProjects, () => {
  if (_amap.value && _map.value) {
    debouncedUpdateProjectMarkers()
  }
})

const debouncedUpdateProjectMarkers = debounce(() => {
  if (_amap.value && _map.value) {
    updateProjectMarkers()
  }
}, DEBOUNCE_DELAY)

const debouncedUpdateStarMarkers = debounce(() => {
  if (_amap.value && _map.value) {
    updateStarMarkers()
  }
}, DEBOUNCE_DELAY)

onUnmounted(() => {
  if (updateMarkersTimer) {
    clearTimeout(updateMarkersTimer)
  }
  if (mapMoveTimer) {
    clearTimeout(mapMoveTimer)
  }
  if (_markerClusterer.value) {
    _markerClusterer.value.setMap(null)
    _markerClusterer.value = null
  }
  if (_map.value) {
    _map.value.destroy()
  }
})

function getPropertyName(propertyId: string) {
  return props.projectProperties.find((item) => item.id === propertyId)?.name || '<未知属性>'
}

function createInfoWindowContent(project: Project): string {
  const ppv = props.ppv[project.name]
  let extraInfo = ''
  if (ppv) {
    for (const key in ppv) {
      extraInfo += `<div class="info-item"><span class="info-label">${getPropertyName(key)}：</span><span class="info-value">${ppv[key]}</span></div>`
    }
  }

  return `
    <div class="info-window-content">
      <div class="info-title">${project.name}</div>
      <div class="info-body">
        <div class="info-item"><span class="info-label">区域：</span><span class="info-value">${project.townshipName}</span></div>
        <div class="info-item"><span class="info-label">总房源：</span><span class="info-value">${project.houseCount}套</span></div>
        <div class="info-item"><span class="info-label">可租：</span><span class="info-value rentable">${project.rentableCount}套</span></div>
        ${extraInfo}
      </div>
    </div>
  `
}

function createStarInfoWindowContent(location: MapLocation): string {
  return `
    <div class="info-window-content">
      <div class="info-title star-title">⭐ ${location.name}</div>
      <div class="info-body">
        <div class="info-item"><span class="info-label">描述：</span><span class="info-value">${location.description || '暂无描述'}</span></div>
        <div class="info-item"><span class="info-label">经度：</span><span class="info-value">${location.lng.toFixed(6)}</span></div>
        <div class="info-item"><span class="info-label">纬度：</span><span class="info-value">${location.lat.toFixed(6)}</span></div>
      </div>
    </div>
  `
}

function clearMarkers(markers: any[]) {
  markers.forEach((marker) => {
    if (marker) {
      marker.setMap(null)
      marker.off('click')
    }
  })
  markers.length = 0
}

function clearClusterer() {
  if (_markerClusterer.value) {
    _markerClusterer.value.setMap(null)
    _markerClusterer.value = null
  }
}

function updateMarkerVisibility() {
  if (!_map.value) return

  const zoom = _map.value.getZoom()
  currentZoom.value = zoom

  const showLabels = zoom >= LABEL_ZOOM_THRESHOLD

  _projectMarkers.value.forEach((marker) => {
    if (showLabels) {
      marker.show()
      const label = marker.getLabel()
      if (label) {
        label.content = label.content
      }
    } else {
      marker.show()
    }
  })
}

function updateProjectMarkers() {
  if (!_amap.value || !_map.value) return

  isMarkersUpdating.value = true

  throttledRAF(() => {
    const AMap = _amap.value
    const map = _map.value

    if (shouldUseCluster.value) {
      clearClusterer()
      clearMarkers(_projectMarkers.value)

      const markers: any[] = []
      const markerIcon = new AMap.Icon({
        size: new AMap.Size(25, 34),
        image: poiMarkerBlueUrl,
        imageSize: new AMap.Size(25, 34),
      })

      filteredProjects.value.forEach((project) => {
        const marker = new AMap.Marker({
          position: [project.longitude, project.latitude],
          icon: markerIcon,
          anchor: 'bottom-center',
          zIndex: 10,
          extData: project,
        })

        const labelContent = `
          <div class="custom-marker-label">
            <div class="project-name">${project.name}</div>
            <div class="project-stats">
              <span class="stat-item">可租: ${project.rentableCount}</span>
            </div>
          </div>
        `
        marker.setLabel({
          direction: 'right',
          offset: new AMap.Pixel(8, -10),
          content: labelContent,
        })

        marker.on('click', () => {
          if (_infoWindow.value) {
            _infoWindow.value.close()
          }
          const infoWindow = new AMap.InfoWindow({
            content: createInfoWindowContent(project),
            offset: new AMap.Pixel(0, -35),
            showShadow: false,
          })
          _infoWindow.value = infoWindow
          infoWindow.open(map, marker.getPosition())
        })

        markers.push(marker)
        _projectMarkers.value.push(marker)
      })

      AMap.plugin('AMap.MarkerClusterer', () => {
        _markerClusterer.value = new AMap.MarkerClusterer(map, markers, {
          gridSize: 80,
          minClusterSize: 3,
          renderClusterMarker: (context: any) => {
            const count = context.count
            const size = Math.min(60, 30 + Math.log(count) * 5)
            context.marker.setOffset(new AMap.Pixel(-size / 2, -size / 2))
            context.marker.setContent(`
              <div style="
                background-color: rgba(24, 144, 255, 0.85);
                height: ${size}px;
                width: ${size}px;
                line-height: ${size}px;
                border-radius: ${size / 2}px;
                color: #fff;
                text-align: center;
                font-size: ${Math.max(12, size / 3)}px;
                font-weight: 600;
                box-shadow: 0 2px 8px rgba(24, 144, 255, 0.4);
              ">${count}</div>
            `)
          },
        })
      })
    } else {
      clearClusterer()
      clearMarkers(_projectMarkers.value)

      const markerIcon = new AMap.Icon({
        size: new AMap.Size(25, 34),
        image: poiMarkerBlueUrl,
        imageSize: new AMap.Size(25, 34),
      })

      filteredProjects.value.forEach((project) => {
        const marker = new AMap.Marker({
          position: [project.longitude, project.latitude],
          icon: markerIcon,
          anchor: 'bottom-center',
          offset: new AMap.Pixel(0, 0),
          zIndex: 10,
        })

        const labelContent = `
          <div class="custom-marker-label">
            <div class="project-name">${project.name}</div>
            <div class="project-stats">
              <span class="stat-item">可租: ${project.rentableCount}</span>
            </div>
          </div>
        `
        marker.setLabel({
          direction: 'right',
          offset: new AMap.Pixel(8, -10),
          content: labelContent,
        })

        marker.on('click', () => {
          if (_infoWindow.value) {
            _infoWindow.value.close()
          }
          const infoWindow = new AMap.InfoWindow({
            content: createInfoWindowContent(project),
            offset: new AMap.Pixel(0, -35),
            showShadow: false,
          })
          _infoWindow.value = infoWindow
          infoWindow.open(map, marker.getPosition())
        })

        marker.setMap(map)
        _projectMarkers.value.push(marker)
      })
    }

    if (filteredProjects.value.length > 0) {
      const bounds = new AMap.Bounds()
      filteredProjects.value.forEach((p) => {
        bounds.extend([p.longitude, p.latitude])
      })
      map.setBounds(bounds, false, [60, 60, 60, 60])
    }

    updateMarkerVisibility()
    isMarkersUpdating.value = false
  })
}

function updateStarMarkers() {
  if (!_amap.value || !_map.value) return

  throttledRAF(() => {
    clearMarkers(_starMarkers.value)

    const AMap = _amap.value
    const map = _map.value

    const starIcon = new AMap.Icon({
      size: new AMap.Size(24, 24),
      image: poiMarkerStarUrl,
      imageSize: new AMap.Size(24, 24),
    })

    props.starLocations.forEach((location) => {
      const marker = new AMap.Marker({
        position: [location.lng, location.lat],
        icon: starIcon,
        anchor: 'center',
        zIndex: 20,
      })

      marker.setLabel({
        direction: 'right',
        offset: new AMap.Pixel(8, 0),
        content: `<div class="star-marker-label">${location.name}</div>`,
      })

      marker.on('click', () => {
        if (_infoWindow.value) {
          _infoWindow.value.close()
        }
        const infoWindow = new AMap.InfoWindow({
          content: createStarInfoWindowContent(location),
          offset: new AMap.Pixel(0, -35),
          showShadow: false,
        })
        _infoWindow.value = infoWindow
        infoWindow.open(map, marker.getPosition())
      })

      marker.setMap(map)
      _starMarkers.value.push(marker)
    })
  })
}

function loadPlugins(AMap: any, map: any) {
  AMap.plugin([
    'AMap.Scale',
    'AMap.ToolBar',
    'AMap.MapType',
    'AMap.Geolocation',
    'AMap.OverView',
    'AMap.MarkerClusterer',
  ], () => {
    const scale = new AMap.Scale()
    const toolbar = new AMap.ToolBar({
      position: 'LT',
      offset: [10, 10],
    })
    const mapType = new AMap.MapType({
      defaultType: 0,
      showRoad: true,
    })
    const geolocation = new AMap.Geolocation({
      enableHighAccuracy: true,
      timeout: 10000,
      buttonPosition: 'RB',
      buttonOffset: new AMap.Pixel(10, 20),
      zoomToAccuracy: true,
      showMarker: true,
      showCircle: true,
      panToLocation: true,
    })

    map.addControl(scale)
    map.addControl(toolbar)
    map.addControl(mapType)
    map.addControl(geolocation)

    map.on('movestart', () => {
      isUserInteracting.value = true
    })

    map.on('moveend', () => {
      isUserInteracting.value = false
      if (mapMoveTimer) {
        clearTimeout(mapMoveTimer)
      }
      mapMoveTimer = setTimeout(() => {
        updateMarkerVisibility()
      }, DEBOUNCE_DELAY)
    })

    map.on('zoomstart', () => {
      isUserInteracting.value = true
    })

    map.on('zoomend', () => {
      isUserInteracting.value = false
      const zoom = map.getZoom()
      currentZoom.value = zoom
      updateMarkerVisibility()
    })
  })
}

function addTempMarkers(AMap: any, map: any) {
  const markerIcon = new AMap.Icon({
    size: new AMap.Size(25, 34),
    image: poiMarkerRedUrl,
    imageSize: new AMap.Size(25, 34),
  })

  tempMarkerCount.value += 1
  const tempLabelText = `临时标记${tempMarkerCount.value}`
  const labelText = prompt('标记点名称', tempLabelText)
  if (!labelText) {
    tempMarkerCount.value -= 1
    return
  }

  const marker = new AMap.Marker({
    icon: markerIcon,
    position: contextMenuPositon.value,
    anchor: 'bottom-center',
    zIndex: 15,
    animation: 'AMAP_ANIMATION_DROP',
  })

  marker.setLabel({
    direction: 'right',
    offset: new AMap.Pixel(8, 0),
    content: `<div class="temp-marker-label">${labelText}</div>`,
  })

  marker.setMap(map)
  _tempMarkers.value.push(marker)
  message.success('临时标记已添加')
}

function createContextMenu(AMap: any, map: any) {
  const contextMenu = new AMap.ContextMenu()

  contextMenu.addItem('放大一级', () => {
    map.zoomIn()
  }, 0)

  contextMenu.addItem('缩小一级', () => {
    map.zoomOut()
  }, 1)

  contextMenu.addItem('添加临时标记', () => {
    addTempMarkers(AMap, map)
    contextMenu.close()
  }, 2)

  contextMenu.addItem('收藏地点', () => {
    const location = MapLocation.with({
      lng: contextMenuPositon.value.lng,
      lat: contextMenuPositon.value.lat,
    })
    showStarLocationModal(location)
    contextMenu.close()
  }, 3)

  contextMenu.addItem('显示当前经纬度', () => {
    if (_infoWindow.value) {
      _infoWindow.value.close()
    }
    const content = `
      <div class="info-window-content">
        <div class="info-title">坐标信息</div>
        <div class="info-body">
          <div class="info-item"><span class="info-label">经度：</span><span class="info-value">${contextMenuPositon.value.lng.toFixed(8)}</span></div>
          <div class="info-item"><span class="info-label">纬度：</span><span class="info-value">${contextMenuPositon.value.lat.toFixed(8)}</span></div>
        </div>
      </div>
    `
    const infoWindow = new AMap.InfoWindow({
      content,
      offset: new AMap.Pixel(0, -35),
    })
    _infoWindow.value = infoWindow
    infoWindow.open(map, contextMenuPositon.value)
    contextMenu.close()
  }, 4)

  map.on('rightclick', (e: any) => {
    contextMenu.open(map, e.lnglat)
    contextMenuPositon.value = e.lnglat
  })
}

async function initMap() {
  isMapLoading.value = true
  loadingBar.start()

  try {
    window._AMapSecurityConfig = {
      securityJsCode: props.mapAuthCode.secret!,
    }

    const AMap = await AMapLoader.load({
      key: props.mapAuthCode.key!,
      version: '2.0',
      plugins: [
        'AMap.Scale',
        'AMap.ToolBar',
        'AMap.MapType',
        'AMap.Geolocation',
        'AMap.OverView',
        'AMap.MarkerClusterer',
        'AMap.ContextMenu',
      ],
    })

    _amap.value = AMap

    const map = new AMap.Map('container', {
      center: mapCenter.value,
      zoom: 12,
      zoomEnable: true,
      dragEnable: true,
      keyboardEnable: true,
      doubleClickZoom: true,
      scrollWheel: true,
      touchZoom: true,
      viewMode: '2D',
      pitch: 0,
      rotateEnable: false,
      showLabel: true,
      animateEnable: true,
      jogEnable: true,
      resizeEnable: true,
    })

    _map.value = map

    loadPlugins(AMap, map)
    updateProjectMarkers()
    updateStarMarkers()
    createContextMenu(AMap, map)

    await nextTick()
    loadingBar.finish()
    message.success('地图加载成功')
  } catch (error) {
    console.error('Map loading error:', error)
    loadingBar.error()
    message.error('地图加载失败，请检查配置')
  } finally {
    isMapLoading.value = false
  }
}

async function refreshMap() {
  if (!_amap.value || !_map.value) {
    message.warning('地图尚未加载')
    return
  }

  message.loading('正在刷新标记...', { duration: 0 })
  try {
    updateProjectMarkers()
    updateStarMarkers()
    message.success('标记已刷新')
  } catch (error) {
    message.error('刷新失败')
  }
}

function toggleFullscreen() {
  if (isFullScreen.value) {
    mapContainerRef.value?.classList.remove('fullscreen')
  } else {
    mapContainerRef.value?.classList.add('fullscreen')
  }
  isFullScreen.value = !isFullScreen.value
  if (_map.value) {
    throttledRAF(() => {
      _map.value.resize()
    })
  }
}

function zoomIn() {
  if (_map.value) {
    _map.value.zoomIn()
  }
}

function zoomOut() {
  if (_map.value) {
    _map.value.zoomOut()
  }
}

function locateMe() {
  if (_map.value && _amap.value) {
    const AMap = _amap.value
    const loadingMsg = message.loading('正在定位...', { duration: 0 })

    _map.plugin('AMap.Geolocation', () => {
      const geolocation = new AMap.Geolocation({
        enableHighAccuracy: true,
        timeout: 10000,
        zoomToAccuracy: true,
        showMarker: true,
        showCircle: true,
      })
      geolocation.getCurrentPosition((status: string, result: any) => {
        loadingMsg.destroy()
        if (status === 'complete') {
          message.success('定位成功')
        } else {
          message.error(`定位失败: ${result.message}`)
        }
      })
    })
  }
}

function showStarLocationModal(location: MapLocation) {
  Object.assign(editedStarLocation, location)
  starLocationModalVisible.value = true
}

function showStarLocationManagerModal() {
  starLocationManagerModalVisible.value = true
}

function onAddStarLocation(location: MapLocation) {
  emit('addStarLocation', location)
}

function onStarLocationsChange(locations: MapLocation[]) {
  emit('updateStarLocations', locations)
}

function handleSearch() {
  if (filteredProjects.value.length === 0) {
    message.warning('未找到匹配的小区')
    return
  }
  if (_map.value && filteredProjects.value.length > 0) {
    const bounds = new (_amap.value).Bounds()
    filteredProjects.value.forEach((p) => {
      bounds.extend([p.longitude, p.latitude])
    })
    _map.value.setBounds(bounds, false, [60, 60, 60, 60])
  }
}
</script>

<template>
  <div class="amap-render-wrapper">
    <div
      id="container"
      ref="mapContainerRef"
      class="map-container"
    >
      <div v-if="isMapLoading" class="map-loading-overlay">
        <n-spin size="large">
          <template #description>
            地图加载中...
          </template>
        </n-spin>
      </div>
    </div>

    <div class="control-panel left-panel">
      <div class="control-group">
        <n-button
          quaternary
          circle
          type="default"
          title="放大"
          @click="zoomIn"
        >
          <template #icon>
            <n-icon><ZoomInOutlined /></n-icon>
          </template>
        </n-button>
        <n-button
          quaternary
          circle
          type="default"
          title="缩小"
          @click="zoomOut"
        >
          <template #icon>
            <n-icon><ZoomOutOutlined /></n-icon>
          </template>
        </n-button>
        <n-button
          quaternary
          circle
          type="default"
          title="定位"
          @click="locateMe"
        >
          <template #icon>
            <n-icon><MyLocationOutlined /></n-icon>
          </template>
        </n-button>
      </div>
    </div>

    <div class="control-panel right-panel">
      <div class="control-group">
        <n-button
          quaternary
          circle
          type="default"
          title="刷新标记"
          :loading="isMarkersUpdating"
          @click="refreshMap"
        >
          <template #icon>
            <n-icon><RefreshOutlined /></n-icon>
          </template>
        </n-button>
        <n-button
          quaternary
          circle
          type="warning"
          title="管理收藏地点"
          @click="showStarLocationManagerModal"
        >
          <template #icon>
            <n-icon><StarBorderRound /></n-icon>
          </template>
        </n-button>
        <n-button
          quaternary
          circle
          type="primary"
          title="搜索"
          @click="showSearchPanel = !showSearchPanel"
        >
          <template #icon>
            <n-icon><SearchOutlined /></n-icon>
          </template>
        </n-button>
        <n-button
          quaternary
          circle
          type="default"
          title="全屏"
          @click="toggleFullscreen"
        >
          <template #icon>
            <n-icon>
              <FullscreenExitOutlined v-if="isFullScreen" />
              <FullscreenOutlined v-else />
            </n-icon>
          </template>
        </n-button>
      </div>
    </div>

    <div v-if="showSearchPanel" class="search-panel">
      <n-card size="small" title="搜索小区">
        <n-input
          v-model:value="searchKeyword"
          placeholder="输入小区名称或区域..."
          clearable
          @keyup.enter="handleSearch"
        >
          <template #suffix>
            <n-button quaternary size="small" @click="handleSearch">
              <template #icon>
                <n-icon><SearchOutlined /></n-icon>
              </template>
            </n-button>
          </template>
        </n-input>
        <div v-if="searchKeyword" class="search-result-count">
          找到 <span class="count">{{ filteredProjects.length }}</span> 个匹配小区
        </div>
      </n-card>
    </div>

    <StarLocationModal
      :show="starLocationModalVisible"
      :location="editedStarLocation"
      @add-star-location="onAddStarLocation"
      @close="starLocationModalVisible = false"
    />
    <StarLocationManagerModal
      :show="starLocationManagerModalVisible"
      :star-locations="starLocations"
      @change="onStarLocationsChange"
      @close="starLocationManagerModalVisible = false"
    />
  </div>
</template>

<style scoped lang="scss">
.amap-render-wrapper {
  position: relative;
  height: 100%;
  width: 100%;

  .map-container {
    width: 100%;
    height: 100%;
    position: relative;

    &.fullscreen {
      position: fixed;
      top: 0;
      left: 0;
      z-index: 9999;
      width: 100vw;
      height: 100vh;
    }

    .map-loading-overlay {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(255, 255, 255, 0.9);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    }

    :deep(.amap-marker-label) {
      background-color: transparent;
      border: 0;
      padding: 0;
      margin: 0;
    }

    :deep(.custom-marker-label) {
      background: rgba(255, 255, 255, 0.95);
      border-radius: 4px;
      padding: 6px 10px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
      font-size: 12px;
      max-width: 200px;

      .project-name {
        font-weight: 600;
        color: #1890ff;
        margin-bottom: 2px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .project-stats {
        color: #666;
        font-size: 11px;

        .stat-item {
          margin-right: 8px;
        }
      }
    }

    :deep(.star-marker-label) {
      background: rgba(255, 248, 220, 0.95);
      border: 1px solid #faad14;
      border-radius: 4px;
      padding: 4px 8px;
      color: #c37e00;
      font-size: 12px;
      font-weight: 500;
    }

    :deep(.temp-marker-label) {
      background: rgba(255, 227, 227, 0.95);
      border: 1px solid #ff4d4f;
      border-radius: 4px;
      padding: 4px 8px;
      color: #c44b4b;
      font-size: 12px;
      font-weight: 500;
    }

    :deep(.info-window-content) {
      min-width: 200px;
      max-width: 300px;

      .info-title {
        font-size: 14px;
        font-weight: 600;
        color: #1890ff;
        padding-bottom: 8px;
        border-bottom: 1px solid #f0f0f0;
        margin-bottom: 8px;

        &.star-title {
          color: #c37e00;
        }
      }

      .info-body {
        .info-item {
          margin-bottom: 6px;
          font-size: 12px;

          .info-label {
            color: #999;
          }

          .info-value {
            color: #333;
          }

          &.rentable .info-value {
            color: #52c41a;
            font-weight: 600;
          }
        }
      }
    }
  }

  .control-panel {
    position: absolute;
    z-index: 1001;

    .control-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
      background: rgba(255, 255, 255, 0.95);
      padding: 8px;
      border-radius: 8px;
      box-shadow: 0 2px 12px rgba(0, 0, 0, 0.15);
    }
  }

  .left-panel {
    top: 20px;
    left: 20px;
  }

  .right-panel {
    top: 20px;
    right: 20px;
  }

  .search-panel {
    position: absolute;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 1002;
    width: 360px;

    .search-result-count {
      margin-top: 8px;
      font-size: 12px;
      color: #666;

      .count {
        color: #1890ff;
        font-weight: 600;
      }
    }
  }
}
</style>
