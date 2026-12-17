import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import test from 'node:test'

import { adminApiKey } from './support/oidc-client.js'

const baseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000'
const secondBaseUrl = process.env.TEST_SECOND_BASE_URL

function adminRequest (url, { method = 'GET', body } = {}) {
  if (body === undefined) {
    return fetch(url, { method, headers: { 'api-key': adminApiKey } })
  }
  return fetch(url, {
    method,
    headers: { 'api-key': adminApiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
}

async function firstNameOnInstance (instanceBaseUrl, sub) {
  const response = await adminRequest(`${instanceBaseUrl}/admin/accounts/${sub}`)
  assert.equal(response.status, 200)
  return (await response.json()).firstName
}

for (const cache of ['accounts', 'auth-context']) {
  test(`DELETE /cache/${cache} returns 204 with no response body`, async () => {
    const response = await fetch(`${baseUrl}/cache/${cache}`, { method: 'DELETE', headers: { 'api-key': adminApiKey } })

    assert.equal(response.status, 204)
    assert.equal(await response.text(), '')
  })

  test(`DELETE /cache/${cache} refuses a request without the Admin API key`, async () => {
    const response = await fetch(`${baseUrl}/cache/${cache}`, { method: 'DELETE' })

    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: 'unauthorized' })
  })

  test(`DELETE /cache/${cache} refuses a request with a wrong Admin API key`, async () => {
    const response = await fetch(`${baseUrl}/cache/${cache}`, { method: 'DELETE', headers: { 'api-key': 'wrong-key' } })

    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: 'unauthorized' })
  })
}

test('DELETE /cache/accounts makes an instance read an account changed on another instance', { skip: secondBaseUrl === undefined && 'TEST_SECOND_BASE_URL is not set' }, async () => {
  const sub = crypto.randomUUID()
  const created = await adminRequest(`${baseUrl}/admin/accounts`, {
    method: 'POST',
    body: { sub, email: `cache-${sub}@example.com`, firstName: 'Cached' }
  })
  assert.equal(created.status, 201)

  try {
    assert.equal(await firstNameOnInstance(secondBaseUrl, sub), 'Cached')
    const patched = await adminRequest(`${baseUrl}/admin/accounts/${sub}`, { method: 'PATCH', body: { firstName: 'Changed' } })
    assert.equal(patched.status, 200)
    assert.equal(await firstNameOnInstance(secondBaseUrl, sub), 'Cached')

    const cleared = await adminRequest(`${secondBaseUrl}/cache/accounts`, { method: 'DELETE' })

    assert.equal(cleared.status, 204)
    assert.equal(await firstNameOnInstance(secondBaseUrl, sub), 'Changed')
  } finally {
    await adminRequest(`${baseUrl}/admin/accounts/${sub}`, { method: 'DELETE' })
  }
})
