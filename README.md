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

- MongoDB is replaced. Each instance holds the accounts in memory, behind the
  same repository functions, and loads them at start-up from the seed file
  (see [Accounts](#accounts)). Redis, which is what CDP gives a frontend
  service, holds what instances share: oidc-provider's interactions,
  sessions, grants, codes and tokens, through a Redis adapter
  (`src/oidc/redis-adapter.js`) that expires them through Redis expiry, and
  the auth contexts. The Cosmos DB and index code is gone.
- Two accounts may share a CRN: signing in with it finds the one with the
  lowest sub.
- A duplicate account is signalled by `DuplicateAccountError`, which the seed
  loader recognises by type, not by MongoDB's error number 11000.
- The Admin API answers `GET` only: accounts come only from the seed file.
  Upstream's `POST`, `PUT`, `PATCH` and `DELETE` account routes, and the
  repository functions only they use, are not kept.
- The image always carries the seed file, `data/accounts.json`, and
  `SEED_FILE_PATH` defaults to it. The stub refuses to start, logging the
  file's path and the reason, when the seed file cannot be read, is not a
  JSON array, holds an item that is not an account with a sub, or holds two
  accounts sharing a sub, email, contactId or uniqueReference. An unreadable file is named as the file, not as
  `SEED_FILE_PATH`.
- Upstream's account upload script is not kept: no account is written to
  Redis.
- Against a Redis cluster the stub refuses to start without `SIGNING_KEY` and
  `OIDC_COOKIE_KEYS` (see [Running more than one instance](#running-more-than-one-instance)).
- An `OIDC_CLIENTS` that is not a JSON array, or a token or session lifetime that is not a
  positive whole number, stops start-up with the setting named. Upstream
  starts with no clients, or passes the value to oidc-provider.
- `DELETE /cache/auth-context` needs the Admin API key, as the `GET` account
  routes do. Each clear is logged, and so is each Admin API call refused for a
  missing or wrong key. Upstream's account cache and `DELETE /cache/accounts`
  are not kept.
- In production the logs are ECS, as CDP's Node template writes them, with
  `trace.id` from the `x-cdp-request-id` header on every line. Query strings
  (which carry `id_token_hint` on sign-out) are redacted, `/health`,
  `/health/live` and `/health/ready` write no access line, and oidc-provider
  event lines carry the event in the message rather than in fields of their
  own.
- `/health/ready` answers 503 without the Redis error text, which stays in the
  log.
- The page at `/` says what the stub is, in place of upstream's starter text
  and its button to nowhere.
- `scripts/test-oidc-auth-code-flow.js` stops with exit code 1 when the state
  that comes back differs from the one sent. Upstream prints the mismatch and
  reports success.
- oidc-provider's cookie keys come from `OIDC_COOKIE_KEYS`. Upstream sets none,
  so its cookies are unsigned.
- `GET /health` answers for CDP, and the image's health check exits. Upstream's
  health check runs a Node one-liner that never closes its connection.
- The Dockerfile follows the template's (`defradigital/node`, a `production`
  target, port 3000, `curl` for CDP). Upstream's `INCLUDE_DEV_DATA` build
  argument is not kept: every image carries `data/accounts.json` as its seed
  file, and no other. `compose.yml` runs Redis and the stub, with
  `data/accounts.development.json` mounted as its seed file.
- The Redis adapter and auth context tests run against Redis in a container.
  The account repository and seed tests need no Redis. The integration tests start two instances themselves rather than using Docker
  Compose. Each sign-in step (the authorization URL, the sign-in page, the
  login, the code exchange and the refresh) lives in
  `test/integration/support/oidc-client.js`, which the auth code flow test
  and the two-instance test both call.
- Prettier is not used: upstream's `neostandard` ESLint rules format the code,
  and `npm run lint:fix` applies them.
- `public/assets` is not committed. `npm run build` makes it from
  `govuk-frontend` and `src/assets/sass`, and the image runs the build.

### Re-copying from upstream

`src/`, `data/`, `scripts/`, `test/` and `requests/` keep upstream's layout,
so a newer upstream commit can be copied over them and the changes above
reapplied:

1. Clone upstream and check out the new commit.
2. Diff its `src/`, `test/`, `data/`, `scripts/` and `requests/` against
   `bd74cc0`'s, and apply that diff here.
3. Update the commit named in this section.

## Running it

You need Node.js 26 (`nvm use`) and Docker.

The whole thing in Docker, with Redis and the development accounts from
[`data/accounts.development.json`](data/accounts.development.json):

```sh
docker compose up --build
```

From source, against the compose file's Redis, with the development
accounts:

```sh
npm ci
npm run build
docker compose up -d redis
ADMIN_API_KEY=local-development-admin-key \
SEED_FILE_PATH=data/accounts.development.json \
OIDC_CLIENTS='[{"client_id":"foo","client_secret":"bar","redirect_uris":["http://localhost:3001/cb"]}]' \
npm run dev
```

Leave `SEED_FILE_PATH` out to load the seed file the image carries,
`data/accounts.json`, instead.

Either way the stub answers on `http://localhost:3000`, with discovery at
`/b2c_1a_signupsignin/.well-known/openid-configuration`. Settings can also go
in a `.env` file, which `npm run dev` reads.

The authorization and token endpoints also take the policy as a query
parameter, as `/oidc/auth?p=b2c_1a_signupsignin` and
`/oidc/token?p=b2c_1a_signupsignin`, while discovery is served only at the
`OIDC_METADATA_PATH` path. Sign-out returns to `post_logout_redirect_uri` only
when the request carries `id_token_hint`, as Defra CIDM's Azure AD B2C does.
Without it the stub shows its own sign-out success page, and the session still
ends.

## Accounts

Each instance holds its accounts in memory. At start-up, before it connects to
Redis, it loads them from the seed file at `SEED_FILE_PATH`, which defaults to
[`data/accounts.json`](data/accounts.json). That file is in every image, so
the workspace stack and CDP dev and test sign in as the same people, and the
accounts are back after every restart. No account is stored in Redis.

To add an account, or change one, edit `data/accounts.json` in a pull request
to this repo. Anyone may raise one, and it is reviewed as any other change.
The stub refuses to start on a seed file holding two accounts that share a
sub, email, contactId or uniqueReference, so a clash fails the branch's
tests.

The seed file holds the users of trade-imports-ins-frontend's IDM contract
tests, the `ins-contract.*@example.test` accounts, after Luke Skywalker. The
contract tests write no account: they sign these users in and compare their
tokens with the claims they expect. Changing one of these accounts means
changing those expectations, in `contract/idm/stub-users.test-support.js`
in trade-imports-ins-frontend, on a branch of the same name.

[`data/accounts.development.json`](data/accounts.development.json) holds the
accounts the tests and `compose.yml` use. It is not in the image.

### Settings this copy adds

Upstream's settings (`PUBLIC_URL`, `OIDC_CLIENTS`, `ADMIN_API_KEY`,
`SIGNING_KEY`, the lifetimes, caches and logging) mean what they mean
upstream; see its README. What this copy checks on top is in the list above:
`SIGNING_KEY` is required against a Redis cluster, and a malformed
`OIDC_CLIENTS` or lifetime stops start-up. Its `MONGO_*`, `ACCOUNT_CACHE_MAX_ENTRIES`
and `ACCOUNT_CACHE_TTL_MS` settings are gone.

These upstream settings can normally stay unset:

| Setting | Default | Why it can stay unset |
|---|---|---|
| `SESSION_TTL_SECONDS`, `ID_TOKEN_TTL_SECONDS`, `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_ROLLING_TTL_SECONDS` | 1800, 1200, 1200, 86400 and 86400 seconds | The defaults match the session and token lifetimes of the real Defra CIDM Azure AD B2C policy. As in B2C, every refresh issues a new refresh token, each lasting `REFRESH_TOKEN_ROLLING_TTL_SECONDS`, until `REFRESH_TOKEN_TTL_SECONDS` has passed since sign-in. A grant lasts `REFRESH_TOKEN_TTL_SECONDS` too, so it outlives every refresh token on it |
| `OIDC_METADATA_PATH` | `/{policyId}/.well-known/openid-configuration` | The discovery document path. A `{policyId}` placeholder takes the policy as a path segment. A path without it is served as it stands and takes the policy from `?p=` instead |
| `SEED_FILE_PATH` | `data/accounts.json` in the repo or image | The JSON array of accounts loaded at start-up (see [Accounts](#accounts)). Upstream has no default; this copy defaults to the seed file every image carries |

These are new:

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
  coverage to `coverage/lcov.info` for Sonar. The Redis adapter and the auth
  context repository run against a real Redis that
  [Testcontainers](https://node.testcontainers.org/) starts, so Redis expiry,
  `SET NX` and consumption are what is tested, not a stand-in for them. The
  account repository needs no Redis.
- `npm run test:integration:local`: starts a Redis and two stub instances on
  ports 3300 and 3301 that share it, one signing key and one cookie key, then
  runs upstream's HTTP tests against the first. `multi-instance.test.js` moves
  a sign-in between the two at every request and checks the tokens against
  each instance's JWKS.

Both start Redis from the image named in
`test/test-helpers/containers/redis.Dockerfile`, the tag the workspace stack
runs. Dependabot moves it there, and `tim deps check` fails when it differs
from the stack's.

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

Each instance holds its own accounts, loaded from the same seed file. The
Admin API reads them; nothing changes them while the stub runs.

Each instance also keeps a short-lived, in-process cache of auth contexts.
`DELETE /cache/auth-context`, sent with the Admin API key in the `api-key`
header, clears the cache of the one instance that answers.

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3
