import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { isGuid } from '../../../src/common/guid.js'

describe('isGuid', () => {
  it('accepts a lowercase GUID', () => {
    assert.equal(isGuid('3fa85f64-5717-4562-b3fc-2c963f66afa6'), true)
  })

  it('accepts an uppercase GUID', () => {
    assert.equal(isGuid('3FA85F64-5717-4562-B3FC-2C963F66AFA6'), true)
  })

  it('refuses a GUID with text before it', () => {
    assert.equal(isGuid('x3fa85f64-5717-4562-b3fc-2c963f66afa6'), false)
  })

  it('refuses a GUID with text after it', () => {
    assert.equal(isGuid('3fa85f64-5717-4562-b3fc-2c963f66afa6x'), false)
  })

  it('refuses a GUID without hyphens', () => {
    assert.equal(isGuid('3fa85f6457174562b3fc2c963f66afa6'), false)
  })

  it('refuses a GUID holding a character that is not hexadecimal', () => {
    assert.equal(isGuid('3fa85f64-5717-4562-b3fc-2c963f66afag'), false)
  })

  it('refuses an empty string', () => {
    assert.equal(isGuid(''), false)
  })

  it('refuses a value that is not a string', () => {
    assert.equal(isGuid(undefined), false)
    assert.equal(isGuid(['3fa85f64-5717-4562-b3fc-2c963f66afa6']), false)
  })
})
