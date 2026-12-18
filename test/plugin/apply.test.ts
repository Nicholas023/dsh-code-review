// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * apply.test.ts —— 插件挂载的模拟验收。
 *
 * 这是本地能拿到的、最接近「DSH 真的加载了这个插件」的证据：
 * 用模拟的 Cordis 上下文调用 apply，验证工具/命令确实注册成功，
 * 并且注册出来的工具**真的能被调用**（不只是名字对）。
 *
 * 它不能替代实机验收（宿主行为、权限、会话注入都测不到），
 * 但能拦住「apply 抛错」「工具没注册」「执行路径断了」这类硬故障。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { apply, SET_CONFIG_TOOL_NAME, STATUS_TOOL_NAME, TOOL_NAME, name as pluginName } from '../../src/plugin/index.js'
import { readCachedCredential } from '../../src/store/credential-cache.js'
import { listTasks, readTask } from '../../src/store/task-store.js'

const roots: string[] = []
let savedHome: string | undefined

/** 每个用例用独立的 DSH_HOME，避免污染真实数据。 */
beforeEach(() => {
  savedHome = process.env.DSH_HOME
  const d = mkdtempSync(join(tmpdir(), 'dcr-apply-'))
  roots.push(d)
  process.env.DSH_HOME = d
})

afterEach(() => {
  if (savedHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedHome
  while (roots.length > 0) {
    const d = roots.pop()
    if (d) rmSync(d, { recursive: true, force: true })
  }
})

/**
 * 跨平台绝对路径。
 *
 * 'D:/some/repo' 在 Linux 上不是绝对路径（path.isAbsolute 为 false），
 * 提交会被 INPUT_REPO_PATH_NOT_ABSOLUTE 拒绝 —— 2026-11-04 首次跑 CI 时在
 * ubuntu-latest 上暴露。被测代码是对的，错的是测试输入。
 */
const ABS_REPO = process.platform === 'win32' ? 'D:/some/repo' : '/tmp/some/repo'

/** 模拟 Cordis 上下文，记录注册了什么。 */
function makeCtx() {
  const tools: Array<{ name: string; execute?: (...args: unknown[]) => Promise<unknown> }> = []
  // 保留完整定义：斜杠命令的契约（input 形状、handler 返回值）必须能被断言
  const commands: Array<Record<string, any>> = []
  const warnings: string[] = []
  // 宿主的 configEditor（假）：0.2.0 起配置由它写入，所以挂载测试必须提供它，
  // 否则 code_review_set_config 只能诚实地回「profile 不可写」。
  const written: Array<Record<string, unknown>> = []
  const configEditor = {
    documentPath: 'C:/fake/profile/cordis.yaml',
    entries: () => [{ options: { id: 'dsh-code-review' } }],
    async edit(
      _entry: unknown,
      change: (current: Record<string, unknown> | undefined) => Record<string, unknown>,
    ): Promise<void> {
      written.push(change({}))
    },
  }
  const ctx = {
    tools: {
      register: (tool: unknown) => {
        tools.push(tool as { name: string })
        return () => { /* dispose */ }
      },
    },
    commands: {
      register: (cmd: unknown) => {
        commands.push(cmd as Record<string, any>)
        return () => { /* dispose */ }
      },
    },
    inject: (names: readonly string[], cb: (sctx: unknown) => void) => {
      if (names.includes('commands')) cb(ctx)
    },
    get: (serviceName: string) => (serviceName === 'configEditor' ? configEditor : undefined),
    logger: {
      info: () => { /* 静默 */ },
      warn: (m: string) => { warnings.push(m) },
    },
  }
  return { ctx, tools, commands, warnings, written }
}

describe('插件挂载', () => {
  it('插件名正确', () => {
    expect(pluginName).toBe('dsh-code-review')
  })

  it('注册了三个工具', () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    expect(tools.map((t) => t.name)).toEqual([TOOL_NAME, STATUS_TOOL_NAME, SET_CONFIG_TOOL_NAME])
    dispose()
  })

  it('注册了 /review 命令', () => {
    const { ctx, commands } = makeCtx()
    const dispose = apply(ctx as never)
    expect(commands.map((c) => c.name)).toContain('review')
    dispose()
  })

  it('apply 不抛错，且返回可调用的卸载函数', () => {
    const { ctx } = makeCtx()
    const dispose = apply(ctx as never)
    expect(typeof dispose).toBe('function')
    expect(() => dispose()).not.toThrow()
  })

  it('commands 服务不可用时只告警、不影响工具', () => {
    const { ctx, tools, warnings } = makeCtx()
    ctx.inject = () => { throw new Error('no commands service') }
    const dispose = apply(ctx as never)
    expect(tools).toHaveLength(3)
    expect(warnings.join()).toContain('commands')
    dispose()
  })
})

describe('工具可调用', () => {
  it('code_review 缺 repo_path 时返回可操作的错误', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const review = tools.find((t) => t.name === TOOL_NAME)!
    const out = (await review.execute!({}, { agent: undefined })) as { ok: boolean; text: string }
    expect(out.ok).toBe(false)
    expect(out.text).toContain('repo_path')
    dispose()
  })

  it('code_review 提交成功后返回 task_id', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const review = tools.find((t) => t.name === TOOL_NAME)!
    const out = (await review.execute!({ repo_path: ABS_REPO }, {})) as { ok: boolean; task_id?: string }
    expect(out.ok).toBe(true)
    expect(typeof out.task_id).toBe('string')
    dispose()
  })

  it('0.3.0：从 exec.agent.session 读取会话 id 与 cwd，并写入任务卡', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const review = tools.find((t) => t.name === TOOL_NAME)!
    // repo_path 省略，必须由 agent.session.header.cwd 兜底；旧版 exec.session 不再被读取。
    const out = (await review.execute!({}, {
      agent: { session: { id: 'session-030', header: { cwd: ABS_REPO } } },
    })) as { ok: boolean; task_id?: string }
    expect(out.ok).toBe(true)
    expect(typeof out.task_id).toBe('string')
    const card = readTask(out.task_id!)
    expect(card?.requestor).toEqual({ sessionId: 'session-030' })
    expect(card?.scope.repoPath.replace(/\\/g, '/')).toBe(ABS_REPO)
    dispose()
  })

  it('0.3.0：只用旧版 exec.session 时不会误用（缺少 agent 与 repo_path 应报可操作错误）', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const review = tools.find((t) => t.name === TOOL_NAME)!
    const legacyExec = { session: { id: 'old-session', header: { cwd: ABS_REPO } } }
    const out = (await review.execute!({}, legacyExec)) as { ok: boolean; text: string }
    expect(out.ok).toBe(false)
    expect(out.text).toContain('repo_path')
    dispose()
  })

  it('code_review_status 空任务簿时给出引导', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const status = tools.find((t) => t.name === STATUS_TOOL_NAME)!
    const out = (await status.execute!({})) as { ok: boolean; text: string }
    expect(out.ok).toBe(true)
    expect(out.text).toContain('任务簿为空')
    dispose()
  })

  it('提交后能被 status 查到', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const review = tools.find((t) => t.name === TOOL_NAME)!
    const status = tools.find((t) => t.name === STATUS_TOOL_NAME)!
    const submitted = (await review.execute!({ repo_path: ABS_REPO }, {})) as { task_id: string }
    const listed = (await status.execute!({})) as { text: string }
    expect(listed.text).toContain(submitted.task_id)
    dispose()
  })

  it('code_review_set_config 把改动交给宿主并回显', async () => {
    const { ctx, tools, written } = makeCtx()
    const dispose = apply(ctx as never)
    const setCfg = tools.find((t) => t.name === SET_CONFIG_TOOL_NAME)!
    const out = (await setCfg.execute!({ patch: { 'review.model': 'deepseek-flash' } })) as { ok: boolean; text: string }
    expect(out.ok).toBe(true)
    expect(out.text).toContain('review.model')
    // 关键：确实走到了宿主，而不是自己写文件
    expect(written).toHaveLength(1)
    expect((written[0]!.review as { model: string }).model).toBe('deepseek-flash')
    dispose()
  })

  it('code_review_set_config 在宿主没有 configEditor 时明说不可写', async () => {
    const { ctx, tools } = makeCtx()
    // 抹掉 configEditor，模拟只读部署
    ;(ctx as { get?: unknown }).get = () => undefined
    const dispose = apply(ctx as never)
    const setCfg = tools.find((t) => t.name === SET_CONFIG_TOOL_NAME)!
    const out = (await setCfg.execute!({ patch: { 'review.model': 'x' } })) as { ok: boolean; text: string }
    expect(out.ok).toBe(false)
    expect(out.text).toContain('不可写')
    dispose()
  })

  it('code_review_set_config 拒绝非法 patch', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const setCfg = tools.find((t) => t.name === SET_CONFIG_TOOL_NAME)!
    const out = (await setCfg.execute!({ patch: 'not-an-object' })) as { ok: boolean }
    expect(out.ok).toBe(false)
    dispose()
  })

  it('0.3.0：raw code_review 在写任务前拒绝错型与非法 mode（即使有可兜底的 cwd）', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const review = tools.find((t) => t.name === TOOL_NAME)!
    const exec = { agent: { session: { id: 'session-030', header: { cwd: ABS_REPO } } } }
    const invalid: Array<[unknown, string]> = [
      ['not-an-object', 'JSON 对象'],
      [null, 'JSON 对象'],
      [[], 'JSON 对象'],
      [{ repo_path: 123 }, 'repo_path'],
      [{ repo_path: ABS_REPO, mode: 'bogus' }, 'mode'],
      [{ repo_path: ABS_REPO, mode: '' }, 'mode'],
      [{ repo_path: ABS_REPO, mode: 123 }, 'mode'],
      [{ repo_path: ABS_REPO, exclude_paths: 'src/a.ts' }, 'exclude_paths'],
      [{ repo_path: ABS_REPO, pending_paths: ['ok', 42] }, 'pending_paths[1]'],
      [{ repo_path: ABS_REPO, focus: false }, 'focus'],
    ]
    for (const [input, field] of invalid) {
      const out = (await review.execute!(input, exec)) as { ok: boolean; text: string }
      expect(out.ok, JSON.stringify(input)).toBe(false)
      expect(out.text).toContain('参数不合法')
      expect(out.text).toContain(field)
    }
    // 拒绝发生在入口：没有任何任务卡被写入，cwd 不会被错误地当成合法 repo 兜底。
    expect(listTasks(process.env.DSH_HOME!, 20)).toEqual([])
    dispose()
  })

  it('0.3.0：语义被拒绝的 code_review 在转发凭据/拉内核之前返回，不写缓存也不写任务', async () => {
    const { ctx, tools } = makeCtx()
    const originalGet = ctx.get
    const credentialValue = 'unit-test-placeholder-secret'
    // 模拟宿主 credentials 服务能解析到值；若顺序错误，forwardCredential 会把明文写入内核缓存。
    ;(ctx as unknown as { get: (name: string) => unknown }).get = (name: string) =>
      name === 'credentials' ? { resolve: async () => ({ value: credentialValue }) } : originalGet(name)
    const dispose = apply(ctx as never, { review: { credentialRef: 'UNIT_TEST_REVIEW_KEY' } })
    const review = tools.find((t) => t.name === TOOL_NAME)!
    const dshRoot = process.env.DSH_HOME!
    const invalid = [
      { repo_path: 'relative/not-absolute' },
      { repo_path: ABS_REPO, mode: 'commit' },
      { repo_path: ABS_REPO, mode: 'scan', base_ref: 'main' },
      { repo_path: ABS_REPO, mode: 'uncommitted', commit: 'abc123' },
    ]
    for (const input of invalid) {
      const out = (await review.execute!(input, {})) as { ok: boolean; text: string }
      expect(out.ok, JSON.stringify(input)).toBe(false)
      expect(out.text).toContain('❌')
      expect(readCachedCredential(dshRoot, 'UNIT_TEST_REVIEW_KEY')).toBeNull()
      expect(listTasks(dshRoot, 20)).toEqual([])
    }
    // 正向对照：语义合法后才转发凭据并受理任务。
    const accepted = (await review.execute!({ repo_path: ABS_REPO }, {})) as { ok: boolean; task_id?: string }
    expect(accepted.ok).toBe(true)
    expect(typeof accepted.task_id).toBe('string')
    expect(readCachedCredential(dshRoot, 'UNIT_TEST_REVIEW_KEY')).toBe(credentialValue)
    expect(listTasks(dshRoot, 20)).toHaveLength(1)
    dispose()
  })

  it('0.3.0：raw code_review_status 拒绝非字符串 task_id 与非布尔 cancel', async () => {
    const { ctx, tools } = makeCtx()
    const dispose = apply(ctx as never)
    const status = tools.find((t) => t.name === STATUS_TOOL_NAME)!
    const invalid: Array<[unknown, string]> = [
      [null, 'JSON 对象'],
      [{ task_id: 42 }, 'task_id'],
      [{ task_id: null }, 'task_id'],
      [{ cancel: 'yes' }, 'cancel'],
      [{ cancel: 1 }, 'cancel'],
    ]
    for (const [input, field] of invalid) {
      const out = (await status.execute!(input)) as { ok: boolean; text: string }
      expect(out.ok, JSON.stringify(input)).toBe(false)
      expect(out.text).toContain('参数不合法')
      expect(out.text).toContain(field)
    }
    dispose()
  })

  it('0.3.0：raw code_review_set_config 在触碰 configEditor 前拒绝非对象 patch', async () => {
    const { ctx, tools, written } = makeCtx()
    const dispose = apply(ctx as never)
    const setCfg = tools.find((t) => t.name === SET_CONFIG_TOOL_NAME)!
    for (const input of [null, 'bad', [], {}, { patch: null }, { patch: [] }, { patch: 'not-an-object' }]) {
      const out = (await setCfg.execute!(input)) as { ok: boolean; text: string }
      expect(out.ok, JSON.stringify(input)).toBe(false)
      expect(out.text).toContain('参数不合法')
    }
    expect(written).toEqual([])
    dispose()
  })
})

describe('斜杠命令契约', () => {
  it('定义带 definitionId 且 input 是 { hint }（不是字符串）', () => {
    // 回归：曾经把 input 写成字符串 'repo_path [mode]'，宿主 normalizeDefinition 直接抛
    // TypeError，被 try/catch 吞掉 —— 表现为「/review 死活不出现，日志里什么都没有」。
    const { ctx, commands } = makeCtx()
    const dispose = apply(ctx as never)
    const cmd = commands.find((c) => c.name === 'review')!
    expect(cmd.definitionId).toBe('dsh-code-review/review')
    expect(typeof cmd.input).toBe('object')
    expect(cmd.input).not.toBeNull()
    expect(typeof cmd.input.hint).toBe('string')
    expect(cmd.input.hint.trim().length).toBeGreaterThan(0)
    dispose()
  })

  it('handler 返回 CommandResult（{ kind, text }），不是裸字符串', async () => {
    // 回归：宿主 normalizeResult 要求 kind 字段，返回字符串同样会被判非法。
    const { ctx, commands } = makeCtx()
    const dispose = apply(ctx as never)
    const cmd = commands.find((c) => c.name === 'review')!
    const out = (await cmd.handler({ agent: { session: { id: 's1', header: { cwd: ABS_REPO } } } })) as {
      kind?: string
      text?: string
    }
    expect(typeof out).toBe('object')
    expect(['success', 'error']).toContain(out.kind)
    expect(typeof out.text).toBe('string')
    dispose()
  })
})
