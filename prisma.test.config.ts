// Prisma CLI config for the TEST database only: `npm run test:db:migrate`.
// It never loads .env or .env.local into the environment. See TEST-DATABASE.md.
import { defineConfig } from "prisma/config";

import { loadTestDbPlan } from "./tests/integration/test-db";

const plan = loadTestDbPlan(__dirname);
if (plan.status !== "ready") throw new Error(`No safe test database: ${plan.reason}`);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: plan.directUrl },
});
