import { spawn } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'

import { adminApiKey, integrationClient } from '../integration/support/oidc-client.js'

export function generateSigningKey () {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64')
}

export function stubEnvironment ({ publicUrl, port, signingKey, redis }) {
  return {
    ...process.env,
    REDIS_HOST: redis.host,
    REDIS_PORT: String(redis.port),
    PORT: String(port),
    SIGNING_KEY: signingKey,
    PUBLIC_URL: publicUrl,
    USE_SINGLE_INSTANCE_CACHE: 'true',
    REDIS_TLS: 'false',
    LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
    SEED_FILE_PATH: 'data/accounts.development.json',
    OIDC_COOKIE_KEYS: 'integration-test-cookie-key',
    ADMIN_API_KEY: adminApiKey,
    OIDC_CLIENTS: JSON.stringify([{
      client_id: integrationClient.clientId,
      client_secret: integrationClient.clientSecret,
      redirect_uris: [integrationClient.redirectUri],
      post_logout_redirect_uris: [integrationClient.postLogoutRedirectUri]
    }])
  }
}

export function startStub (environment, { stdio = 'inherit' } = {}) {
  return spawn(process.execPath, ['src/index.js'], { env: environment, stdio })
}

export async function stopStub (stub) {
  if (stub.exitCode === null && stub.signalCode === null) {
    stub.kill('SIGTERM')
    await once(stub, 'exit')
  }
}
