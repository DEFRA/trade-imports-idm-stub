import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'node:test'

import { DuplicateAccountError } from '../../../src/repositories/account-repository.js'
import { createTestAccountRepository, newAccount } from '../../test-helpers/accounts.js'
import { useTestRedis } from '../../test-helpers/redis.js'

const connect = useTestRedis()

function createTestRepository (redis = connect()) {
  return { repository: createTestAccountRepository(redis), redis }
}

describe('account repository create', () => {
  it('stores the account with an id and server timestamps', async () => {
    const { repository } = createTestRepository()
    const account = newAccount()

    const created = await repository.create(account)

    assert.match(created._id, /^[0-9a-f]{24}$/)
    assert.equal(new Date(created.createdAt).toISOString(), created.createdAt)
    assert.equal(created.updatedAt, created.createdAt)
    assert.deepEqual(created, { ...account, _id: created._id, createdAt: created.createdAt, updatedAt: created.updatedAt })
    assert.deepEqual(await repository.findBySub(account.sub), created)
  })

  it('finds an account by email or CRN whatever their case', async () => {
    const { repository } = createTestRepository()
    const created = await repository.create(newAccount())

    assert.deepEqual(await repository.findByEmail(created.email.toUpperCase()), created)
    assert.deepEqual(await repository.findByLoginIdentifier(created.email.toUpperCase()), created)
    assert.deepEqual(await repository.findByLoginIdentifier(created.crn.toUpperCase()), created)
  })

  it('finds no account for a login identifier that is not a string', async () => {
    const { repository } = createTestRepository()

    assert.equal(await repository.findByLoginIdentifier(['a@example.test', 'b@example.test']), null)
  })

  it('refuses a second account with the same sub', async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount())

    await assert.rejects(repository.create(newAccount({ sub: existing.sub })), DuplicateAccountError)
    assert.deepEqual(await repository.findBySub(existing.sub), existing)
  })

  it('refuses a second account with the same email in another case, storing nothing for it', async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount())
    const duplicate = newAccount({ email: existing.email.toUpperCase() })

    await assert.rejects(repository.create(duplicate), DuplicateAccountError)

    assert.equal(await repository.findBySub(duplicate.sub), null)
    assert.deepEqual(await repository.findByEmail(existing.email), existing)
  })

  it('releases the email it claimed when a later field is taken', async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount())
    const refused = newAccount({ contactId: existing.contactId })

    await assert.rejects(repository.create(refused), DuplicateAccountError)

    const created = await repository.create({ ...refused, contactId: randomUUID() })
    assert.deepEqual(await repository.findByEmail(refused.email), created)
  })
})

describe('account repository createIfMissing', () => {
  it('leaves an account with the same sub untouched', async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount({ firstName: 'Original' }))

    const result = await repository.createIfMissing({ ...existing, firstName: 'Replacement' })

    assert.equal(result, null)
    assert.deepEqual(await repository.findBySub(existing.sub), existing)
  })

  it('adds an account once when two instances add it at the same time', async () => {
    const keyPrefix = `test-${randomUUID()}:`
    const { repository: firstInstance } = createTestRepository(connect(keyPrefix))
    const { repository: secondInstance } = createTestRepository(connect(keyPrefix))
    const account = newAccount()

    const results = await Promise.all([
      firstInstance.createIfMissing(account),
      secondInstance.createIfMissing(account)
    ])

    const created = results.filter(Boolean)
    assert.equal(created.length, 1)
    assert.deepEqual(await firstInstance.findByEmail(account.email), created[0])
    assert.deepEqual(await secondInstance.findAll(), created)
  })
})

describe('account repository replaceBySub', () => {
  it('replaces the whole account, keeping its id and creation time, and moves its email and CRN', async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount({ profile: { obsolete: true } }))
    const replacement = { email: `replaced-${randomUUID()}@example.test`, crn: `crn-${randomUUID()}`, contactId: randomUUID() }

    const replaced = await repository.replaceBySub(existing.sub, replacement)

    assert.deepEqual(replaced, {
      ...replacement,
      sub: existing.sub,
      _id: existing._id,
      createdAt: existing.createdAt,
      updatedAt: replaced.updatedAt
    })
    assert.deepEqual(await repository.findBySub(existing.sub), replaced)
    assert.equal(await repository.findByEmail(existing.email), null)
    assert.equal(await repository.findByLoginIdentifier(existing.crn), null)
    assert.deepEqual(await repository.findByEmail(replacement.email), replaced)
    assert.deepEqual(await repository.findByLoginIdentifier(replacement.crn), replaced)
  })

  it('creates the account when the sub is free', async () => {
    const { repository } = createTestRepository()
    const account = newAccount()

    const created = await repository.replaceBySub(account.sub, account)

    assert.match(created._id, /^[0-9a-f]{24}$/)
    assert.equal(created.createdAt, created.updatedAt)
    assert.deepEqual(await repository.findByEmail(account.email), created)
  })

  it("refuses another account's email and leaves the account as it was", async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount())
    const other = await repository.create(newAccount())

    await assert.rejects(repository.replaceBySub(existing.sub, newAccount({ sub: existing.sub, email: other.email })), DuplicateAccountError)

    assert.deepEqual(await repository.findBySub(existing.sub), existing)
    assert.deepEqual(await repository.findByEmail(other.email), other)
  })
})

describe('account repository patchBySub', () => {
  it('changes only the given fields and moves the email', async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount())
    const changes = { email: `patched-${randomUUID()}@example.test`, firstName: 'Patched' }

    const patched = await repository.patchBySub(existing.sub, changes)

    assert.deepEqual(patched, { ...existing, ...changes, updatedAt: patched.updatedAt })
    assert.equal(await repository.findByEmail(existing.email), null)
    assert.deepEqual(await repository.findByEmail(changes.email), patched)
  })

  it('returns null for a sub with no account', async () => {
    const { repository } = createTestRepository()

    assert.equal(await repository.patchBySub(randomUUID(), { firstName: 'Missing' }), null)
  })

  it("refuses another account's email and leaves the account as it was", async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount())
    const other = await repository.create(newAccount())

    await assert.rejects(repository.patchBySub(existing.sub, { email: other.email }), DuplicateAccountError)

    assert.deepEqual(await repository.findBySub(existing.sub), existing)
  })
})

describe('account repository deleteBySub', () => {
  it('removes the account and frees its email for another account', async () => {
    const { repository } = createTestRepository()
    const existing = await repository.create(newAccount())

    assert.deepEqual(await repository.deleteBySub(existing.sub), existing)

    assert.equal(await repository.findBySub(existing.sub), null)
    assert.equal(await repository.findByLoginIdentifier(existing.crn), null)
    assert.deepEqual(await repository.findAll(), [])
    const reusing = await repository.create(newAccount({ email: existing.email }))
    assert.deepEqual(await repository.findByEmail(existing.email), reusing)
  })

  it('returns null for a sub with no account', async () => {
    const { repository } = createTestRepository()

    assert.equal(await repository.deleteBySub(randomUUID()), null)
  })
})

describe('account repository with two accounts sharing a CRN', () => {
  it('finds the other account by that CRN once one is deleted', async () => {
    const { repository } = createTestRepository()
    const crn = `shared-${randomUUID()}`
    const kept = await repository.create(newAccount({ crn }))
    const deleted = await repository.create(newAccount({ crn: crn.toUpperCase() }))

    await repository.deleteBySub(deleted.sub)

    assert.deepEqual(await repository.findByLoginIdentifier(crn), kept)
  })

  it('finds the other account by that CRN once one moves to another CRN', async () => {
    const { repository } = createTestRepository()
    const crn = `shared-${randomUUID()}`
    const kept = await repository.create(newAccount({ crn }))
    const moved = await repository.create(newAccount({ crn }))

    await repository.patchBySub(moved.sub, { crn: `moved-${randomUUID()}` })

    assert.deepEqual(await repository.findByLoginIdentifier(crn), kept)
  })
})

describe('account repository findAll', () => {
  it('returns every account, oldest first', async () => {
    const { repository } = createTestRepository()
    const first = await repository.create(newAccount())
    const second = await repository.create(newAccount())

    assert.deepEqual(await repository.findAll(), [first, second])
  })
})

describe('account repository cache', () => {
  it('answers a repeated lookup from its cache until the cache is cleared', async () => {
    const { repository, redis } = createTestRepository()
    const account = await repository.create(newAccount())
    assert.deepEqual(await repository.findBySub(account.sub), account)

    await redis.del(`account:${account.sub}`)

    assert.deepEqual(await repository.findBySub(account.sub), account)
    repository.clearCache()
    assert.equal(await repository.findBySub(account.sub), null)
  })

  it("sees another instance's change only once its own cache entry has gone", async () => {
    const keyPrefix = `test-${randomUUID()}:`
    const { repository: firstInstance } = createTestRepository(connect(keyPrefix))
    const { repository: secondInstance } = createTestRepository(connect(keyPrefix))
    const account = await firstInstance.create(newAccount({ firstName: 'Before' }))
    assert.equal((await secondInstance.findBySub(account.sub)).firstName, 'Before')

    await firstInstance.patchBySub(account.sub, { firstName: 'After' })

    assert.equal((await secondInstance.findBySub(account.sub)).firstName, 'Before')
    secondInstance.clearCache()
    assert.equal((await secondInstance.findBySub(account.sub)).firstName, 'After')
  })
})
