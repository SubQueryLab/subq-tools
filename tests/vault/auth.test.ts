import { beforeEach, describe, expect, test, vi } from 'vitest'

import { Vault } from '../../src/vault/index'

const { loginWithAppRole, loginWithUserpass } = vi.hoisted(() => ({
  loginWithAppRole: vi.fn(async () => ({ client_token: 'approle-token' })),
  loginWithUserpass: vi.fn(async () => ({ client_token: 'userpass-token' })),
}))

vi.mock('hashi-vault-js', () => ({
  default: class {
    instance = { defaults: { timeout: 0 } }
    loginWithAppRole = loginWithAppRole
    loginWithUserpass = loginWithUserpass
  },
}))

describe('Vault authentication', () => {
  const config = {
    host: 'https://vault.example.test',
    scopes: { app: { kv: 'secret', path: '/app' } },
  }

  beforeEach(() => vi.clearAllMocks())

  test('uses AppRole credentials and keeps its token', async () => {
    const vault = new Vault({
      ...config,
      auth: { method: 'approle', roleId: 'test-role', secretId: 'test-secret' },
    })
    await vault.init()

    expect(loginWithAppRole).toHaveBeenCalledExactlyOnceWith('test-role', 'test-secret')
    expect(loginWithUserpass).not.toHaveBeenCalled()
    expect(vault.token).toBe('approle-token')
  })

  test('accepts existing Userpass config without a method field', async () => {
    const vault = new Vault({ ...config, auth: { username: 'test-user', password: 'test-pass' } })
    await vault.init()

    expect(loginWithUserpass).toHaveBeenCalledExactlyOnceWith('test-user', 'test-pass')
    expect(loginWithAppRole).not.toHaveBeenCalled()
    expect(vault.token).toBe('userpass-token')
  })
})
