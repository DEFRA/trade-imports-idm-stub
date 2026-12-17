/**
 * Centralized configuration from environment variables
 */

const isProduction = process.env.NODE_ENV === 'production'
const port = process.env.PORT || 3000
const host = process.env.HOST || '0.0.0.0'
const publicUrl = process.env.PUBLIC_URL || `http://localhost:${port}`

const parsePositiveIntegerSetting = (name, value, defaultValue) => {
  if (value === undefined || value.trim() === '') {
    return defaultValue
  }

  const normalizedValue = value.trim()
  if (!/^\d+$/.test(normalizedValue)) {
    throw new Error(`${name} must be a positive integer`)
  }

  const parsedValue = Number(normalizedValue)
  if (!Number.isSafeInteger(parsedValue) || parsedValue < 1) {
    throw new Error(`${name} must be a positive integer`)
  }

  return parsedValue
}

const parseBooleanSetting = (name, value, defaultValue) => {
  if (value === undefined || value.trim() === '') {
    return defaultValue
  }

  const normalizedValue = value.trim().toLowerCase()
  if (normalizedValue !== 'true' && normalizedValue !== 'false') {
    throw new Error(`${name} must be true or false`)
  }

  return normalizedValue === 'true'
}

/**
 * Parse OIDC clients from JSON environment variable.
 * Format: OIDC_CLIENTS='[{"client_id":"foo","client_secret":"bar","redirect_uris":["http://localhost:3001/cb"]}]'
 * If not provided, defaults to an empty array (no clients registered).
 */
const parseClientsFromEnv = () => {
  const clientsJson = process.env.OIDC_CLIENTS
  if (!clientsJson) {
    return []
  }
  const notAnArrayMessage = 'OIDC_CLIENTS must be a JSON array of clients'
  let clients
  try {
    clients = JSON.parse(clientsJson)
  } catch (error) {
    throw new Error(notAnArrayMessage, { cause: error })
  }
  if (!Array.isArray(clients)) {
    throw new Error(notAnArrayMessage)
  }
  return clients
}

const useSingleInstanceCache = parseBooleanSetting('USE_SINGLE_INSTANCE_CACHE', process.env.USE_SINGLE_INSTANCE_CACHE, !isProduction)

const refuseMissingSharedSettingOnCluster = (name) => {
  if (!useSingleInstanceCache) {
    throw new Error(`${name} is required when USE_SINGLE_INSTANCE_CACHE is false`)
  }
}

const parseSigningKey = (value) => {
  const signingKey = value?.trim()
  if (signingKey) {
    return signingKey
  }
  refuseMissingSharedSettingOnCluster('SIGNING_KEY')
  return undefined
}

const parseCookieKeySettings = (value) => {
  const keys = (value ?? '').split(',').map((key) => key.trim()).filter(Boolean)
  if (keys.length > 0) {
    return { cookieKeys: keys, usesDevelopmentCookieKey: false }
  }
  refuseMissingSharedSettingOnCluster('OIDC_COOKIE_KEYS')
  return { cookieKeys: ['local-development-cookie-key'], usesDevelopmentCookieKey: true }
}

const oidc = {
  issuer: process.env.OIDC_ISSUER || publicUrl,
  signingKey: parseSigningKey(process.env.SIGNING_KEY),
  ...parseCookieKeySettings(process.env.OIDC_COOKIE_KEYS),
  clients: parseClientsFromEnv(),
  // Defaults match the real Defra CIDM Azure AD B2C policy's session/token lifetimes, so
  // these are exposed as env vars purely for convenience and can normally stay unset.
  ttl: {
    sessionSeconds: parsePositiveIntegerSetting('SESSION_TTL_SECONDS', process.env.SESSION_TTL_SECONDS, 1800),
    idTokenSeconds: parsePositiveIntegerSetting('ID_TOKEN_TTL_SECONDS', process.env.ID_TOKEN_TTL_SECONDS, 1200),
    accessTokenSeconds: parsePositiveIntegerSetting('ACCESS_TOKEN_TTL_SECONDS', process.env.ACCESS_TOKEN_TTL_SECONDS, 1200),
    refreshTokenSeconds: parsePositiveIntegerSetting('REFRESH_TOKEN_TTL_SECONDS', process.env.REFRESH_TOKEN_TTL_SECONDS, 86400),
    refreshTokenRollingSeconds: parsePositiveIntegerSetting('REFRESH_TOKEN_ROLLING_TTL_SECONDS', process.env.REFRESH_TOKEN_ROLLING_TTL_SECONDS, 86400)
  },
  // Discovery document path; supports a {policyId} placeholder (path-segment form). A value
  // without the placeholder serves that literal path and takes the policy via ?p= instead.
  metadataPath: process.env.OIDC_METADATA_PATH || '/{policyId}/.well-known/openid-configuration'
}

const redis = {
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parsePositiveIntegerSetting('REDIS_PORT', process.env.REDIS_PORT, 6379),
  username: process.env.REDIS_USERNAME || '',
  password: process.env.REDIS_PASSWORD || '',
  keyPrefix: process.env.REDIS_KEY_PREFIX || 'trade-imports-idm-stub:',
  useSingleInstanceCache,
  useTLS: parseBooleanSetting('REDIS_TLS', process.env.REDIS_TLS, isProduction)
}

const accountCache = {
  maxEntries: parsePositiveIntegerSetting('ACCOUNT_CACHE_MAX_ENTRIES', process.env.ACCOUNT_CACHE_MAX_ENTRIES, 1000),
  ttlMs: parsePositiveIntegerSetting('ACCOUNT_CACHE_TTL_MS', process.env.ACCOUNT_CACHE_TTL_MS, 30_000)
}

const authContextCache = {
  maxEntries: parsePositiveIntegerSetting('AUTH_CONTEXT_CACHE_MAX_ENTRIES', process.env.AUTH_CONTEXT_CACHE_MAX_ENTRIES, 1000)
}

// Path to a JSON seed file of account documents, upserted (by sub, non-destructively) at
// startup. Unset means the feature is off.
const seedFilePath = process.env.SEED_FILE_PATH

const log = {
  level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
  // oidc-provider's own event logging can be tuned independently of the app-wide level
  oidcLevel: process.env.OIDC_LOG_LEVEL || process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug')
}

export default {
  port,
  host,
  isProduction,
  adminApiKey: process.env.ADMIN_API_KEY,
  oidc,
  redis,
  accountCache,
  authContextCache,
  seedFilePath,
  log
}
