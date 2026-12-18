// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * icon.tsx —— 左侧栏入口图标（DSH 0.3.0 的 sidebar.panellist 注册的是图标组件）。
 *
 * 侧栏自己拥有按钮与可见文字（从注册项的 label 解析），只把请求的边长与
 * 选中态交给这个组件。必须直接返回 <svg>：外面再包一层会破坏行内图标的基线。
 * 颜色继承按钮的 currentColor，选中态只略微加粗，不私自定义主题色。
 */

/** 侧栏图标组件接收的 owner props（与 @deepseek-ai/dsh-client-ui-sidebar 对齐）。 */
export interface CodeReviewPanelIconProps {
  readonly size?: number
  readonly active?: boolean
}

/** 代码审查的侧栏图标：一对代码尖括号夹住斜杠，无外部图标依赖。 */
export function CodeReviewPanelIcon({ size = 16, active = false }: CodeReviewPanelIconProps) {
  const px = Number.isFinite(size) && size > 0 ? size : 16
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8.5 7.5 4 12l4.5 4.5" />
      <path d="M15.5 7.5 20 12l-4.5 4.5" />
      <path d="m13.7 5.5-3.4 13" />
    </svg>
  )
}
