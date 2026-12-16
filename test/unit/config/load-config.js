const settingNames = [
  'ACCOUNT_CACHE_MAX_ENTRIES',
  'ACCOUNT_CACHE_TTL_MS',
  'AUTH_CONTEXT_CACHE_MAX_ENTRIES',
  'NODE_ENV',
  'OIDC_COOKIE_KEYS',
  'REDIS_TLS',
  'SIGNING_KEY',
  'USE_SINGLE_INSTANCE_CACHE'
]
let importCount = 0

/**
 * Load a fresh copy of the config module with exactly these settings in the environment
 * @param {Record<string, string>} settings
 * @returns {Promise<object>}
 */
export async function loadConfigWithSettings (settings) {
  const originalValues = Object.fromEntries(settingNames.map((name) => [name, process.env[name]]))

  for (const name of settingNames) {
    if (settings[name] === undefined) {
      delete process.env[name]
    } else {
      process.env[name] = settings[name]
    }
  }

  try {
    const configUrl = new URL(`../../../src/config/index.js?test=${importCount++}`, import.meta.url)
    return (await import(configUrl.href)).default
  } finally {
    for (const name of settingNames) {
      if (originalValues[name] === undefined) {
        delete process.env[name]
      } else {
        process.env[name] = originalValues[name]
      }
    }
  }
}
