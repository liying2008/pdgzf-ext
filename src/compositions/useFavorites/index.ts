import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { StorageChangeWrapper } from '~/libs/storage'
import { StorageService } from '~/libs/storage'
import type { FavoriteHouse, FavoriteProject, QuickFilterConfig } from '~/models/options'
import type { House } from '~/models/house'
import type { Project } from '~/models/project'

interface OptionalParamsType {
  onFirstLoaded?: (() => void)
}

export function useFavorites({ onFirstLoaded = undefined }: OptionalParamsType = {}) {
  const favoriteHouses = ref<FavoriteHouse[]>([])
  const favoriteProjects = ref<FavoriteProject[]>([])
  const quickFilterConfig = ref<QuickFilterConfig>({
    minRent: null,
    maxRent: null,
    minArea: null,
    maxArea: null,
    typeNames: [],
    townships: [],
    keywords: '',
    onlyFavorite: false,
    sortBy: 'default',
    sortOrder: 'asc',
  })

  const favoriteHouseIds = computed(() => new Set(favoriteHouses.value.map(h => h.id)))
  const favoriteProjectIds = computed(() => new Set(favoriteProjects.value.map(p => p.id)))

  query()

  onMounted(() => {
    StorageService.addStorageListener(onStorageChange)
  })

  onUnmounted(() => {
    StorageService.removeStorageListener(onStorageChange)
  })

  function onStorageChange(changes: StorageChangeWrapper) {
    if (StorageService.keyForOptions in changes) {
      const newOptions = changes[StorageService.keyForOptions].newValue
      if (newOptions) {
        if (newOptions.favoriteHouses) {
          favoriteHouses.value = newOptions.favoriteHouses
        }
        if (newOptions.favoriteProjects) {
          favoriteProjects.value = newOptions.favoriteProjects
        }
        if (newOptions.quickFilterConfig) {
          quickFilterConfig.value = newOptions.quickFilterConfig
        }
      }
    }
  }

  async function query() {
    const options = await StorageService.getOptions()
    favoriteHouses.value = options.favoriteHouses || []
    favoriteProjects.value = options.favoriteProjects || []
    quickFilterConfig.value = options.quickFilterConfig || quickFilterConfig.value
    onFirstLoaded && onFirstLoaded()
  }

  async function toggleHouseFavorite(house: House) {
    const isFavorite = favoriteHouseIds.value.has(house.id)
    let newFavorites: FavoriteHouse[]

    if (isFavorite) {
      newFavorites = favoriteHouses.value.filter(h => h.id !== house.id)
    } else {
      const newFavorite: FavoriteHouse = {
        id: house.id,
        fullName: house.fullName,
        projectName: house.project.name,
        rent: house.rent,
        area: house.area,
        typeName: house.typeName,
        addedAt: Date.now(),
      }
      newFavorites = [...favoriteHouses.value, newFavorite]
    }

    favoriteHouses.value = newFavorites
    await StorageService.savePartialOptions({ favoriteHouses: newFavorites })
    return !isFavorite
  }

  async function toggleProjectFavorite(project: Project) {
    const isFavorite = favoriteProjectIds.value.has(project.id)
    let newFavorites: FavoriteProject[]

    if (isFavorite) {
      newFavorites = favoriteProjects.value.filter(p => p.id !== project.id)
    } else {
      const newFavorite: FavoriteProject = {
        id: project.id,
        name: project.name,
        townshipName: project.townshipName,
        addedAt: Date.now(),
      }
      newFavorites = [...favoriteProjects.value, newFavorite]
    }

    favoriteProjects.value = newFavorites
    await StorageService.savePartialOptions({ favoriteProjects: newFavorites })
    return !isFavorite
  }

  async function saveQuickFilterConfig(config: Partial<QuickFilterConfig>) {
    const newConfig = { ...quickFilterConfig.value, ...config }
    quickFilterConfig.value = newConfig
    await StorageService.savePartialOptions({ quickFilterConfig: newConfig })
  }

  function isHouseFavorite(houseId: number): boolean {
    return favoriteHouseIds.value.has(houseId)
  }

  function isProjectFavorite(projectId: number): boolean {
    return favoriteProjectIds.value.has(projectId)
  }

  function filterAndSortHouses(houses: House[]): House[] {
    let result = [...houses]
    const config = quickFilterConfig.value

    if (config.onlyFavorite) {
      result = result.filter(h => favoriteHouseIds.value.has(h.id))
    }

    if (config.keywords && config.keywords.trim()) {
      const keywords = config.keywords.toLowerCase().trim()
      result = result.filter(h =>
        h.fullName.toLowerCase().includes(keywords)
        || h.project.name.toLowerCase().includes(keywords)
        || h.address.toLowerCase().includes(keywords),
      )
    }

    if (config.minRent !== null) {
      result = result.filter(h => h.rent >= config.minRent!)
    }

    if (config.maxRent !== null) {
      result = result.filter(h => h.rent <= config.maxRent!)
    }

    if (config.minArea !== null) {
      result = result.filter(h => parseFloat(h.area) >= config.minArea!)
    }

    if (config.maxArea !== null) {
      result = result.filter(h => parseFloat(h.area) <= config.maxArea!)
    }

    if (config.typeNames.length > 0) {
      result = result.filter(h => config.typeNames.includes(h.typeName))
    }

    if (config.townships.length > 0) {
      result = result.filter(h => config.townships.includes(h.project.townshipName))
    }

    if (config.sortBy !== 'default') {
      result.sort((a, b) => {
        let comparison = 0
        switch (config.sortBy) {
          case 'rent':
            comparison = a.rent - b.rent
            break
          case 'area':
            comparison = parseFloat(a.area) - parseFloat(b.area)
            break
          case 'queueCount':
            comparison = a.queueCount - b.queueCount
            break
        }
        return config.sortOrder === 'desc' ? -comparison : comparison
      })
    }

    return result
  }

  return {
    favoriteHouses,
    favoriteProjects,
    favoriteHouseIds,
    favoriteProjectIds,
    quickFilterConfig,
    toggleHouseFavorite,
    toggleProjectFavorite,
    saveQuickFilterConfig,
    isHouseFavorite,
    isProjectFavorite,
    filterAndSortHouses,
  }
}
