import type { MapVendor } from './map-auth-code'
import { MapAuthCode } from './map-auth-code'
import type { ProjectProperty } from './project-property'
import type { MapLocation } from './map-location'

export interface FavoriteHouse {
  id: number
  fullName: string
  projectName: string
  rent: number
  area: string
  typeName: number
  addedAt: number
}

export interface FavoriteProject {
  id: number
  name: string
  townshipName: string
  addedAt: number
}

export interface QuickFilterConfig {
  minRent: number | null
  maxRent: number | null
  minArea: number | null
  maxArea: number | null
  typeNames: number[]
  townships: string[]
  keywords: string
  onlyFavorite: boolean
  sortBy: 'rent' | 'area' | 'queueCount' | 'default'
  sortOrder: 'asc' | 'desc'
}

export interface AutoRefreshConfig {
  enabled: boolean
  interval: number
  lastRefreshTime: number
}

export interface UiConfig {
  mapZoom: number
  mapCenter: { lng: number; lat: number } | null
  darkMode: boolean
  compactView: boolean
}

export class Options {
  projectProperties: ProjectProperty[] = []
  mapAuthCode: Record<MapVendor, MapAuthCode> = {
    amap: new MapAuthCode(),
    baidu: new MapAuthCode(),
  }

  starLocations: MapLocation[] = []

  favoriteHouses: FavoriteHouse[] = []

  favoriteProjects: FavoriteProject[] = []

  quickFilterConfig: QuickFilterConfig = {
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
  }

  autoRefreshConfig: AutoRefreshConfig = {
    enabled: false,
    interval: 60000,
    lastRefreshTime: 0,
  }

  uiConfig: UiConfig = {
    mapZoom: 12,
    mapCenter: null,
    darkMode: false,
    compactView: false,
  }

  static default(): Options {
    return new Options()
  }

  /**
   * 标准化配置项
   * @param options 部分配置项
   * @param ref 参考配置项
   * @returns 标准化后的配置项
   */
  static normalize(options: Partial<Options>, ref?: Options): Options {
    let refOptions: Options
    if (ref) {
      refOptions = ref
    } else {
      refOptions = Options.default()
    }

    if (options.projectProperties === undefined || options.projectProperties === null) {
      options.projectProperties = refOptions.projectProperties
    }
    if (options.mapAuthCode === undefined || options.mapAuthCode === null) {
      options.mapAuthCode = refOptions.mapAuthCode
    }
    if (options.starLocations === undefined || options.starLocations === null) {
      options.starLocations = refOptions.starLocations
    }
    if (options.favoriteHouses === undefined || options.favoriteHouses === null) {
      options.favoriteHouses = refOptions.favoriteHouses
    }
    if (options.favoriteProjects === undefined || options.favoriteProjects === null) {
      options.favoriteProjects = refOptions.favoriteProjects
    }
    if (options.quickFilterConfig === undefined || options.quickFilterConfig === null) {
      options.quickFilterConfig = refOptions.quickFilterConfig
    }
    if (options.autoRefreshConfig === undefined || options.autoRefreshConfig === null) {
      options.autoRefreshConfig = refOptions.autoRefreshConfig
    }
    if (options.uiConfig === undefined || options.uiConfig === null) {
      options.uiConfig = refOptions.uiConfig
    }
    return options as Options
  }

  /**
   * 更新配置项
   * @param newOptions 新的配置项
   * @param oldOptions 原始配置项
   * @returns 更新后的配置项
   */
  static update(newOptions: Partial<Options>, oldOptions: Options): Options {
    return Options.normalize(newOptions, oldOptions)
  }
}
