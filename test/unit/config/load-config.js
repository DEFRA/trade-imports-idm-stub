let importCount = 0

function replaceEnvironment (values) {
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[name]
    } else {
      process.env[name] = value
    }
  }
}

export async function loadConfigWithSettings (settings) {
  const settingNamesTheConfigReads = [
    'ACCESS_TOKEN_TTL_SECONDS',
    'ACCOUNT_CACHE_MAX_ENTRIES',
    'ACCOUNT_CACHE_TTL_MS',
    'ADMIN_API_KEY',
    'AUTH_CONTEXT_CACHE_MAX_ENTRIES',
    'HOST',
    'ID_TOKEN_TTL_SECONDS',
    'LOG_LEVEL',
    'NODE_ENV',
    'OIDC_CLIENTS',
    'OIDC_COOKIE_KEYS',
    'OIDC_ISSUER',
    'OIDC_LOG_LEVEL',
    'OIDC_METADATA_PATH',
    'PORT',
    'PUBLIC_URL',
    'REDIS_HOST',
    'REDIS_KEY_PREFIX',
    'REDIS_PASSWORD',
    'REDIS_PORT',
    'REDIS_TLS',
    'REDIS_USERNAME',
    'REFRESH_TOKEN_ROLLING_TTL_SECONDS',
    'REFRESH_TOKEN_TTL_SECONDS',
    'SEED_FILE_PATH',
    'SESSION_TTL_SECONDS',
    'SIGNING_KEY',
    'USE_SINGLE_INSTANCE_CACHE'
  ]
  const names = [...new Set([...settingNamesTheConfigReads, ...Object.keys(settings)])]
  const originalValues = Object.fromEntries(names.map((name) => [name, process.env[name]]))
  replaceEnvironment(Object.fromEntries(names.map((name) => [name, settings[name]])))

  try {
    const configUrl = new URL(`../../../src/config/index.js?test=${importCount++}`, import.meta.url)
    return (await import(configUrl.href)).default
  } finally {
    replaceEnvironment(originalValues)
  }
}
