<script setup lang="ts">
import type { DataTableColumns } from 'naive-ui'
import { h, computed } from 'vue'
import { NButton, NIcon } from 'naive-ui'
import { StarFilled, StarBorderRound } from '@vicons/material'
import type { House } from '~/models/house'
import { getHouseType } from '~/tools'

interface Props {
  houses: House[]
  showFavorite?: boolean
  favoriteIds?: number[]
}

const props = withDefaults(defineProps<Props>(), {
  showFavorite: false,
  favoriteIds: () => [],
})

const emit = defineEmits<{
  (e: 'toggle-favorite', house: House): void
}>()

const favoriteIdSet = computed(() => new Set(props.favoriteIds))

const columns = computed<DataTableColumns<House>>(() => [
  ...(props.showFavorite ? [
    {
      title: '',
      key: 'favorite',
      width: 40,
      align: 'center',
      render: (row: House) => {
        const isFavorite = favoriteIdSet.value.has(row.id)
        return h(
          NButton,
          {
            quaternary: true,
            circle: true,
            size: 'small',
            type: isFavorite ? 'error' : 'default',
            onClick: () => emit('toggle-favorite', row),
            title: isFavorite ? '取消收藏' : '添加收藏',
          },
          {
            icon: () => h(
              NIcon,
              {
                style: isFavorite ? { color: '#f5222d' } : {},
              },
              { default: () => h(isFavorite ? StarFilled : StarBorderRound) },
            ),
          },
        )
      },
    },
  ] : []),
  {
    title: '名称',
    align: 'left',
    key: 'fullName',
    sorter: 'default',
    ellipsis: {
      tooltip: true,
    },
    render(row: House) {
      return h(
        'span',
        {
          class: ['item-fullname'],
          title: row.fullName,
        },
        { default: () => row.fullName },
      )
    },
  },
  {
    title: '小区',
    align: 'left',
    key: 'projectName',
    sorter: (a: House, b: House) => a.project.name.localeCompare(b.project.name),
    ellipsis: {
      tooltip: true,
    },
    render(row: House) {
      return h(
        'span',
        {
          title: row.project.name,
        },
        { default: () => row.project.name },
      )
    },
  },
  {
    title: '面积',
    align: 'center',
    key: 'area',
    sorter: (a: House, b: House) => parseFloat(a.area) - parseFloat(b.area),
    render(row: House) {
      return h(
        'span',
        {},
        { default: () => `${row.area}㎡` },
      )
    },
  },
  {
    title: '户型',
    align: 'center',
    key: 'typeName',
    sorter: 'default',
    render(row: House) {
      return h(
        'span',
        {},
        { default: () => getHouseType(row.typeName) },
      )
    },
  },
  {
    title: '已选',
    align: 'center',
    key: 'queueCount',
    sorter: (a: House, b: House) => a.queueCount - b.queueCount,
    render(row: House) {
      return h(
        'span',
        {
          class: row.queueCount > 0 ? 'queue-count-high' : '',
        },
        { default: () => row.queueCount },
      )
    },
  },
  {
    title: '租金',
    align: 'right',
    key: 'rent',
    sorter: (a: House, b: House) => a.rent - b.rent,
    render(row: House) {
      return h(
        'span',
        {
          class: ['item-rent'],
        },
        { default: () => `¥${row.rent}` },
      )
    },
  },
])
</script>

<template>
  <div class="house-list-wrapper">
    <n-data-table
      :columns="columns"
      :data="houses"
      striped
      :bordered="true"
      :single-line="false"
      size="small"
    />
    <div v-if="houses.length === 0" class="empty-hint">
      暂无房源数据
    </div>
  </div>
</template>

<style scoped lang="scss">
.house-list-wrapper {
  .queue-count-high {
    color: #faad14;
    font-weight: bold;
  }

  .item-rent {
    color: #1890ff;
    font-weight: 600;
  }

  .empty-hint {
    text-align: center;
    padding: 40px 20px;
    color: #999;
    font-size: 14px;
  }
}
</style>
