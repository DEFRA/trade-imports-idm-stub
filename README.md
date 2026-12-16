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

### Re-copying from upstream

`src/`, `data/`, `scripts/`, `test/`, `public/` and `requests/` keep
upstream's layout, so a newer upstream commit can be copied over them and the
changes above reapplied:

1. Clone upstream and check out the new commit.
2. Diff its `src/`, `test/`, `data/` and `scripts/` against `bd74cc0`'s, and
   apply that diff here.
3. Update the commit named in this section.

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3
