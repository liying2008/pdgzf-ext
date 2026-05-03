<script setup lang="ts">
import { ref } from 'vue'
import { NButton, NCard, NAlert, NInput, useMessage, useDialog, NSpace } from 'naive-ui'
import { DownloadOutlined, UploadOutlined, DeleteOutlined, SaveOutlined } from '@vicons/material'
import { StorageService } from '~/libs/storage'
import { Options } from '~/models/options'
import type { ProjectPropertyValues } from '~/models/property-value'

interface ExportData {
  version: string
  exportedAt: number
  options: Options
  ppv: ProjectPropertyValues
}

const message = useMessage()
const dialog = useDialog()

const importContent = ref('')
const isImporting = ref(false)
const isExporting = ref(false)

const APP_VERSION = '1.0.0'

async function exportConfig() {
  isExporting.value = true

  try {
    const options = await StorageService.getOptions()
    const ppv = await StorageService.getPPV()

    const exportData: ExportData = {
      version: APP_VERSION,
      exportedAt: Date.now(),
      options,
      ppv,
    }

    const jsonStr = JSON.stringify(exportData, null, 2)
    const blob = new Blob([jsonStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const filename = `pdgzf-ext-config-${dateStr}.json`

    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)

    message.success('配置导出成功')
  } catch (error) {
    console.error('Export error:', error)
    message.error('导出失败: ' + (error as Error).message)
  } finally {
    isExporting.value = false
  }
}

function parseImportContent(): ExportData | null {
  try {
    const content = importContent.value.trim()
    if (!content) {
      return null
    }

    const data = JSON.parse(content) as ExportData

    if (!data.options && !data.ppv) {
      throw new Error('无效的配置数据格式')
    }

    return data
  } catch (error) {
    throw new Error('JSON解析失败: ' + (error as Error).message)
  }
}

function validateImportData(data: ExportData): { valid: boolean; warnings: string[] } {
  const warnings: string[] = []

  if (data.version && data.version !== APP_VERSION) {
    warnings.push(`配置版本 (${data.version}) 与当前版本 (${APP_VERSION}) 不同，部分配置可能不兼容`)
  }

  if (data.exportedAt) {
    const daysAgo = Math.floor((Date.now() - data.exportedAt) / (1000 * 60 * 60 * 24))
    if (daysAgo > 30) {
      warnings.push(`配置数据距今已超过 ${daysAgo} 天，可能已过时`)
    }
  }

  return { valid: true, warnings }
}

async function handleImport() {
  let data: ExportData | null = null

  try {
    data = parseImportContent()
    if (!data) {
      message.warning('请先粘贴配置内容')
      return
    }
  } catch (error) {
    message.error((error as Error).message)
    return
  }

  const validation = validateImportData(data)

  let confirmMessage = '确认要导入配置吗？这将覆盖当前所有设置。'

  if (validation.warnings.length > 0) {
    confirmMessage += '\n\n警告:\n' + validation.warnings.map(w => '• ' + w).join('\n')
  }

  dialog.warning({
    title: '确认导入',
    content: confirmMessage,
    positiveText: '确认导入',
    negativeText: '取消',
    onPositiveClick: async () => {
      if (!data) return

      isImporting.value = true

      try {
        if (data.options) {
          await StorageService.saveOptions(Options.normalize(data.options))
        }

        if (data.ppv && Object.keys(data.ppv).length > 0) {
          await StorageService.savePartialPPV(data.ppv)
        }

        importContent.value = ''
        message.success('配置导入成功，请刷新页面使配置生效')
      } catch (error) {
        console.error('Import error:', error)
        message.error('导入失败: ' + (error as Error).message)
      } finally {
        isImporting.value = false
      }
    },
  })
}

async function handleFileInput(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) return

  try {
    const text = await file.text()
    importContent.value = text
    message.success(`已加载文件: ${file.name}`)
  } catch (error) {
    message.error('读取文件失败: ' + (error as Error).message)
  }

  input.value = ''
}

function triggerFileInput() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.onchange = handleFileInput
  input.click()
}

function clearConfig() {
  dialog.warning({
    title: '确认清除',
    content: '确定要清除所有配置吗？此操作不可恢复。',
    positiveText: '确认清除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await browser.storage.local.clear()
        importContent.value = ''
        message.success('配置已清除，请刷新页面')
      } catch (error) {
        message.error('清除失败: ' + (error as Error).message)
      }
    },
  })
}

function formatDate(timestamp: number): string {
  const date = new Date(timestamp)
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <div class="import-export-wrapper">
    <n-card title="配置导出" size="small" class="card-section">
      <template #header-extra>
        <n-button
          type="primary"
          :loading="isExporting"
          @click="exportConfig"
        >
          <template #icon>
            <n-icon><DownloadOutlined /></n-icon>
          </template>
          导出配置
        </n-button>
      </template>
      <n-alert type="info" :show-icon="false">
        导出所有配置数据，包括收藏的房源、筛选条件、自动刷新设置、地图授权码等。导出的文件可用于备份或在其他设备上导入。
      </n-alert>
      <div class="export-info">
        <div class="info-item">
          <span class="label">导出内容:</span>
          <span class="value">收藏房源、筛选配置、自动刷新设置、小区属性、地图授权</span>
        </div>
        <div class="info-item">
          <span class="label">文件格式:</span>
          <span class="value">JSON</span>
        </div>
      </div>
    </n-card>

    <n-card title="配置导入" size="small" class="card-section">
      <template #header-extra>
        <NSpace>
          <n-button @click="triggerFileInput">
            <template #icon>
              <n-icon><UploadOutlined /></n-icon>
            </template>
            选择文件
          </n-button>
          <n-button
            type="primary"
            :loading="isImporting"
            :disabled="!importContent.trim()"
            @click="handleImport"
          >
            <template #icon>
              <n-icon><SaveOutlined /></n-icon>
            </template>
            导入配置
          </n-button>
        </NSpace>
      </template>
      <n-alert type="warning" :show-icon="false" style="margin-bottom: 16px">
        导入配置将覆盖当前所有设置。建议在导入前先导出当前配置进行备份。
      </n-alert>
      <n-input
        v-model:value="importContent"
        type="textarea"
        placeholder="粘贴配置JSON内容，或点击上方按钮选择文件..."
        :rows="10"
        class="import-textarea"
      />
    </n-card>

    <n-card title="危险操作" size="small" class="card-section danger-section">
      <template #header-extra>
        <n-button type="error" @click="clearConfig">
          <template #icon>
            <n-icon><DeleteOutlined /></n-icon>
          </template>
          清除所有配置
        </n-button>
      </template>
      <n-alert type="error" :show-icon="false">
        此操作将清除所有存储的配置数据，包括收藏、筛选条件、授权码等。此操作不可恢复，请谨慎操作。
      </n-alert>
    </n-card>
  </div>
</template>

<style scoped lang="scss">
.import-export-wrapper {
  max-width: 800px;

  .card-section {
    margin-bottom: 16px;
  }

  .danger-section {
    border: 1px solid #ff4d4f;
  }

  .export-info {
    margin-top: 16px;

    .info-item {
      display: flex;
      padding: 8px 0;
      border-bottom: 1px solid var(--border-color-split, #f0f0f0);

      &:last-child {
        border-bottom: none;
      }

      .label {
        font-weight: 500;
        color: var(--text-color-secondary, #595959);
        width: 100px;
        flex-shrink: 0;
      }

      .value {
        color: var(--text-color-primary, #262626);
        flex: 1;
      }
    }
  }

  .import-textarea {
    font-family: var(--font-family-code, Consolas, monospace);
    font-size: 12px;
  }
}
</style>
