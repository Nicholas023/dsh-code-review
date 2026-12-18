#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * client-bundle-smoke.mjs —— 对已构建的 dist/client/index.js 做 DSH 0.3.0 客户端契约冒烟。
 *
 * 旧版脚本检查的是 0.1.x 的 client.js / configForms / plugins.item；0.2.0 已重写为
 * 经典脚本 + __ModuleLoader__.load，0.3.0 又迁到 React 19 与新的 sidebar 图标契约。
 * 现在只验证真实产物：
 *  1. 注册形状 { id, factory }（0.3.0 的 meta/chunk/deps/provides 都可选，本插件无 CSS 资源可省 meta）；
 *  2. bare require 仅来自宿主共享模块表（react、react/jsx-runtime 等基线）；
 *  3. 三个真实 slot：sidebar.panellist、main、plugins.row.config（含 key 规则）；
 *  4. 用当前安装的 React 19 + react-dom/server 实际渲染图标、主面板、设置 summary/page。
 *
 * 运行：npm run build && npm run smoke:client（或直接纳入 npm run verify）。
 */

import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const BUNDLE = join(ROOT, 'dist', 'client', 'index.js')
const MODULE_ID = 'dsh-code-review'
const SLOTS = {
  sidebar: { name: 'sidebar.panellist', id: 'dsh-code-review', order: 60, label: '代码审查' },
  main: { name: 'main', key: 'dsh-code-review' },
  config: { name: 'plugins.row.config', key: 'dsh-code-review#dsh-code-review' },
}
/** 0.3.0 浏览器共享模块表的基线；出现其它 bare specifier 说明产物带了未声明外部依赖。 */
const SHARED_MODULES = new Set(['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'])

function fail(message) {
  console.error('❌ 客户端 bundle 冒烟失败：' + message)
  process.exit(1)
}
function check(condition, message) {
  if (!condition) fail(message)
}

if (!existsSync(BUNDLE)) fail('缺少 ' + BUNDLE + '；先运行 npm run build')
const source = readFileSync(BUNDLE, 'utf8')
check(!/^\s*(import|export)\s/m.test(source), '产物必须是经典脚本，不能出现顶层 import/export')

// ── 1. 模块加载器：0.3.0 __ModuleLoader__.load({ id, factory }) ──
let registered = null
const sandbox = {
  window: { __ModuleLoader__: { load(entry) { check(registered === null, '一次求值只能注册一个客户端模块'); registered = entry } } },
  console: { info: () => {}, warn: () => {}, error: (...args) => console.error(...args) },
}
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: BUNDLE })
check(registered !== null, '产物没有调用 window.__ModuleLoader__.load')
check(registered.id === MODULE_ID, '模块 id 应为 ' + MODULE_ID + '，实际为 ' + registered.id)
check(typeof registered.factory === 'function', '注册对象必须带 factory 函数')
check(registered.meta === undefined && registered.chunk === undefined, '本插件没有 CSS/拆包，不应凭空声明 meta/chunk')

// ── 2. factory(require)：只允许宿主共享模块，拿真实 React 19 ──
const baseRequire = createRequire(import.meta.url)
const requested = []
const loaded = registered.factory((id) => {
  requested.push(id)
  if (!SHARED_MODULES.has(id)) throw new Error('产物 require 了共享表之外的模块：' + id)
  return baseRequire(id)
})
const react = baseRequire('react')
check(String(react.version).startsWith('19.'), '需要 React 19 运行时，当前为 ' + react.version)
check(typeof loaded.apply === 'function', '客户端导出缺少 apply')
check(Array.isArray(loaded.inject) && loaded.inject.join(',') === 'slots', '客户端 inject 应为 [slots]')
check(loaded.name === 'dsh-code-review-client', '客户端 name 不匹配')
check([...new Set(requested)].every(id => id === 'react' || id === 'react/jsx-runtime'), '本次产物仅应依赖 react 与 react/jsx-runtime，实际请求：' + [...new Set(requested)].join(', '))

// ── 3. slots 注册：模拟 0.3.0 renderer 的「声明后挂载」行为 ──
const registrations = []
const ctx = {
  slots: {
    inject(name, mount) {
      check(typeof mount === 'function', 'slots.inject 缺少挂载函数')
      const dispose = mount()
      return () => { if (typeof dispose === 'function') dispose() }
    },
    register(options, component) {
      check(typeof component === 'function', 'slot 注册的组件应为函数')
      registrations.push({ options, component })
      return () => {}
    },
  },
}
const dispose = loaded.apply(ctx)
const find = (name) => registrations.find(r => r.options.name === name)
const sidebar = find(SLOTS.sidebar.name)
const main = find(SLOTS.main.name)
const config = find(SLOTS.config.name)
for (const [label, reg] of Object.entries({ sidebar, main, config })) check(reg !== undefined, '没有注册 ' + label + ' slot')
check(registrations.length === 3, '应只注册三个 slot，实际 ' + registrations.length)
check(sidebar.options.id === SLOTS.sidebar.id && sidebar.options.order === SLOTS.sidebar.order && sidebar.options.label === SLOTS.sidebar.label, 'sidebar.panellist 的 id/order/label 不符合预期')
check(main.options.key === SLOTS.main.key, 'main 的 key 必须等于侧栏 id')
check(config.options.key === SLOTS.config.key, 'plugins.row.config 的 key 必须是 <包名>#<行 id>')

// ── 4. 真实 React 19 SSR：三个组件 + 两个配置视图 ──
const { createElement } = react
const { renderToStaticMarkup } = baseRequire('react-dom/server')
const render = (component, props = {}) => renderToStaticMarkup(createElement(component, props))

const iconHtml = render(sidebar.component, { size: 18, active: true })
check(iconHtml.startsWith('<svg') && iconHtml.includes('width="18"') && iconHtml.includes('height="18"'), 'sidebar.panellist 图标应直接返回 <svg> 并遵循 { size, active }')
const panelHtml = render(main.component)
check(panelHtml.includes('代码审查'), 'main 面板未渲染出「代码审查」标题')

const form = {
  state: {
    status: 'ready',
    value: { review: { endpoint: 'https://api.example', model: 'deepseek-flash' } },
    base: {},
    user: {},
    revision: 3,
    writable: true,
  },
  mutate: async () => true,
}
const summaryHtml = render(config.component, { view: 'summary' })
check(summaryHtml.includes('代码审查配置'), 'summary 视图没有返回静态摘要')
check(!summaryHtml.includes('未配置端点'), 'summary 视图不应在无 form 时误报「未配置端点」（0.3.0 摘要不传 form）')
const persistedSummary = render(config.component, { view: 'summary', form })
check(persistedSummary === summaryHtml && !persistedSummary.includes('https://api.example'), 'summary 不应读取配置快照')
const pageHtml = render(config.component, { view: 'page', form })
// SSR 不执行 useEffect，草稿值在客户端挂载后灌入；这里验证 ready 分支渲染出真实控件与保存按钮。
check(pageHtml.includes('模型端点') && pageHtml.includes('模型标识') && pageHtml.includes('凭据引用') && pageHtml.includes('保存'), 'page 视图未渲染表单控件/保存按钮')
check(pageHtml.includes('保存'), 'page 视图缺少保存按钮')
const missingFormHtml = render(config.component, { view: 'page' })
check(missingFormHtml.includes('配置不可用'), 'page 缺少 form 时应明确提示配置不可用')

check(typeof dispose === 'function', 'apply 应返回卸载函数')
dispose()

console.log('✓ 客户端模块：__ModuleLoader__.load({ id: "dsh-code-review", factory })（无必需 meta）')
console.log('✓ 共享依赖：' + [...new Set(requested)].join(', '))
console.log('✓ 三个 slot：' + registrations.map(r => r.options.name + ':' + (r.options.key ?? r.options.id)).join(' / '))
console.log('✓ React ' + react.version + '：图标 SVG、主面板、配置 summary/page 渲染通过')
console.log('客户端 bundle 冒烟通过')
