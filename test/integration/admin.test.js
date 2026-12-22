import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import test from 'node:test'

import { adminApiKey } from './support/oidc-client.js'

const baseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000'
const guid = () => crypto.randomUUID()

const alice = {
  sub: 'a1b2c3d4-0001-0001-0001-000000000001',
  email: 'alice.standard@example.com',
  contactId: 'a1b2c3d4-0001-0001-0001-aabbccdd0001'
}

const developmentSeedSubs = [
  'a1b2c3d4-0001-0001-0001-000000000001',
  'a1b2c3d4-0001-0001-0001-000000000004',
  'a1b2c3d4-0002-0002-0002-000000000002',
  'a1b2c3d4-0003-0003-0003-000000000003',
  'a1b2c3d4-0008-0008-0008-000000000008',
  'a1b2c3d4-0010-0010-0010-000000000010'
]

async function adminRequest (path, options = {}, { authenticate = true } = {}) {
  const headers = { ...options.headers }
  if (authenticate) {
    headers['api-key'] = adminApiKey
  }
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json'
  }
  return fetch(`${baseUrl}${path}`, { ...options, headers })
}

async function listedAccounts () {
  const response = await adminRequest('/admin/accounts')
  assert.equal(response.status, 200)
  return response.json()
}

function assertIsAlice (account) {
  assert.equal(account.sub, alice.sub)
  assert.equal(account.email, alice.email)
  assert.equal(account.contactId, alice.contactId)
  assert.match(account._id, /^[0-9a-f]{24}$/)
  assert.equal(new Date(account.createdAt).toISOString(), account.createdAt)
}

test('Admin API requires the configured API key', async () => {
  const noKey = await adminRequest('/admin/accounts', {}, { authenticate: false })
  assert.equal(noKey.status, 401)
  assert.deepEqual(await noKey.json(), { error: 'unauthorized' })

  const wrongKey = await fetch(`${baseUrl}/admin/accounts`, {
    headers: { 'api-key': 'not-the-configured-key' }
  })
  assert.equal(wrongKey.status, 401)
})

test('GET /admin/accounts/{sub} returns 400 for a sub that is not a GUID', async () => {
  const response = await adminRequest('/admin/accounts/not-a-guid')
  assert.equal(response.status, 400)
})

test('GET /admin/accounts lists every account in the development seed', async () => {
  const accounts = await listedAccounts()

  assert.deepEqual(accounts.map(({ sub }) => sub).sort(), developmentSeedSubs)
})

test('GET /admin/accounts/{sub} returns the seeded account', async () => {
  const response = await adminRequest(`/admin/accounts/${alice.sub}`)

  assert.equal(response.status, 200)
  assertIsAlice(await response.json())
})

test('GET /admin/accounts/{sub} returns 404 for a missing account', async () => {
  const response = await adminRequest(`/admin/accounts/${guid()}`)
  assert.equal(response.status, 404)
})

test('GET /admin/accounts?email returns the seeded account for its email in another case', async () => {
  const response = await adminRequest(`/admin/accounts?email=${encodeURIComponent(alice.email.toUpperCase())}`)

  assert.equal(response.status, 200)
  assertIsAlice(await response.json())
})

test('GET /admin/accounts?email returns 404 for a missing email', async () => {
  const response = await adminRequest(`/admin/accounts?email=missing-${guid()}@example.test`)
  assert.equal(response.status, 404)
})

test('GET /admin/accounts?email returns 400 for an empty email', async () => {
  const response = await adminRequest('/admin/accounts?email=')
  assert.equal(response.status, 400)
})

test('POST, PUT, PATCH and DELETE on the account paths answer 404 and leave the accounts as they were', async () => {
  const accountsBefore = await listedAccounts()
  const writes = [
    ['POST', '/admin/accounts', { sub: guid(), email: `new-${guid()}@example.test` }],
    ['PUT', `/admin/accounts/${alice.sub}`, { sub: alice.sub, email: `replaced-${guid()}@example.test` }],
    ['PATCH', `/admin/accounts/${alice.sub}`, { firstName: 'Patched' }],
    ['DELETE', `/admin/accounts/${alice.sub}`, undefined]
  ]

  for (const [method, path, body] of writes) {
    const response = await adminRequest(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })
    assert.equal(response.status, 404, `${method} ${path}`)
    await response.text()
  }

  assert.deepEqual(await listedAccounts(), accountsBefore)
})
