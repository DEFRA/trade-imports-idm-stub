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
- `GET /health` answers for CDP, and the image's health check exits. Upstream's
  health check runs a Node one-liner that never closes its connection.
- The Dockerfile follows the template's (`defradigital/node`, a `production`
  target, port 3000, `curl` for CDP), keeping upstream's `INCLUDE_DEV_DATA`
  build argument. `compose.yml` runs Redis and the stub.
- Tests that faked MongoDB run against Redis in a container, and the
  integration tests start two instances themselves rather than using Docker
  Compose. The sign-in helpers in `test/integration/auth-code-flow.test.js`
  moved to `test/integration/support/oidc-client.js` so the two-instance test
  shares them.
- Prettier is not used: upstream's `neostandard` ESLint rules format the code,
  and `npm run lint:fix` applies them.
- `public/assets` is not committed. `npm run build` makes it from
  `govuk-frontend` and `src/assets/sass`, and the image runs the build.

### Re-copying from upstream

`src/`, `data/`, `scripts/`, `test/` and `requests/` keep upstream's layout,
so a newer upstream commit can be copied over them and the changes above
reapplied:

1. Clone upstream and check out the new commit.
2. Diff its `src/`, `test/`, `data/` and `scripts/` against `bd74cc0`'s, and
   apply that diff here.
3. Update the commit named in this section.

## Running it

You need Node.js 24 (`nvm use`) and Docker.

The whole thing in Docker, with Redis and the development accounts from
[`data/accounts.development.json`](data/accounts.development.json):

```sh
docker compose up --build
```

From source, against the compose file's Redis:

```sh
npm ci
npm run build
docker compose up -d redis
ADMIN_API_KEY=local-development-admin-key \
SEED_FILE_PATH=data/accounts.development.json \
OIDC_CLIENTS='[{"client_id":"foo","client_secret":"bar","redirect_uris":["http://localhost:3001/cb"]}]' \
npm run dev
```

Either way the stub answers on `http://localhost:3000`, with discovery at
`/b2c_1a_signupsignin/.well-known/openid-configuration`. Settings can also go
in a `.env` file, which `npm run dev` reads.

### Uploading accounts

`npm run upload:accounts` writes the accounts in
`data/accounts.development.json`, or in a file named as its argument, to the
Redis that the `REDIS_*` settings (or `.env`) point at. Unlike the seed file,
it overwrites an account that has the same sub. It is for trying out seed data
locally, not for seeding a deployed stub.

```sh
npm run upload:accounts -- path/to/accounts.json --wipe
```

`--wipe` deletes every account first. If an account cannot be written, because
another account holds its email, contactId or uniqueReference, the script stops
and says which account failed and how many it had written.

### Settings this copy adds

Upstream's settings (`PUBLIC_URL`, `OIDC_CLIENTS`, `ADMIN_API_KEY`,
`SIGNING_KEY`, the lifetimes, caches and logging) are unchanged; see its
README. Its `MONGO_*` settings are gone. These are new:

| Setting | Default | What it does |
|---|---|---|
| `REDIS_HOST` | `127.0.0.1` | Redis host. CDP sets it |
| `REDIS_PORT` | `6379` | Redis port |
| `REDIS_USERNAME`, `REDIS_PASSWORD` | none | Redis credentials. CDP sets them |
| `REDIS_KEY_PREFIX` | `trade-imports-idm-stub:` | Prefix on every key. CDP gives each service its own |
| `USE_SINGLE_INSTANCE_CACHE` | `true`, or `false` when `NODE_ENV` is `production` | One Redis instead of a cluster. Set `true` locally when running the production image |
| `REDIS_TLS` | `false`, or `true` when `NODE_ENV` is `production` | Connect to Redis over TLS |
| `OIDC_COOKIE_KEYS` | a fixed development key | See below |

### In CDP

CDP checks `GET /health`, which answers 200 while the process runs.
`/health/live` and `/health/ready` are kept; `/health/ready` answers 503 when
Redis does not. The image's `HEALTHCHECK` calls `/health/ready` with `curl`
and gives up after 4 seconds.

The stub makes no outbound calls of its own, so it does not use the
template's outbound proxy or CA trust store set-up.

## Tests

```sh
npm run lint
npm test
```

`npm test` needs Docker. It runs:

- `npm run test:unit`: upstream's unit tests with Node's test runner, writing
  coverage to `coverage/lcov.info` for Sonar. The Redis adapter and the
  repositories run against a real Redis that
  [Testcontainers](https://node.testcontainers.org/) starts, so Redis expiry,
  `SET NX` and consumption are what is tested, not a stand-in for them.
- `npm run test:integration:local`: starts a Redis and two stub instances on
  ports 3300 and 3301 that share it, one signing key and one cookie key, then
  runs upstream's HTTP tests against the first. `multi-instance.test.js` moves
  a sign-in between the two at every request and checks the tokens against
  each instance's JWKS.

`npm run test:integration` runs the HTTP tests against a stub you have already
started, at `TEST_BASE_URL` (and `TEST_SECOND_BASE_URL` for the two-instance
test, which is skipped without it).

## Running more than one instance

Every instance must hold the same signing key and cookie keys, and share one
Redis. Every Redis command the stub sends names one key, so it works against a
Redis cluster as well as a single instance. Against a Redis cluster (`USE_SINGLE_INSTANCE_CACHE` is `false`, as in
CDP), the stub refuses to start unless both `SIGNING_KEY` and
`OIDC_COOKIE_KEYS` are set. Against a single Redis (`compose.yml`, the
workspace stack, the tests), either can be left unset: the stub then signs
tokens with a key of its own, made at start-up, and cookies with a fixed
development key. In CDP, set both as secrets in the portal:

| Setting | What it holds |
|---|---|
| `SIGNING_KEY` | The RSA private key that signs tokens, as a Base64-encoded PKCS#8 PEM. Without a shared one, a token one instance issued fails against another's JWKS |
| `OIDC_COOKIE_KEYS` | Comma-separated secrets that sign oidc-provider's cookies. The first signs; all of them verify, so a new key goes first and an old one stays until its cookies expire |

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
