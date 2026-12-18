// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * tool-args.test.ts —— raw ToolDefinition 的入口校验（对应 DSH 0.3.0 的 parameters 声明）。
 *
 * 0.3.0 只对 defineTool() 定义自动校验；raw 定义必须自行拒绝错型/非法枚举。
 * 这里直接测纯校验器，覆盖对象根、可选字符串、字符串数组逐项类型、枚举与未知字段语义。
 */

import { describe, expect, it } from 'vitest'
import { validateReviewToolArgs, validateSetConfigToolArgs, validateStatusToolArgs } from '../../src/plugin/tool-args.js'

describe('code_review 入参校验', () => {
  it('接受声明的合法字段组合与未知扩展字段', () => {
    const args = {
      repo_path: 'D:/repo',
      mode: 'commit',
      commit: 'abc123',
      focus: '并发',
      exclude_paths: ['dist', 'node_modules'],
      pending_paths: [],
      extra_from_a_newer_host: true,
    }
    const checked = validateReviewToolArgs(args)
    expect(checked.ok).toBe(true)
    if (checked.ok) expect(checked.value).toEqual(args)
  })

  it('四种声明 mode 都接受，省略 mode 也合法（由 submitReview 默认 uncommitted）', () => {
    for (const mode of ['uncommitted', 'branch', 'commit', 'scan']) {
      const checked = validateReviewToolArgs({ repo_path: 'D:/repo', mode })
      expect(checked.ok, mode).toBe(true)
    }
    expect(validateReviewToolArgs({ repo_path: 'D:/repo' }).ok).toBe(true)
  })

  it.each([null, undefined, [], 'text', 42])('根参数不是普通对象时拒绝：%j', (input) => {
    const checked = validateReviewToolArgs(input)
    expect(checked.ok).toBe(false)
    if (!checked.ok) expect(checked.error).toContain('JSON 对象')
  })

  it.each([
    ['repo_path', 123, 'repo_path'],
    ['mode', 'invalid', 'mode'],
    ['mode', '', 'mode'],
    ['mode', null, 'mode'],
    ['base_ref', false, 'base_ref'],
    ['head_ref', ['main'], 'head_ref'],
    ['commit', 42, 'commit'],
    ['focus', null, 'focus'],
  ])('字段 %s 为错型或非法枚举时拒绝（收到 %j）', (key, value, field) => {
    const checked = validateReviewToolArgs({ repo_path: 'D:/repo', [key]: value })
    expect(checked.ok).toBe(false)
    if (!checked.ok) expect(checked.error).toContain(field)
  })

  it.each([
    ['exclude_paths', 'src/a.ts', 'exclude_paths'],
    ['pending_paths', { 0: 'src/a.ts' }, 'pending_paths'],
    ['exclude_paths', ['ok', 42], 'exclude_paths[1]'],
    ['pending_paths', [null], 'pending_paths[0]'],
  ])('字段 %s 必须是逐项为字符串的数组', (key, value, expected) => {
    const checked = validateReviewToolArgs({ repo_path: 'D:/repo', [key]: value })
    expect(checked.ok).toBe(false)
    if (!checked.ok) expect(checked.error).toContain(expected)
  })
})

describe('code_review_set_config 入参校验', () => {
  it('仅接受带普通对象 patch 的根对象', () => {
    const patch = { 'review.model': 'deepseek-flash' }
    const checked = validateSetConfigToolArgs({ patch, extra: 'ignored' })
    expect(checked.ok).toBe(true)
    if (checked.ok) expect(checked.value).toEqual({ patch })
  })

  it.each([null, 'x', [], {}, { patch: null }, { patch: [] }, { patch: 'text' }, { patch: 1 }])('拒绝 %j', (input) => {
    const checked = validateSetConfigToolArgs(input)
    expect(checked.ok).toBe(false)
    // 非对象根报「参数必须是 JSON 对象」；对象根缺/错 patch 才点名 patch。
    if (!checked.ok) expect(checked.error).toMatch(/JSON 对象|patch/)
  })
})

describe('code_review_status 入参校验', () => {
  it('仅保留已校验的 task_id / cancel，未知字段不传给业务逻辑', () => {
    expect(validateStatusToolArgs({})).toEqual({ ok: true, value: {} })
    expect(validateStatusToolArgs({ task_id: 'task-1', cancel: true, unknown: 'x' })).toEqual({ ok: true, value: { task_id: 'task-1', cancel: true } })
    expect(validateStatusToolArgs({ task_id: 'task-2' })).toEqual({ ok: true, value: { task_id: 'task-2' } })
    expect(validateStatusToolArgs({ cancel: false })).toEqual({ ok: true, value: { cancel: false } })
  })

  it.each([null, [], 'x', { task_id: 42 }, { task_id: null }, { cancel: 'yes' }, { cancel: 1 }])('拒绝 %j', (input) => {
    const checked = validateStatusToolArgs(input)
    expect(checked.ok).toBe(false)
  })

  it('直接传入 BigInt 或循环引用时返回结构化失败，错误格式化不抛异常', () => {
    const cyclic: Record<string, unknown> = { repo_path: 'D:/repo' }
    cyclic.focus = cyclic
    const cases: Array<[unknown, string]> = [
      [cyclic, 'focus'],
      [{ repo_path: 1n }, 'repo_path'],
      [{ repo_path: 'D:/repo', mode: 1n }, 'mode'],
      [{ repo_path: 'D:/repo', exclude_paths: [1n] }, 'exclude_paths[0]'],
    ]
    for (const [input, field] of cases) {
      let checked: ReturnType<typeof validateReviewToolArgs> | undefined
      expect(() => { checked = validateReviewToolArgs(input) }).not.toThrow()
      expect(checked?.ok).toBe(false)
      if (checked !== undefined && !checked.ok) expect(checked.error).toContain(field)
    }
    let statusCheck: ReturnType<typeof validateStatusToolArgs> | undefined
    expect(() => { statusCheck = validateStatusToolArgs({ cancel: 1n }) }).not.toThrow()
    expect(statusCheck?.ok).toBe(false)
    if (statusCheck !== undefined && !statusCheck.ok) expect(statusCheck.error).toContain('cancel')
    const patchCheck = validateSetConfigToolArgs({ patch: 1n })
    expect(patchCheck.ok).toBe(false)
  })
})
