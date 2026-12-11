# Wet streets migration test

Runs `supabase/migrations/20261211090000_wet_streets.sql` against a plain
PostgreSQL 16 with small stand-ins for Supabase (`auth.users`, `auth.uid()`,
the `anon` and `authenticated` roles, the ward lookup and the admin check),
then checks every rule in the design as different users.

```bash
createdb wet_test
psql -d wet_test -f supabase/tests/wet_streets/00_supabase_stubs.sql
psql -d wet_test -f supabase/migrations/20261211090000_wet_streets.sql
psql -d wet_test -f supabase/tests/wet_streets/10_tests.sql
```

The last query prints one PASS or FAIL line per check and a total. On
11 December 2026: 42 passed, 0 failed. Never run these files against the
live project: the stubs create tables and roles.
