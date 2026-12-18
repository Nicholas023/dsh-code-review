// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * settings-view.test.ts —— plugins.row.config 在 DSH 0.3.0 的两个视图契约。
 *
 * 重点回归：0.3.0 渲染 view='summary' 时不传 form；旧实现从 form.state.value 读端点，
 * 在真实宿主里必然显示「未配置端点」。summary 必须是静态摘要，page 才消费 form。
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CodeReviewSettings } from '../../src/client/page.js'
import type { ConfigPageForm, ConfigFormSnapshot, PluginConfigViewProps } from '../../src/client/types.js'

const readySnapshot: ConfigFormSnapshot = {
  status: 'ready',
  value: {
    review: {
      endpoint: 'https://api.example',
      model: 'deepseek-flash',
      credentialRef: 'CODE_REVIEW_API_KEY',
    },
  },
  base: {},
  user: {},
  revision: 3,
  writable: true,
}

function readyForm(): ConfigPageForm {
  return { state: readySnapshot, mutate: async () => true }
}

function render(props: PluginConfigViewProps): string {
  return renderToStaticMarkup(createElement(CodeReviewSettings, props))
}

describe('设置面板视图（DSH 0.3.0 plugins.row.config）', () => {
  it('summary 不依赖 form：真实宿主的 { view: summary } 也显示静态摘要，而不是「未配置端点」', () => {
    const html = render({ view: 'summary' })
    expect(html).toContain('代码审查配置')
    expect(html).not.toContain('未配置端点')
    expect(html).not.toContain('review.endpoint')
  })

  it('summary 忽略可能残留的 form，不从配置快照读取端点或模型', () => {
    const withoutForm = render({ view: 'summary' })
    const withForm = render({ view: 'summary', form: readyForm() })
    expect(withForm).toBe(withoutForm)
    expect(withForm).not.toContain('https://api.example')
    expect(withForm).not.toContain('deepseek-flash')
  })

  it('page 在 ready 状态渲染可编辑表单控件与保存按钮', () => {
    // 草稿值由 useEffect 在客户端挂载后从快照灌入；SSR 只验证依赖 form/status 的分支与控制项。
    const html = render({ view: 'page', form: readyForm() })
    expect(html).toContain('模型端点')
    expect(html).toContain('模型标识')
    expect(html).toContain('凭据引用')
    expect(html).toContain('保存')
    expect(html).not.toContain('配置不可用')
    expect(html).not.toContain('正在读取配置')
  })

  it('page 缺少 form 时如实提示不可用，不把表单渲染成空值', () => {
    const html = render({ view: 'page' })
    expect(html).toContain('配置不可用')
    expect(html).not.toContain('模型端点')
  })

  it('page 在 unavailable / loading 状态分别给出独立文案', () => {
    const unavailable: ConfigFormSnapshot = { ...readySnapshot, status: 'unavailable', value: undefined }
    const loading: ConfigFormSnapshot = { ...readySnapshot, status: 'loading', value: undefined, revision: undefined }
    expect(render({ view: 'page', form: { state: unavailable, mutate: async () => false } })).toContain('设置命名空间不存在')
    expect(render({ view: 'page', form: { state: loading, mutate: async () => false } })).toContain('正在读取配置')
  })
})
