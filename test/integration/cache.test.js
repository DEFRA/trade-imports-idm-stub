import assert from 'node:assert/strict'
import test from 'node:test'

import { adminApiKey } from './support/oidc-client.js'

const baseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000'

test('DELETE /cache/auth-context returns 204 with no response body', async () => {
  const response = await fetch(`${baseUrl}/cache/auth-context`, { method: 'DELETE', headers: { 'api-key': adminApiKey } })

  assert.equal(response.status, 204)
  assert.equal(await response.text(), '')
})

test('DELETE /cache/auth-context refuses a request without the Admin API key', async () => {
  const response = await fetch(`${baseUrl}/cache/auth-context`, { method: 'DELETE' })

  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'unauthorized' })
})

test('DELETE /cache/auth-context refuses a request with a wrong Admin API key', async () => {
  const response = await fetch(`${baseUrl}/cache/auth-context`, { method: 'DELETE', headers: { 'api-key': 'wrong-key' } })

  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'unauthorized' })
})
