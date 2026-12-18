// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * tool-args.ts —— 三个工具入口的运行时入参校验（DSH 0.3.0 契约）。
 *
 * 背景：插件以 raw ToolDefinition 注册工具（parameters 是发给模型的 JSON Schema），
 * 不依赖宿主的 @deepseek-ai/dsh-tools 包。DSH 0.3.0 只会对经 defineTool() 创建的定义
 * 自动做入参校验；raw 定义在进入 execute() 前不会被校验。因此这里按 parameters 声明的
 * 类型/枚举做最后一道入口校验，拒绝的调用不得写任务卡、配置或凭据缓存。
 *
 * 只校验本插件自己声明的字段；未知字段沿用 JSON Schema 的开放对象语义（忽略）。
 * 返回结构化结果而不是抛异常，便于工具输出合法的 { ok: false, text } 规范值。
 */

import type { ReviewArgs } from './submit.js'

/** 一次入参校验的结果。 */
export type ToolArgsResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string }

/** 配置工具的结构化入参。 */
export interface SetConfigArgs {
  readonly patch: Record<string, unknown>
}

/** 状态工具的结构化入参。 */
export interface StatusArgs {
  readonly task_id?: string
  readonly cancel?: boolean
}

const REVIEW_MODES = ['uncommitted', 'branch', 'commit', 'scan'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(error: string): { readonly ok: false; readonly error: string } {
  return { ok: false, error }
}

/** 把任意输入渲染成安全的错误预览；BigInt/循环引用等非 JSON 值也不能让校验器抛异常。 */
function preview(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (typeof value === 'bigint') return value.toString() + 'n'
  if (typeof value === 'symbol' || typeof value === 'function') return String(value)
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    // 正常 DSH host/PTC 路径在调用 execute 之前已快照并拒绝非 JSON 输入；这里只是防御直接调用。
    return value !== null && typeof value === 'object' ? (Array.isArray(value) ? '[array]' : '[object]') : String(value)
  }
}

/** 字段存在且不是 undefined 时校验为字符串（显式 null/数字等一律拒绝）。 */
function optionalString(args: Record<string, unknown>, key: string): string | null {
  const value = args[key]
  if (value === undefined) return null
  if (typeof value !== 'string') return key + ' 必须是字符串，收到 ' + preview(value)
  return null
}

/** 字段存在且不是 undefined 时校验为字符串数组，逐项检查元素类型。 */
function optionalStringArray(args: Record<string, unknown>, key: string): string | null {
  const value = args[key]
  if (value === undefined) return null
  if (!Array.isArray(value)) return key + ' 必须是字符串数组，收到 ' + preview(value)
  for (let i = 0; i < value.length; i++) {
    if (typeof value[i] !== 'string') return key + '[' + String(i) + '] 必须是字符串，收到 ' + preview(value[i])
  }
  return null
}

/** 校验 code_review 的入参；合法时原样返回（后续仍由 submitReview 做语义/互斥校验）。 */
export function validateReviewToolArgs(input: unknown): ToolArgsResult<ReviewArgs> {
  if (!isRecord(input)) return invalid('参数必须是 JSON 对象')
  for (const key of ['repo_path', 'mode', 'base_ref', 'head_ref', 'commit', 'focus']) {
    const error = optionalString(input, key)
    if (error !== null) return invalid(error)
  }
  for (const key of ['exclude_paths', 'pending_paths']) {
    const error = optionalStringArray(input, key)
    if (error !== null) return invalid(error)
  }
  const mode = input.mode
  if (mode !== undefined && !(REVIEW_MODES as readonly unknown[]).includes(mode)) {
    return invalid('mode 必须是 ' + REVIEW_MODES.join(' / ') + ' 之一，收到 ' + preview(mode))
  }
  return { ok: true, value: input as ReviewArgs }
}

/** 校验 code_review_set_config 的入参：根对象与 patch 都必须是普通对象。 */
export function validateSetConfigToolArgs(input: unknown): ToolArgsResult<SetConfigArgs> {
  if (!isRecord(input)) return invalid('参数必须是 JSON 对象')
  if (!isRecord(input.patch)) {
    return invalid('patch 必须是对象（扁平键值对，如 { "review.model": "deepseek-flash" }）')
  }
  return { ok: true, value: { patch: input.patch } }
}

/** 校验 code_review_status 的入参：task_id 为字符串、cancel 为布尔值。 */
export function validateStatusToolArgs(input: unknown): ToolArgsResult<StatusArgs> {
  if (!isRecord(input)) return invalid('参数必须是 JSON 对象')
  let error = optionalString(input, 'task_id')
  if (error !== null) return invalid(error)
  if (input.cancel !== undefined && typeof input.cancel !== 'boolean') {
    error = 'cancel 必须是布尔值，收到 ' + preview(input.cancel)
    return invalid(error)
  }
  // 只带已校验的字段，避免把未知字段传给状态/取消逻辑。
  return {
    ok: true,
    value: {
      ...(typeof input.task_id === 'string' ? { task_id: input.task_id } : {}),
      ...(typeof input.cancel === 'boolean' ? { cancel: input.cancel } : {}),
    },
  }
}
