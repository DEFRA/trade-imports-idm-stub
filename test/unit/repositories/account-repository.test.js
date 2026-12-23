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

describe('account repository with two accounts sharing a CRN', () => {
  const lowerSub = '00000000-0000-4000-8000-000000000000'
  const higherSub = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
  const creationOrders = [
    { firstCreated: 'higher', subsInCreationOrder: [higherSub, lowerSub] },
    { firstCreated: 'lower', subsInCreationOrder: [lowerSub, higherSub] }
  ]

  for (const { firstCreated, subsInCreationOrder } of creationOrders) {
    it(`finds the account with the lower sub by that CRN in any case, when the ${firstCreated} sub was created first`, async () => {
      const repository = createAccountRepository()
      const crn = `shared-${randomUUID()}`
      const [first, second] = subsInCreationOrder
      const created = [
        await repository.create(newAccount({ sub: first, crn })),
        await repository.create(newAccount({ sub: second, crn: crn.toUpperCase() }))
      ]

      assert.deepEqual(await repository.findByLoginIdentifier(crn), created.find(({ sub }) => sub === lowerSub))
    })
  }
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
