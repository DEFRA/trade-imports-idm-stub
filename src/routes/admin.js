/**
 * Account management routes
 */

import config from '../config/index.js'
import { getAccountBySub, listAccounts } from '../handlers/admin.js'
import { requireAdminApiKey } from '../admin/auth.js'

export const adminRoute = (method, path, handler) => ({
  method,
  path,
  options: { pre: [{ method: requireAdminApiKey(config.adminApiKey) }] },
  handler
})

export default [
  adminRoute('GET', '/admin/accounts', listAccounts),
  adminRoute('GET', '/admin/accounts/{sub}', getAccountBySub)
]
