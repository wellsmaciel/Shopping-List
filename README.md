# Shopping List

Create a **Shopping List** and use **Share** to send its link. Anyone with the link can view and edit that list without an account. The list refreshes every five seconds while visible, and the home page reopens the last list used in that browser. **Recent Lists** shows the last five lists that browser opened, so you can go back to them. Forgetting one only removes it from the browser, not from the server.

Add **Items** (a name, a **Quantity** and a **Unit**), tick them **In Cart** while you shop (In Cart Items sink to the bottom and the state is saved), edit or delete them, use **Clear In Cart** to remove every In Cart Item at once, or use **Clear List** to remove everything after a confirmation. After a delete or a clear, **Undo** brings the Items back for a few seconds. An empty list shows a short how-to, and the **?** button reopens it at any time.

The **Interface Language** picker switches the app's own text between English, Irish (Gaeilge), Brazilian Portuguese and Spanish, and keeps what you typed. On the first visit the app follows the browser's language. The theme and language are remembered per browser.

Open the how-to guide with **?** to see how to install the app. The guide shows an **Install** button when the browser offers one, or **Add to Home Screen** instructions on iPhone and iPad. Once installed, the app opens in its own window. It has no offline mode.

Stack: Node 24, Express 5, Knex (SQLite in development, Postgres in production), plain HTML/CSS/JS.

Live app: https://shopping-list-production-6a17.up.railway.app

## Local setup

```bash
npm install
npm run migrate   # creates db/dev.sqlite3
npm run seed      # optional separate Shopping List with sample Items
npm start         # http://localhost:3000
```

Requires Node 24 or newer. To view the sample Items, open the `/l/<key>` path printed by `npm run seed` on your local server. Each run creates a separate Shopping List.

## Scripts

| Script | What it does |
| --- | --- |
| `npm start` | Starts the server (`node ./bin/www`) on `PORT` (default 3000) |
| `npm run dev` | Same, restarting on file changes (`node --watch`) |
| `npm run migrate` | Applies database migrations (`knex migrate:latest`) |
| `npm run seed` | Creates a Shopping List with sample Items and prints its link path (`knex seed:run`) |
| `npm test` | API and language-file tests (Vitest + supertest) |
| `npm run test:e2e` | Browser tests (Playwright, Chromium) |

## Environment variables

| Variable | Used for | Default |
| --- | --- | --- |
| `NODE_ENV` | `development` (SQLite file), `test` (in-memory SQLite or Postgres), `production` (Postgres). Knex and the app both pick their database from it. | `development` |
| `PORT` | Port the server listens on | `3000` |
| `DATABASE_URL` | Postgres connection string. Required when `NODE_ENV=production`; the app refuses to start without it. | none |
| `DATABASE_SSL` | Set to `true` to use SSL for the production Postgres connection. Leave unset on Railway's private network. | `false` |
| `TEST_DATABASE_URL` | When `NODE_ENV=test`, run against this Postgres instead of in-memory SQLite | none |

## Testing

```bash
npm test                 # in-memory SQLite
npx playwright install chromium   # once
npm run test:e2e
```

To run the API tests against Postgres (for example with Docker):

```bash
docker run --rm -d --name shopping-pg -p 5432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=shopping_list_test postgres:17

# bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/shopping_list_test npm test
# PowerShell
$env:TEST_DATABASE_URL="postgres://postgres:postgres@localhost:5432/shopping_list_test"; npm test
```

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request to `main`, with Node 24:

1. **Tests (SQLite)**: `npm test` on in-memory SQLite.
2. **Tests (Postgres)**: the same suite against a Postgres 17 service container.
3. **Browser tests (Playwright)**: `npm run test:e2e` in Chromium.

## API reference

All endpoints are under `/api` and use JSON. The `:key` in a list path is the **List Key**. It grants access to view and edit that Shopping List, so share it only with people who should have access.

| Method and path | Body | Success |
| --- | --- | --- |
| `POST /api/lists` | | 201, `{ id }` with the new List Key |
| `GET /api/lists/:key` | | 200, `{ id }` with the List Key |
| `GET /api/lists/:key/items` | | 200, Items ordered by In Cart state (unticked first), then by id |
| `POST /api/lists/:key/items` | `{ name, unit, quantity }` | 201, the created Item |
| `PUT /api/lists/:key/items/:id` | `{ name, unit, quantity }` | 200, the updated Item (preserves `in_cart`) |
| `PATCH /api/lists/:key/items/:id` | `{ in_cart: boolean }` | 200, the updated Item |
| `DELETE /api/lists/:key/items/:id` | | 204 |
| `DELETE /api/lists/:key/items` | | 204 (Clear List) |
| `DELETE /api/lists/:key/items?in_cart=true` | | 204 (Clear In Cart: removes only In Cart Items; any other `in_cart` value is a 400 `invalid_in_cart`) |
| `GET /api/units` | | 200, ordered array of Unit codes |
| `GET /api/version` | | 200, `{ version }` |

An Item looks like `{ "id": 1, "name": "Milk", "unit": "liters", "quantity": 2, "in_cart": false }`.

Unit codes: `units`, `liters`, `milliliters`, `kg`, `grams`, `pack`, `bottles`, `box`, `bag`.

Validation: `name` is trimmed and must be 1 to 100 characters; `quantity` must be a whole number of 1 or more; `unit` must be a Unit code; `in_cart` must be a boolean; `:id` must be a positive integer.

Errors always have the body `{ "error": "<message for developers>", "code": "<code>" }`:

| Code | Status | Meaning |
| --- | --- | --- |
| `invalid_name`, `invalid_quantity`, `invalid_unit`, `invalid_in_cart`, `invalid_id`, `invalid_json` | 400 | Validation failed or malformed JSON |
| `list_not_found` | 404 | Unknown or malformed List Key |
| `not_found` | 404 | Unknown Item id or unknown `/api` route |
| `server_error` | 500 | Unexpected failure |

## Deploying to Railway

`npm run migrate` must finish before the new app serves traffic. Railway runs it as the pre-deploy command and starts the app with `npm start`. Both commands are in `railway.json`. Railway sets `PORT` itself.

When upgrading to v0.6.0, the migration moves every existing Item into one Shopping List. Find `Existing Items list: /l/<key>` in the Railway pre-deploy logs. Append the printed path to the live app URL and save the link privately. Anyone who has it can view and edit those Items.

1. Create a new Railway project.
2. Add a **PostgreSQL** database to the project.
3. Add a service from the GitHub repo `wellsmaciel/Shopping-List` (branch `main`). Railway reads `railway.json`.
4. In the service **Variables** tab, set:
   - `NODE_ENV=production`
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}` (a reference variable; replace `Postgres` with the database service's name if different)
   - `DATABASE_SSL` is not needed: the service reaches Postgres over Railway's private network. Set it to `true` only if you connect through a public URL that requires SSL.
5. In the service **Settings > Deploy**, verify that the **Pre-deploy Command** is `npm run migrate` and the **Start Command** is `npm start`. If the pre-deploy field is empty, set it manually.
6. In the service **Settings**, enable **Wait for CI**, so that deploys from `main` only start after the GitHub Actions checks pass. The toggle only appears once you have accepted Railway's updated GitHub permissions (Railway shows a banner for this). It also requires the workflow to have a `push` trigger on `main`, which `ci.yml` already has.
7. In **Settings > Networking**, click **Generate Domain**, then put the URL at the top of this README.
8. Check that `GET <url>/api/version` returns `{ "version": "0.7.1" }`. Using the List Key from the migration log, check that `GET <url>/api/lists/<key>/items` returns 200 and includes the existing Items. Open the corresponding `/l/<key>` link in the browser to check the list.

## Author

Created by Wells Maciel: [LinkedIn](https://www.linkedin.com/in/wells-velasquez-maciel/) · [GitHub](https://github.com/wellsmaciel/Shopping-List)
