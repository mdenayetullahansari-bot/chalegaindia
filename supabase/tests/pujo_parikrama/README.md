# Pujo Parikrama migration test

Runs `supabase/migrations/20261211120000_pujo_parikrama.sql` against a plain
PostgreSQL 16 (with pgcrypto) and small stand-ins for Supabase (`auth.users`,
`auth.uid()`, the `anon` and `authenticated` roles, `profiles`, the points
ledger, the ward lookup and the admin check), then checks every rule in the
design as different users. The test moves the check-in dates to today the
way an admin would for the dry run.

```bash
createdb parikrama_test
psql -d parikrama_test -f supabase/tests/pujo_parikrama/00_supabase_stubs.sql
psql -d parikrama_test -f supabase/migrations/20261211120000_pujo_parikrama.sql
psql -d parikrama_test -f supabase/tests/pujo_parikrama/10_tests.sql
```

On 11 December 2026: 40 passed, 0 failed. It also applies after the wet
streets migration (they share `chalega_distance_m`). Never run these files
against the live project: the stubs create tables and roles.
