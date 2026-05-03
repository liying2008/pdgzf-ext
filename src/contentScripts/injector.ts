import browser from 'webextension-polyfill'
import { enableProjectsListFunctions } from './projects-list-functions-injector'
import { enableHouseDetailFunctions } from './house-detail-functions-injector'
import type { ContentResp } from '~/models/content-message'
import { CMD_GET_PPV, CMD_GET_PROJECT_PROPERTIES, ContentMessage } from '~/models/content-message'
import type { ProjectProperty } from '~/models/project-property'
import type { ProjectPropertyValues } from '~/models/property-value'

const MAX_RETRIES = 3
const RETRY_DELAY = 1000

async function sendMessageWithRetry<T>(
  message: ContentMessage,
  retries = MAX_RETRIES,
): Promise<ContentResp<T>> {
  try {
    const resp = await browser.runtime.sendMessage(message)
    return resp as ContentResp<T>
  } catch (error) {
    if (retries > 0) {
      console.warn(`消息发送失败，${RETRY_DELAY / 1000}秒后重试... 剩余重试次数: ${retries}`)
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY))
      return sendMessageWithRetry<T>(message, retries - 1)
    }
    throw error
  }
}

function showToast(message: string, type: 'success' | 'error' | 'info' = 'info') {
  const toast = document.createElement('div')
  toast.className = `ext-toast ext-toast-${type}`
  toast.textContent = message
  toast.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    z-index: 999999;
    padding: 12px 20px;
    border-radius: 8px;
    font-size: 14px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    animation: slideIn 0.3s ease-out;
  `

  const colors = {
    success: { bg: '#f6ffed', border: '#b7eb8f', text: '#52c41a' },
    error: { bg: '#fff2f0', border: '#ffccc7', text: '#ff4d4f' },
    info: { bg: '#e6f7ff', border: '#91d5ff', text: '#1890ff' },
  }

  const color = colors[type]
  toast.style.backgroundColor = color.bg
  toast.style.border = `1px solid ${color.border}`
  toast.style.color = color.text

  document.body.appendChild(toast)

  setTimeout(() => {
    toast.style.animation = 'slideOut 0.3s ease-in'
    setTimeout(() => {
      toast.remove()
    }, 300)
  }, 3000)
}

function injectStyles() {
  const style = document.createElement('style')
  style.textContent = `
    @keyframes slideIn {
      from {
        transform: translateX(100%);
        opacity: 0;
      }
      to {
        transform: translateX(0);
        opacity: 1;
      }
    }

    @keyframes slideOut {
      from {
        transform: translateX(0);
        opacity: 1;
      }
      to {
        transform: translateX(100%);
        opacity: 0;
      }
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }

    .ext-loading-indicator {
      display: inline-block;
      width: 12px;
      height: 12px;
      border: 2px solid #1890ff;
      border-top-color: transparent;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin-right: 8px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .ext-editable-field {
      cursor: pointer;
      transition: all 0.2s ease;
    }

    .ext-editable-field:hover {
      background-color: #e6f7ff;
      border-radius: 4px;
      padding: 2px 4px;
    }

    .ext-favorite-btn {
      cursor: pointer;
      transition: all 0.2s ease;
    }

    .ext-favorite-btn:hover {
      transform: scale(1.1);
    }

    .ext-favorite-btn.active {
      color: #ff4d4f;
    }
  `
  document.head.appendChild(style)
}

export async function inject() {
  try {
    console.log('[pdgzf-ext] 开始注入扩展功能...')
    injectStyles()

    const propsResp = await sendMessageWithRetry<ProjectProperty[]>(
      new ContentMessage(CMD_GET_PROJECT_PROPERTIES),
    )

    if (propsResp.status !== 'ok') {
      console.error('[pdgzf-ext] 获取项目属性失败:', propsResp.message)
      return
    }

    const projectProperties = propsResp.data || []
    console.log('[pdgzf-ext] 项目属性:', projectProperties)

    const ppvResp = await sendMessageWithRetry<ProjectPropertyValues>(
      new ContentMessage(CMD_GET_PPV),
    )

    if (ppvResp.status !== 'ok') {
      console.error('[pdgzf-ext] 获取项目属性值失败:', ppvResp.message)
    }

    const ppv = ppvResp.data || {}
    console.log('[pdgzf-ext] 项目属性值:', ppv)

    enableProjectsListFunctions(projectProperties, ppv)
    enableHouseDetailFunctions(projectProperties, ppv)

    console.log('[pdgzf-ext] 扩展功能注入完成')
  } catch (error) {
    console.error('[pdgzf-ext] 注入过程中发生错误:', error)
  }
}

export { showToast }

