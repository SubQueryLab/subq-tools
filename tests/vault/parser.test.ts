import { expect, test, describe, vi } from "vitest";
import { writeFileSync, unlinkSync } from "fs";
import { join } from "path";
import {
  parseConnectionString,
  getConfigWithFallback,
} from "../../src/vault/parser";

describe("parseConnectionString", () => {
  test("parses connection string with single scope", () => {
    const result = parseConnectionString(
      "http://admin:secret@localhost:8200?app=secret:/app",
    );
    expect(result.host).toBe("http://localhost:8200");
    expect(result.auth).toEqual({ username: "admin", password: "secret" });
    expect(result.scopes).toEqual({ app: { kv: "secret", path: "/app" } });
  });

  test("parses connection string with multiple scopes", () => {
    const result = parseConnectionString(
      "http://admin:secret@localhost:8200?app=secret:/app&db=database:/db",
    );
    expect(result.host).toBe("http://localhost:8200");
    expect(result.auth).toEqual({ username: "admin", password: "secret" });
    expect(result.scopes).toEqual({
      app: { kv: "secret", path: "/app" },
      db: { kv: "database", path: "/db" },
    });
  });

  test("decodes URL-encoded credentials", () => {
    const result = parseConnectionString(
      "http://user%40domain:p%40ss%3Aword@localhost:8200?app=secret:/app",
    );
    expect(result.auth).toEqual({
      username: "user@domain",
      password: "p@ss:word",
    });
  });
});

describe("getConfigWithFallback", () => {
  test("uses VAULT_SECRETS_URL when set", () => {
    vi.stubEnv(
      "VAULT_SECRETS_URL",
      "http://admin:secret@localhost:8200?app=secret:/app",
    );
    const result = getConfigWithFallback();
    expect(result.host).toBe("http://localhost:8200");
    expect(result.auth).toEqual({ username: "admin", password: "secret" });
    expect(result.scopes).toEqual({ app: { kv: "secret", path: "/app" } });
    vi.unstubAllEnvs();
  });

  test("falls back to yaml config when env var is not set", () => {
    vi.unstubAllEnvs();
    delete process.env.VAULT_SECRETS_URL;
    const configPath = join(process.cwd(), "fake.config.yaml");
    writeFileSync(
      configPath,
      "host: http://localhost:8200\nauth:\n  username: yamluser\n  password: yamlpass\nscopes:\n  app:\n    kv: secret\n    path: /app\n",
    );
    const result = getConfigWithFallback("fake.config.yaml");
    expect(result.host).toBe("http://localhost:8200");
    expect(result.auth).toEqual({ username: "yamluser", password: "yamlpass" });
    expect(result.scopes).toEqual({ app: { kv: "secret", path: "/app" } });
    unlinkSync(configPath);
  });
});

describe('AppRole configuration', () => {
  test('parses AppRole credentials embedded in an approle+https connection string', () => {
    const result = parseConnectionString(
      'approle+https://role%2Fid:sec%3Aret@vault.example.test:8200?app=secret:/app',
    )
    expect(result.host).toBe('https://vault.example.test:8200')
    expect(result.auth).toEqual({
      method: 'approle',
      roleId: 'role/id',
      secretId: 'sec:ret',
    })
    expect(result.scopes).toEqual({ app: { kv: 'secret', path: '/app' } })
  })

  test('preserves the http transport for approle+http', () => {
    const result = parseConnectionString(
      'approle+http://test-role:test-secret@localhost:8200?app=secret:/app',
    )
    expect(result.host).toBe('http://localhost:8200')
    expect(result.auth).toEqual({
      method: 'approle',
      roleId: 'test-role',
      secretId: 'test-secret',
    })
  })

  test('prefers AppRole credentials from the URL over legacy environment variables', () => {
    vi.stubEnv(
      'VAULT_SECRETS_URL',
      'approle+https://url-role:url-secret@vault.example.test?app=secret:/app',
    )
    vi.stubEnv('VAULT_ROLE_ID', 'env-role')
    vi.stubEnv('VAULT_SECRET_ID', 'env-secret')
    try {
      expect(getConfigWithFallback()).toEqual({
        host: 'https://vault.example.test',
        auth: { method: 'approle', roleId: 'url-role', secretId: 'url-secret' },
        scopes: { app: { kv: 'secret', path: '/app' } },
      })
    } finally {
      vi.unstubAllEnvs()
    }
  })

  test('rejects an AppRole connection string with a missing secret ID', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('Configuration rejected')
    })
    try {
      expect(() =>
        parseConnectionString(
          'approle+https://test-role@vault.example.test?app=secret:/app',
        ),
      ).toThrow('Configuration rejected')
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining('No AppRole secret ID specified'),
      )
    } finally {
      exit.mockRestore()
      error.mockRestore()
    }
  })

  test('combines a credential-free URL with the AppRole environment', () => {
    vi.stubEnv('VAULT_SECRETS_URL', 'https://vault.example.test?app=secret:/app')
    vi.stubEnv('VAULT_ROLE_ID', 'test-role')
    vi.stubEnv('VAULT_SECRET_ID', 'test-secret')
    try {
      expect(getConfigWithFallback()).toEqual({
        host: 'https://vault.example.test',
        auth: { method: 'approle', roleId: 'test-role', secretId: 'test-secret' },
        scopes: { app: { kv: 'secret', path: '/app' } },
      })
    } finally {
      vi.unstubAllEnvs()
    }
  })

  test('rejects an incomplete AppRole instead of falling back to Userpass', () => {
    vi.stubEnv('VAULT_SECRETS_URL', 'https://vault.example.test?app=secret:/app')
    vi.stubEnv('VAULT_ROLE_ID', 'test-role')
    vi.stubEnv('VAULT_SECRET_ID', '')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('Configuration rejected')
    })
    try {
      expect(() => getConfigWithFallback()).toThrow('Configuration rejected')
      expect(error).toHaveBeenCalledWith(expect.stringContaining('No AppRole secret ID specified'))
    } finally {
      exit.mockRestore()
      error.mockRestore()
      vi.unstubAllEnvs()
    }
  })
})
