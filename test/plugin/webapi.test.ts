// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 dsh-code-review contributors

/**
 * webapi.test.ts —— DSH 0.3.0 WebServer 路由契约。
 *
 * 0.2.2-rc.2 起 WebServer 路由默认要求认证；0.3.0 仍以 explicit `auth` 为准。
 * 本插件的进度/报告/取消接口必须显式 required，不能在升级中退化成匿名路由。
 */

import { describe, expect, it } from 'vitest'
import { API_PREFIX, registerWebApi } from '../../src/plugin/webapi.js'

describe('WebServer 路由（DSH 0.3.0）', () => {
  it('三条接口都是 exact 路由并显式声明 auth: required', () => {
    const routes: Array<{ kind: string; path: string; auth?: string; handler: unknown }> = []
    const webServer = {
      register(route: { kind: string; path: string; auth?: string; handler: unknown }) {
        routes.push(route)
        return () => {}
      },
    }
    const disposers = registerWebApi(webServer)
    expect(routes.map((r) => r.path)).toEqual([
      API_PREFIX + '/progress',
      API_PREFIX + '/cancel',
      API_PREFIX + '/report',
    ])
    for (const route of routes) {
      expect(route.kind).toBe('exact')
      expect(route.auth).toBe('required')
      expect(typeof route.handler).toBe('function')
    }
    expect(disposers).toHaveLength(3)
    expect(() => { for (const dispose of disposers) dispose() }).not.toThrow()
  })
})
