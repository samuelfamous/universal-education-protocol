# OmniEd — Institutional Deployment Runbook

## 1. Prerequisites
- Node.js `22.x` (`package.json` engines verified via `npm run verify:deployment`).
- Dedicated data directory (`0700`) and separate backup directory (`UEP_BACKUP_DIR` must not be co-located with `DATABASE_PATH`).
- HTTPS OIDC Identity Provider issuer URL and trusted JWKS configuration.
- Variable and command names follow `docs/acceptance/PHASE-42-NUMBERING-AND-COMMANDS.md` (`DATABASE_PATH`, not `UEP_DATABASE_PATH`; `release:drill`, not `recovery:exercise`).

## 2. Clean Installation & Verification
```sh
npm ci --omit=dev
npm run verify:deployment
npm run smoke:test
```

## 3. Production Startup
```sh
NODE_ENV=production HOST=127.0.0.1 PORT=3000 DATABASE_PATH=/var/lib/omnied/uep.sqlite UEP_BACKUP_DIR=/var/backups/omnied OIDC_ISSUER=https://sso.institution.edu OIDC_AUDIENCE=omnied-institutional-api OIDC_JWKS_URI=https://sso.institution.edu/.well-known/jwks.json OIDC_ALGORITHMS=RS256,ES256,EdDSA npm start
```

## 4. Backup, Restore & Health Operations
- **Liveness:** `GET /health/live`
- **Readiness:** `GET /health/ready` (redacts secrets/credentials; fails closed on critical degradation)
- **Assured Backup:** `npm run backup:sqlite`
- **Backup Verification:** `npm run backup:verify`
- **Recovery Drill:** `npm run release:drill`
