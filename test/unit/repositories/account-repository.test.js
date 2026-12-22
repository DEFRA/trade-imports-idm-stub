import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'node:test'

import { createAccountRepository, DuplicateAccountError } from '../../../src/repositories/account-repository.js'
import { newAccount } from '../../support/accounts.js'

describe('account repository create', () => {
  it('stores the account with an id and server timestamps', async () => {
    const repository = createAccountRepository()
    const account = newAccount()

    const created = await repository.create(account)

    assert.match(created._id, /^[0-9a-f]{24}$/)
    assert.equal(new Date(created.createdAt).toISOString(), created.createdAt)
    assert.equal(created.updatedAt, created.createdAt)
    assert.deepEqual(created, { ...account, _id: created._id, createdAt: created.createdAt, updatedAt: created.updatedAt })
    assert.deepEqual(await repository.findBySub(account.sub), created)
  })

  it('finds an account by email or CRN whatever their case', async () => {
    const repository = createAccountRepository()
    const created = await repository.create(newAccount())

    assert.deepEqual(await repository.findByEmail(created.email.toUpperCase()), created)
    assert.deepEqual(await repository.findByLoginIdentifier(created.email.toUpperCase()), created)
    assert.deepEqual(await repository.findByLoginIdentifier(created.crn.toUpperCase()), created)
  })

  it('finds no account for a login identifier that is not a string', async () => {
    const repository = createAccountRepository()

    assert.equal(await repository.findByLoginIdentifier(['a@example.test', 'b@example.test']), null)
  })

  it('refuses a second account with the same sub', async () => {
    const repository = createAccountRepository()
    const existing = await repository.create(newAccount())

    await assert.rejects(repository.create(newAccount({ sub: existing.sub })), DuplicateAccountError)
    assert.deepEqual(await repository.findBySub(existing.sub), existing)
  })

  it('refuses a second account with the same email in another case, storing nothing for it', async () => {
    const repository = createAccountRepository()
    const existing = await repository.create(newAccount())
    const duplicate = newAccount({ email: existing.email.toUpperCase() })

    await assert.rejects(repository.create(duplicate), DuplicateAccountError)

    assert.equal(await repository.findBySub(duplicate.sub), null)
    assert.deepEqual(await repository.findByEmail(existing.email), existing)
  })

  it('leaves the email of a create refused for a taken contactId free for another account', async () => {
    const repository = createAccountRepository()
    const existing = await repository.create(newAccount())
    const refused = newAccount({ contactId: existing.contactId })

    await assert.rejects(repository.create(refused), DuplicateAccountError)

    const created = await repository.create({ ...refused, contactId: randomUUID() })
    assert.deepEqual(await repository.findByEmail(refused.email), created)
  })
})

describe('account repository replaceBySub', () => {
  it('replaces the whole account, keeping its id and creation time, and moves its email and CRN', async () => {
    const repository = createAccountRepository()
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
    const repository = createAccountRepository()
    const account = newAccount()

    const created = await repository.replaceBySub(account.sub, account)

    assert.match(created._id, /^[0-9a-f]{24}$/)
    assert.equal(created.createdAt, created.updatedAt)
    assert.deepEqual(await repository.findByEmail(account.email), created)
  })

  it("refuses another account's email and leaves the account as it was", async () => {
    const repository = createAccountRepository()
    const existing = await repository.create(newAccount())
    const other = await repository.create(newAccount())

    await assert.rejects(repository.replaceBySub(existing.sub, newAccount({ sub: existing.sub, email: other.email })), DuplicateAccountError)

    assert.deepEqual(await repository.findBySub(existing.sub), existing)
    assert.deepEqual(await repository.findByEmail(other.email), other)
  })
})

describe('account repository patchBySub', () => {
  it('changes only the given fields and moves the email', async () => {
    const repository = createAccountRepository()
    const existing = await repository.create(newAccount())
    const changes = { email: `patched-${randomUUID()}@example.test`, firstName: 'Patched' }

    const patched = await repository.patchBySub(existing.sub, changes)

    assert.deepEqual(patched, { ...existing, ...changes, updatedAt: patched.updatedAt })
    assert.equal(await repository.findByEmail(existing.email), null)
    assert.deepEqual(await repository.findByEmail(changes.email), patched)
  })

  it('returns null for a sub with no account', async () => {
    const repository = createAccountRepository()

    assert.equal(await repository.patchBySub(randomUUID(), { firstName: 'Missing' }), null)
  })

  it("refuses another account's email and leaves the account as it was", async () => {
    const repository = createAccountRepository()
    const existing = await repository.create(newAccount())
    const other = await repository.create(newAccount())

    await assert.rejects(repository.patchBySub(existing.sub, { email: other.email }), DuplicateAccountError)

    assert.deepEqual(await repository.findBySub(existing.sub), existing)
  })
})

describe('account repository deleteBySub', () => {
  it('removes the account and frees its email for another account', async () => {
    const repository = createAccountRepository()
    const existing = await repository.create(newAccount())

    assert.deepEqual(await repository.deleteBySub(existing.sub), existing)

    assert.equal(await repository.findBySub(existing.sub), null)
    assert.equal(await repository.findByLoginIdentifier(existing.crn), null)
    assert.deepEqual(await repository.findAll(), [])
    const reusing = await repository.create(newAccount({ email: existing.email }))
    assert.deepEqual(await repository.findByEmail(existing.email), reusing)
  })

  it('returns null for a sub with no account', async () => {
    const repository = createAccountRepository()

    assert.equal(await repository.deleteBySub(randomUUID()), null)
  })
})

describe('account repository with two accounts sharing a CRN', () => {
  it('finds the account with the lower sub by that CRN in any case, whichever was created first', async () => {
    const repository = createAccountRepository()
    const crn = `shared-${randomUUID()}`
    await repository.create(newAccount({ sub: 'ffffffff-ffff-4fff-8fff-ffffffffffff', crn }))
    const lowerSub = await repository.create(newAccount({ sub: '00000000-0000-4000-8000-000000000000', crn: crn.toUpperCase() }))

    assert.deepEqual(await repository.findByLoginIdentifier(crn), lowerSub)
  })

  it('finds the other account by that CRN once one is deleted', async () => {
    const repository = createAccountRepository()
    const crn = `shared-${randomUUID()}`
    const kept = await repository.create(newAccount({ crn }))
    const deleted = await repository.create(newAccount({ crn: crn.toUpperCase() }))

    await repository.deleteBySub(deleted.sub)

    assert.deepEqual(await repository.findByLoginIdentifier(crn), kept)
  })

  it('finds the other account by that CRN once one moves to another CRN', async () => {
    const repository = createAccountRepository()
    const crn = `shared-${randomUUID()}`
    const kept = await repository.create(newAccount({ crn }))
    const moved = await repository.create(newAccount({ crn }))

    await repository.patchBySub(moved.sub, { crn: `moved-${randomUUID()}` })

    assert.deepEqual(await repository.findByLoginIdentifier(crn), kept)
  })
})

describe('account repository findAll', () => {
  it('returns every account, oldest first', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T00:00:00.000Z') })
    const repository = createAccountRepository()
    const first = await repository.create(newAccount({ sub: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }))
    t.mock.timers.tick(1000)
    const second = await repository.create(newAccount({ sub: '00000000-0000-4000-8000-000000000000' }))

    assert.deepEqual(await repository.findAll(), [first, second])
  })
})
