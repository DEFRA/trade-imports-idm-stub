import assert from 'node:assert/strict'
import test from 'node:test'
import { createRemoteJWKSet, jwtVerify } from 'jose'

import { alice } from '../test-helpers/accounts.js'
import {
  exchangeCodeForTokens,
  fetchMetadata,
  integrationClient,
  performLogin,
  providerAlternatingBetween,
  refreshTokens,
  serviceId
} from './support/oidc-client.js'

const firstBaseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000'
const secondBaseUrl = process.env.TEST_SECOND_BASE_URL

test('a sign-in moves between instances at every step and its tokens verify against either instance\'s keys', { skip: secondBaseUrl === undefined && 'TEST_SECOND_BASE_URL is not set' }, async () => {
  const provider = providerAlternatingBetween([firstBaseUrl, secondBaseUrl])
  const metadata = await fetchMetadata(provider)

  const { code, codeVerifier } = await performLogin(provider, metadata)
  const tokens = await exchangeCodeForTokens(provider, metadata.token_endpoint, code, codeVerifier)

  for (const baseUrl of [firstBaseUrl, secondBaseUrl]) {
    const keys = createRemoteJWKSet(new URL(new URL(metadata.jwks_uri).pathname, baseUrl))
    const { payload } = await jwtVerify(tokens.id_token, keys, { issuer: metadata.issuer, audience: integrationClient.clientId })
    assert.equal(payload.sub, alice.sub)
    assert.equal(payload.serviceId, serviceId)
  }

  await refreshTokens(provider, metadata.token_endpoint, tokens.refresh_token)
})
