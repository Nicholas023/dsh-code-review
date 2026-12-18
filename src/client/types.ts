// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * types.ts —— 浏览器端与宿主之间的最小契约。
 *
 * 为什么不直接 import DSH 的客户端包：那些包是宿主构建图的一部分，
 * 插件若在运行时 import 它们，会让打包器把宿主代码也打进来（体积爆炸 + 版本耦合）。
 * 宿主通过 slot 把 form 对象**传进来**，所以这里只需要它的形状。
 *
 * 形状来源（0.3.0-rc.2 源码逐行核对过，不是猜的）：
 *  - ConfigFormSnapshot  ← @deepseek-ai/dsh-client-ui-settings 的 config-form-types.ts：
 *                          status/value/base/user/revision/writable 均是必有成员，值可为 undefined；
 *  - ConfigPageForm      ← @deepseek-ai/dsh-client-ui-plugin-manager 的 slot-contract.ts：
 *                          只把 state 与 mutate 递出来；
 *  - SettingsPathOp      ← 0.3.0 的 SettingsPathOpView：set 必带 value、unset 不带 value 的判别联合。
 *
 * 两个必须记住的坑（都踩过）：
 *  1. 宿主给前端的 form **没有 set / unset**，只有 state + mutate。
 *     写成 form.set(...) 会在点保存时抛 TypeError。
 *  2. op 的 path 是**分段数组**（[review, endpoint]），不是点号串（review.endpoint）。
 *
 * 宿主改这两处形状时，本文件要跟着改 —— 它是一份显式的兼容声明。
 */

/** 客户端看到的配置快照（宿主 store 的初值 + 派生结果）。 */
export interface ConfigFormSnapshot {
  /** loading = 还在等宿主；ready = 可用；unavailable = 该命名空间没暴露给本客户端。 */
  readonly status: 'loading' | 'ready' | 'unavailable'
  /** 宿主校验后的当前值（status=ready 时有对象；其余状态为 undefined）。 */
  readonly value: Record<string, unknown> | undefined
  /** 组合层基线（字段被清空时回退到它；必有成员，值可为 undefined）。 */
  readonly base: unknown
  /** 用户层原始存储（必有成员，值可为 undefined）。 */
  readonly user: unknown
  /** 写入使用的修订号（loading/ready 时为数字；不可用时可为 undefined）。 */
  readonly revision: number | undefined
  /** 宿主是否接受写入。 */
  readonly writable: boolean
}

/** 一次配置写入的操作描述（与 0.3.0 的 SettingsPathOpView 对齐）。 */
export type SettingsPathOp =
  | {
    /** set = 写入该路径。 */
    readonly op: 'set'
    /** 分段路径，如 ['review', 'endpoint']。 */
    readonly path: readonly string[]
    /** set 必带的值（须为合法 JSON 值；宿主会结构化克隆后写入）。 */
    readonly value: unknown
  }
  | {
    /** unset = 清掉该路径（回退到基线值）；不带 value。 */
    readonly op: 'unset'
    readonly path: readonly string[]
  }

/**
 * 宿主为某一行注入的表单对象（**只有这两个成员**）。
 *
 * mutate 的写入是串行排队的：每次带最新修订号，失败会自动重读。
 * 所以不要并发地等返回值再发下一次，按顺序构造 op 数组一次提交即可。
 */
export interface ConfigPageForm {
  readonly state: ConfigFormSnapshot
  mutate(ops: readonly SettingsPathOp[], expectedRevision?: number): Promise<boolean>
}

/**
 * 宿主传给配置组件（plugins.row.config）的属性。
 * DSH 0.3.0 的 PluginConfigViewProps 只含 view 与 form；不再传 t。
 * 只有 page 视图可能拿到 form；summary 由插件管理器以 { view: 'summary' } 渲染，不带 form。
 */
export interface PluginConfigViewProps {
  /** summary = 行摘要（纯文本）；page = 带保存控制的完整表单，form 可能缺失。 */
  readonly view: 'summary' | 'page'
  readonly form?: ConfigPageForm | undefined
}

/** 宿主的 slot 注册契约（只取我们用到的那部分）。 */
export interface SlotsService {
  /**
   * 注册一个 slot 条目。
   * @returns 卸载函数
   */
  register<P = PluginConfigViewProps>(
    options: {
      readonly name: string
      /** keyed slot 用：本条目占的键（main 面板靠它和侧栏 id 对应）。 */
      readonly key?: string
      /** list slot 用：条目 id。 */
      readonly id?: string
      /** list slot 用：排序权重。 */
      readonly order?: number
      /** list slot 用：显示名（0.3.0 也接受 locale-aware 的取值函数）。 */
      readonly label?: string | (() => string)
      readonly locale?: string
    },
    component: (props: P) => unknown,
  ): () => void
  /**
   * 等某个 slot 被声明之后再执行注册。
   *
   * 为什么必须用它：插件页的 slot 由宿主的「插件管理器」在打开插件页时才声明，
   * 关掉就拆。我们的模块在 DSH 启动时就被求值，此时 slot 还不存在，
   * 直接 register 会抛「slot is not declared」（而且会被 try/catch 吞掉，
   * 表现为「面板就是不出现，也没有报错」）。
   * @param name slot 名
   * @param mount 声明到位后执行的挂载函数，返回值被当作卸载函数
   */
  inject(name: string, mount: () => (() => void) | void): () => void
}

/** 客户端 Cordis 上下文的最小形状。 */
export interface ClientContext {
  readonly slots: SlotsService
  readonly logger?: { info?: (m: string) => void; warn?: (m: string) => void }
  readonly effect?: (fn: () => unknown) => unknown
}
