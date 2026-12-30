import * as oidc from 'oidc-provider'

import config from '../config/index.js'
import { buildJwks } from './jwks-setup.js'
import { filterDiscoveryMetadata } from './metadata.js'
import { RedisAdapter } from './redis-adapter.js'
import { renderView } from './render.js'
import { redirectUnregisteredRedirectUri } from './redirect-uri-validation.js'
import { requireIdTokenHintForPostLogoutRedirect } from './end-session-redirect-gate.js'
import { extractPolicy } from './policy.js'
import { OIDC_CLAIMS } from './claims.js'
import { buildAccountClaims } from './claim-factory.js'
import accountRepository from '../repositories/account-repository.js'
import authContextRepository from '../repositories/auth-context-repository.js'
import { registerEventLogging } from './event-logging.js'
import { logger } from '../logging/logger.js'
import { refreshTokenTtl } from './refresh-token-ttl.js'
import { isGuid } from '../common/guid.js'

if (config.oidc.usesDevelopmentCookieKey) {
  logger.warn('OIDC cookies: no OIDC_COOKIE_KEYS set - signing with the fixed development key')
}

export const providerConfiguration = {
  adapter: RedisAdapter,
  clients: config.oidc.clients,
  cookies: {
    keys: config.oidc.cookieKeys
  },
  clientDefaults: {
    grant_types: ['authorization_code', 'refresh_token']
  },
  clientAuthMethods: [
    'client_secret_post',
    'client_secret_basic'
  ],
  responseTypes: ['code'],
  pkce: {
    required: () => true
  },
  enabledJWA: {
    idTokenSigningAlgValues: ['RS256']
  },
  ttl: {
    Session: () => config.oidc.ttl.sessionSeconds,
    IdToken: () => config.oidc.ttl.idTokenSeconds,
    AccessToken: () => config.oidc.ttl.accessTokenSeconds,
    RefreshToken: (ctx, token) => refreshTokenTtl(token.totalLifetime(), config.oidc.ttl),
    Grant: () => config.oidc.ttl.refreshTokenSeconds,
    Interaction: () => 60 * 60
  },
  rotateRefreshToken: (ctx) => {
    const totalLifetime = ctx.oidc.entities.RefreshToken.totalLifetime()
    const absoluteMax = config.oidc.ttl.refreshTokenSeconds
    return totalLifetime < absoluteMax
  },
  scopes: ['openid', 'offline_access'],
  extraParams: {
    p: null,
    relationshipId: null,
    async serviceId (ctx, value) {
      if (!isGuid(value)) {
        throw new oidc.errors.CustomOIDCProviderError(
          'server_error',
          'ServiceId is invalid: The ServiceId must not be null or empty.\r\nThe ServiceId must be a valid GUID.'
        )
      }
    }
  },
  claims: {
    openid: OIDC_CLAIMS
  },
  subjectTypes: [
    'pairwise'
  ],
  features: {
    dPoP: { enabled: false },
    pushedAuthorizationRequests: { enabled: false },
    userinfo: { enabled: false },
    devInteractions: { enabled: false },
    rpInitiatedLogout: {
      enabled: true,
      logoutSource: async (ctx, form) => {
        const formWithLogout = form.replace('</form>', '<input type="hidden" name="logout" value="yes"/></form>')
        ctx.body = `<!DOCTYPE html><html><head><title>Signing out</title></head><body>${formWithLogout}<script>document.forms[0].submit()</script></body></html>`
      },
      postLogoutSuccessSource: async (ctx) => {
        ctx.body = renderView('interaction/logout-success', { pageTitle: 'Sign-out Success' })
      }
    }
  },
  pairwiseIdentifier: async (ctx, accountId) => accountId,
  interactions: {
    url (ctx, interaction) {
      return `/auth/interaction/${interaction.uid}`
    }
  },
  findAccount: async (ctx, id, token) => {
    const account = await accountRepository.findBySub(id)
    if (!account) {
      return undefined
    }

    return {
      accountId: account.sub,
      async claims () {
        const context = token ? await authContextRepository.findByGrantId(token.grantId) : {}
        return buildAccountClaims(account, context ?? {})
      }
    }
  },
  jwks: await buildJwks(config.oidc.signingKey)
}

const provider = new oidc.Provider(config.oidc.issuer, providerConfiguration)
provider.proxy = true

const oidcLogger = logger.child({}, { level: config.log.oidcLevel })
registerEventLogging(provider, oidcLogger)

provider.use(extractPolicy)
provider.use(redirectUnregisteredRedirectUri((id) => provider.Client.find(id)))
provider.use(requireIdTokenHintForPostLogoutRedirect)
provider.use(filterDiscoveryMetadata)

export default provider
