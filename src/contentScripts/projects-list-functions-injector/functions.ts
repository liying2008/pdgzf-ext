import { KEY_PPV, KEY_PROJECT_PROPERTIES } from '../common'
import type { ContentResp } from '~/models/content-message'
import { CMD_SET_PPV, ContentMessage } from '~/models/content-message'
import type { ProjectProperty } from '~/models/project-property'
import type { ProjectPropertyValues } from '~/models/property-value'

const MAX_RETRIES = 3
const RETRY_DELAY = 500

function showToast(message: string, type: 'success' | 'error' | 'info' = 'info') {
  const existingToast = document.querySelector('.ext-inject-toast')
  if (existingToast) {
    existingToast.remove()
  }

  const toast = document.createElement('div')
  toast.className = `ext-inject-toast ext-inject-toast-${type}`

  const colors = {
    success: { bg: '#f6ffed', border: '#b7eb8f', text: '#52c41a', icon: '✓' },
    error: { bg: '#fff2f0', border: '#ffccc7', text: '#ff4d4f', icon: '✕' },
    info: { bg: '#e6f7ff', border: '#91d5ff', text: '#1890ff', icon: 'ℹ' },
  }

  const color = colors[type]

  toast.innerHTML = `
    <span class="ext-toast-icon">${color.icon}</span>
    <span class="ext-toast-message">${message}</span>
  `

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
    display: flex;
    align-items: center;
    gap: 8px;
    background-color: ${color.bg};
    border: 1px solid ${color.border};
    color: ${color.text};
    animation: slideIn 0.3s ease-out;
  `

  const style = document.createElement('style')
  style.textContent = `
    @keyframes slideIn {
      from { transform: translateX(100%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
      from { transform: translateX(0); opacity: 1; }
      to { transform: translateX(100%); opacity: 0; }
    }
    .ext-toast-icon {
      font-weight: bold;
      font-size: 16px;
    }
    .ext-toast-message {
      line-height: 1.5;
    }
  `
  document.head.appendChild(style)
  document.body.appendChild(toast)

  setTimeout(() => {
    toast.style.animation = 'slideOut 0.3s ease-in'
    setTimeout(() => {
      toast.remove()
    }, 300)
  }, 3000)
}

function createEditModal(
  project: string,
  pp: ProjectProperty,
  oldValue: string,
  onSave: (newValue: string) => Promise<boolean>,
) {
  const existingModal = document.querySelector('.ext-edit-modal-overlay')
  if (existingModal) {
    existingModal.remove()
  }

  const overlay = document.createElement('div')
  overlay.className = 'ext-edit-modal-overlay'
  overlay.innerHTML = `
    <div class="ext-edit-modal">
      <div class="ext-edit-modal-header">
        <h3>编辑 ${pp.name}</h3>
        <button class="ext-modal-close-btn">&times;</button>
      </div>
      <div class="ext-edit-modal-body">
        <p class="ext-property-desc">${pp.desc || '小区: ' + project}</p>
        <textarea
          class="ext-edit-input"
          placeholder="请输入${pp.name}..."
          rows="3"
        >${oldValue || ''}</textarea>
      </div>
      <div class="ext-edit-modal-footer">
        <button class="ext-btn ext-btn-secondary">取消</button>
        <button class="ext-btn ext-btn-primary">保存</button>
      </div>
    </div>
  `

  const style = document.createElement('style')
  style.textContent = `
    .ext-edit-modal-overlay {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 999998;
      animation: fadeIn 0.2s ease-out;
    }
    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    .ext-edit-modal {
      background: white;
      border-radius: 8px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
      width: 400px;
      max-width: 90vw;
      animation: modalSlideIn 0.3s ease-out;
    }
    @keyframes modalSlideIn {
      from { transform: translateY(-20px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }
    .ext-edit-modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px 20px;
      border-bottom: 1px solid #f0f0f0;
    }
    .ext-edit-modal-header h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: #333;
    }
    .ext-modal-close-btn {
      background: none;
      border: none;
      font-size: 24px;
      cursor: pointer;
      color: #999;
      padding: 0;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
      transition: all 0.2s;
    }
    .ext-modal-close-btn:hover {
      background: #f5f5f5;
      color: #333;
    }
    .ext-edit-modal-body {
      padding: 20px;
    }
    .ext-property-desc {
      margin: 0 0 12px 0;
      font-size: 13px;
      color: #666;
    }
    .ext-edit-input {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid #d9d9d9;
      border-radius: 6px;
      font-size: 14px;
      font-family: inherit;
      resize: vertical;
      transition: border-color 0.2s, box-shadow 0.2s;
      box-sizing: border-box;
    }
    .ext-edit-input:focus {
      outline: none;
      border-color: #1890ff;
      box-shadow: 0 0 0 2px rgba(24, 144, 255, 0.2);
    }
    .ext-edit-input::placeholder {
      color: #999;
    }
    .ext-edit-modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 12px;
      padding: 12px 20px;
      border-top: 1px solid #f0f0f0;
    }
    .ext-btn {
      padding: 8px 20px;
      border-radius: 6px;
      font-size: 14px;
      cursor: pointer;
      transition: all 0.2s;
      border: 1px solid transparent;
    }
    .ext-btn-secondary {
      background: #fff;
      border-color: #d9d9d9;
      color: #666;
    }
    .ext-btn-secondary:hover {
      border-color: #1890ff;
      color: #1890ff;
    }
    .ext-btn-primary {
      background: #1890ff;
      border-color: #1890ff;
      color: white;
    }
    .ext-btn-primary:hover {
      background: #40a9ff;
      border-color: #40a9ff;
    }
    .ext-btn-primary:disabled {
      background: #d9d9d9;
      border-color: #d9d9d9;
      cursor: not-allowed;
    }
    .ext-btn-loading {
      position: relative;
      pointer-events: none;
    }
    .ext-btn-loading::after {
      content: '';
      position: absolute;
      right: 8px;
      top: 50%;
      transform: translateY(-50%);
      width: 14px;
      height: 14px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      border-top-color: white;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to { transform: translateY(-50%) rotate(360deg); }
    }
  `
  document.head.appendChild(style)

  const closeModal = () => {
    overlay.style.animation = 'fadeIn 0.2s ease-out reverse'
    setTimeout(() => {
      overlay.remove()
      style.remove()
    }, 200)
  }

  const input = overlay.querySelector('.ext-edit-input') as HTMLTextAreaElement
  const saveBtn = overlay.querySelector('.ext-btn-primary') as HTMLButtonElement
  const cancelBtn = overlay.querySelector('.ext-btn-secondary') as HTMLButtonElement
  const closeBtn = overlay.querySelector('.ext-modal-close-btn') as HTMLButtonElement

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeModal()
    }
  })

  cancelBtn.addEventListener('click', closeModal)
  closeBtn.addEventListener('click', closeModal)

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      saveBtn.click()
    }
    if (e.key === 'Escape') {
      closeModal()
    }
  })

  saveBtn.addEventListener('click', async () => {
    const newValue = input.value.trim()
    saveBtn.disabled = true
    saveBtn.classList.add('ext-btn-loading')
    saveBtn.textContent = '保存中'

    try {
      const success = await onSave(newValue)
      if (success) {
        showToast('保存成功', 'success')
        closeModal()
      } else {
        showToast('保存失败，请重试', 'error')
      }
    } catch (error) {
      showToast('保存失败: ' + (error as Error).message, 'error')
    } finally {
      saveBtn.disabled = false
      saveBtn.classList.remove('ext-btn-loading')
      saveBtn.textContent = '保存'
    }
  })

  document.body.appendChild(overlay)
  input.focus()
}

export function enable(projectProperties: ProjectProperty[], ppv: ProjectPropertyValues) {
  const listElem = isProjectsListPage()
  if (!listElem) {
    console.log('[pdgzf-ext] 不是小区列表页面，跳过注入')
    return
  }
  console.log('[pdgzf-ext] 检测到小区列表页面，开始注入功能')

  injectCustomStyles()
  injectCss()

  sessionStorage.setItem(KEY_PROJECT_PROPERTIES, JSON.stringify(projectProperties))
  sessionStorage.setItem(KEY_PPV, JSON.stringify(ppv))

  renderPPV(listElem)

  setupMutationObserver(listElem)
}

function setupMutationObserver(listElem: Element) {
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
        console.log('[pdgzf-ext] 检测到列表变化，重新渲染PPV')
        renderPPV(listElem)
        break
      }
    }
  })

  observer.observe(listElem, {
    childList: true,
    subtree: true,
  })
}

function injectCustomStyles() {
  const existingStyle = document.getElementById('pdgzf-ext-custom-styles')
  if (existingStyle) {
    return
  }

  const style = document.createElement('style')
  style.id = 'pdgzf-ext-custom-styles'
  style.textContent = `
    .extra-p-w .extra-no-value {
      font-size: 12px;
      font-style: italic;
      color: #ff8484;
    }
    .extra-p-w .extra-value {
      color: #2bc2d4;
      font-weight: 500;
    }
    .extra-p-w .extra-edit-btn {
      padding: 0;
      margin-left: 10px;
      cursor: pointer;
      transition: opacity 0.2s;
    }
    .extra-p-w .extra-edit-btn:hover {
      opacity: 0.7;
    }
    .extra-p-w .extra-edit-btn span {
      color: inherit;
      font-size: 12px;
    }
    .extra-ppv-wrapper {
      margin-top: 8px;
      padding: 8px 12px;
      background: #fafafa;
      border-radius: 6px;
      border: 1px solid #f0f0f0;
    }
    .extra-p-w {
      margin: 4px 0;
      font-size: 13px;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
    }
    .extra-p-w .bold {
      font-weight: 500;
      color: #666;
      min-width: 60px;
    }
  `
  document.head.appendChild(style)
}

function isProjectsListPage() {
  const selector = 'div.village-house-wrap ul.village-house-lists'
  const element = document.querySelector(selector)
  return element
}

function injectCss() {
  const headElem = document.querySelector('head')
  const styleCssUrl = browser.runtime.getURL('css/style.css')
  const existLink = headElem?.querySelector(`link[href="${styleCssUrl}"]`)
  if (!existLink) {
    headElem?.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${styleCssUrl}">`)
  }
}

function renderPPV(listElem: Element) {
  const projectProperties = JSON.parse(sessionStorage.getItem(KEY_PROJECT_PROPERTIES) || '[]')
  const ppv = JSON.parse(sessionStorage.getItem(KEY_PPV) || '{}')

  let retryCount = 0
  const maxRetries = 30

  const tryRender = () => {
    const lis = listElem.querySelectorAll('li')
    if (lis.length > 0) {
      lis.forEach((elem) => {
        const infoBlock = elem.querySelector('div.marL30')
        if (!infoBlock) return

        const title = infoBlock.querySelector('h4')?.textContent || ''
        const projectName = title.split('/')[0]

        const oldWrapper = infoBlock.querySelector('div.extra-ppv-wrapper')
        const ppvWrapper = wrapPPVElems(
          generatePPVElems(projectName, projectProperties, ppv),
          oldWrapper,
        )

        if (!oldWrapper) {
          infoBlock.appendChild(ppvWrapper)
        }
      })
    } else if (retryCount < maxRetries) {
      retryCount++
      setTimeout(tryRender, 300)
    } else {
      console.warn('[pdgzf-ext] 未能找到列表项，跳过PPV渲染')
    }
  }

  tryRender()
}

function wrapPPVElems(ppvElems: Node[], wrapper: Element | null) {
  if (wrapper) {
    wrapper.innerHTML = ''
  } else {
    wrapper = document.createElement('div')
    wrapper.className = 'extra-ppv-wrapper'
  }

  wrapper.append(...ppvElems)
  wrapper.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
  })
  return wrapper
}

function generatePPVElems(project: string, projectProperties: ProjectProperty[], ppv: ProjectPropertyValues) {
  const elems: Node[] = []
  const len = projectProperties.length

  for (let i = 0; i < len; i++) {
    const pp = projectProperties[i]

    const nameElem = document.createElement('span')
    nameElem.classList.add('bold')
    nameElem.title = pp.desc
    nameElem.textContent = `${pp.name}：`

    const valueElem = document.createElement('span')
    const value = getValue(project, pp.id, ppv)
    setValue(valueElem, value)

    const buttonElem = document.createElement('button')
    buttonElem.classList.add('el-button', 'el-button--text', 'extra-edit-btn')
    buttonElem.innerHTML = '<span>📝 编辑</span>'
    buttonElem.addEventListener('click', (e: MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      editPPV(project, pp, value)
    })

    const pElem = document.createElement('p')
    pElem.classList.add('c-6', 'marT10', 'extra-p-w')
    pElem.append(nameElem, valueElem, buttonElem)

    elems.push(pElem)
  }

  return elems
}

function setValue(valueElem: HTMLElement, value?: string) {
  valueElem.classList.remove('extra-no-value', 'extra-value')
  if (value === undefined || value === '') {
    valueElem.classList.add('extra-no-value')
    valueElem.textContent = '未设置'
  } else {
    valueElem.classList.add('extra-value')
    valueElem.textContent = value
  }
}

function getValue(project: string, property: string, ppv: ProjectPropertyValues) {
  if (project in ppv && property in ppv[project]) {
    return ppv[project][property]
  } else {
    return undefined
  }
}

async function editPPV(project: string, pp: ProjectProperty, oldValue?: string) {
  createEditModal(project, pp, oldValue || '', async (newValue: string) => {
    const newPPV = {
      [project]: {
        [pp.id]: newValue,
      },
    }

    let lastError: Error | null = null

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        const resp: ContentResp<ProjectPropertyValues> = await browser.runtime.sendMessage(
          new ContentMessage(CMD_SET_PPV, newPPV),
        )

        if (resp.status === 'ok') {
          const updatedPPV = resp.data || {}
          sessionStorage.setItem(KEY_PPV, JSON.stringify(updatedPPV))

          const listElem = isProjectsListPage()
          if (listElem) {
            renderPPV(listElem)
          }

          return true
        } else {
          throw new Error(resp.message || '保存失败')
        }
      } catch (error) {
        lastError = error as Error
        console.warn(`[pdgzf-ext] 保存尝试 ${attempt + 1} 失败:`, error)

        if (attempt < MAX_RETRIES - 1) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY * (attempt + 1)))
        }
      }
    }

    throw lastError || new Error('保存失败')
  })
}
