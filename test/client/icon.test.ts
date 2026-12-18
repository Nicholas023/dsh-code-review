// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * icon.test.ts —— 0.3.0 sidebar.panellist 图标组件契约（React 19 服务端渲染）。
 *
 * 侧栏现在自己拥有按钮，只把 { size, active } 交给注册的图标组件；
 * 组件必须直接返回 <svg>（不能再包一层 div），且尺寸为请求的方形边长。
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CodeReviewPanelIcon } from '../../src/client/icon.js'

describe('侧栏图标（DSH 0.3.0）', () => {
  it('直接把 <svg> 作为根节点并按请求的 size 渲染', () => {
    const html = renderToStaticMarkup(createElement(CodeReviewPanelIcon, { size: 18, active: true }))
    expect(html.startsWith('<svg')).toBe(true)
    expect(html).toContain('width="18"')
    expect(html).toContain('height="18"')
    expect(html).toContain('stroke-width="2"')
    expect(html).toContain('aria-hidden="true"')
  })

  it('省略 props 时有默认尺寸与未选中线宽', () => {
    const html = renderToStaticMarkup(createElement(CodeReviewPanelIcon))
    expect(html).toContain('width="16"')
    expect(html).toContain('height="16"')
    expect(html).toContain('stroke-width="1.7"')
  })
})
