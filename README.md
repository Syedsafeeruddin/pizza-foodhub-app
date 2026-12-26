# Pizza FoodHub — Full-Stack Food Ordering Web App

Web Engineering course project (**KIET**, College of Computing & Information Sciences) built with **React (Context API)**, **Node.js**, **Express**, and **MySQL**, divided across **Nida**, **Hassan**, and **Safeer** using GitHub collaboration and deployed to Vercel/Netlify.

- **Theme Category:** Pizza (original restaurant branding, colors, and menu items in `Rs.`)
- **Backend Base URL (Local):** `http://localhost:4000`
- **Database Name:** `foodhub`

---

## 1. Repository Structure

```text
pizza-foodhub-app/
├── server/
│   ├── db.js
│   ├── server.js
│   ├── package.json
│   └── .env.example
├── database/
│   └── database.sql
├── frontend/              # Created by Nida / Safeer (React app)
├── .gitignore
└── README.md

## API development

From `server/` run `npm ci` and `npm test` with Node 22 or newer. The API tests exercise Express with a simulated connection pool and do not need a running MySQL instance.

To run the API, copy `server/.env.example` to `server/.env` if no local file exists. Supply the host, port, user, password and database name for an existing development database. The sample username is a placeholder. Keep credentials private. The original `database/database.sql` drops tables and is unnecessary for these tests.

Run `npm start` from `server/`. Check `GET /api/health` at http://localhost:4000/api/health. A successful MySQL ping returns 200. A failed connection returns 503. Check `GET /api/menu` separately to confirm that the dishes table is present and readable.

The v1 order route still accepts a customer name, dish IDs and quantities. It validates the name and quantities before starting a transaction and calculates the total from database prices. The client total is advisory. Invalid JSON and malformed orders return a JSON error with HTTP 400.

Keep this service private during development. The existing admin routes still require access controls before any public deployment.
