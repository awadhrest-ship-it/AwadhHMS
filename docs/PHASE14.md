# Phase 14 reference

The complete Phase 14 documentation (modules, routes, models, permissions, workflows, financial / inventory integration, notifications, approvals, migrations, operational defaults, tests, limitations) is the **Phase 14** section of the main `README.md`.

## Setup (existing install)
1. `npm run install:all`
2. Start the API (`npm run dev:server`): migrations run automatically (new permissions on default roles, new roles, Laundry stock department, starter catalogues with zero prices).
3. Enter hotel data: venues & packages (Banquet), laundry prices (Laundry → Services & prices), transport rates, patrol routes, visitor policy etc. under each module's Settings.
4. Optional demo logins: `npm run seed:phase14` (password `Awadh@123`: banquet@ / security@ / guard@ / laundry@ / driver@awadhpalace.test).

## Verify
`MONGO_URI=mongodb://127.0.0.1:27017/awadh_test npm run test:server` (needs a real MongoDB; the database name must contain `test`), `npm run test:ui`, `npm run build`.
