# trade-imports-idm-stub

[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-idm-stub&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-idm-stub)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-idm-stub&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-idm-stub)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-idm-stub&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-idm-stub)

A stub of Defra Customer Identity (IDM, also called CIDM), the Azure AD B2C
sign-in service. It serves the OpenID Connect endpoints, the sign-in page and
the token claims IDM does, so the trade imports services can sign users in
without a live IDM. It is not an identity provider and must not be used in
place of real security controls.

## Where it came from

This is a copy of the IDM team's stub,
[DEFRA/customer-identity-performance-stub](https://github.com/DEFRA/customer-identity-performance-stub),
at commit
[`bd74cc0`](https://github.com/DEFRA/customer-identity-performance-stub/tree/bd74cc0dc333f4c5806fcd05dedd41a59fe488a3)
on its `develop` branch, under the Open Government Licence. The repo itself
was made from CDP's Node.js Frontend template.

For what the stub does (its endpoints, account model, claims, policies and
Admin API), read the upstream README at that commit. This README covers only
what differs.

### What this copy changes

- The template's GitHub workflows, Sonar settings, Dockerfile shape and
  licence are kept. The template's app code is not.
- The upstream Docker Compose files, GitHub workflow, agent instructions and
  changelog are not copied.

- MongoDB is replaced by Redis, which is what CDP gives a frontend service.
  oidc-provider's sessions, grants, codes and tokens go through a Redis
  adapter (`src/oidc/redis-adapter.js`) and expire through Redis expiry.
  Accounts and auth contexts are in Redis behind the same repository
  functions, so the handlers and the Admin API are unchanged. The Cosmos DB
  and index code is gone.
- The seed file adds an account only when no account has its sub, so
  instances starting together add each account once.
- oidc-provider's cookie keys come from `OIDC_COOKIE_KEYS`. Upstream sets none,
  so its cookies are unsigned.

### Re-copying from upstream

`src/`, `data/`, `scripts/`, `test/`, `public/` and `requests/` keep
upstream's layout, so a newer upstream commit can be copied over them and the
changes above reapplied:

1. Clone upstream and check out the new commit.
2. Diff its `src/`, `test/`, `data/` and `scripts/` against `bd74cc0`'s, and
   apply that diff here.
3. Update the commit named in this section.

## Running more than one instance

Every instance must hold the same signing key and cookie keys, and share one
Redis. In CDP, set these as secrets in the portal:

| Setting | What it holds |
|---|---|
| `SIGNING_KEY` | The RSA private key that signs tokens, as a Base64-encoded PKCS#8 PEM. Without it each instance signs with its own key, made at start-up, and a token one instance issued fails against the other's JWKS. Required in CDP |
| `OIDC_COOKIE_KEYS` | Comma-separated secrets that sign oidc-provider's cookies. The first signs; all of them verify, so a new key goes first and an old one stays until its cookies expire. Required when `NODE_ENV` is `production`; elsewhere a fixed development key is used |

To make a signing key:

```sh
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 | base64 | tr -d '\n'
```

Each instance keeps a short-lived, in-process cache of accounts
(`ACCOUNT_CACHE_TTL_MS`, 30 seconds by default) and of auth contexts. An Admin
API change reaches the other instances only when their cache entries expire.
`DELETE /cache/accounts` and `DELETE /cache/auth-context` clear the cache of
the one instance that answers. This does not matter while accounts come only
from the seed file.

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3
