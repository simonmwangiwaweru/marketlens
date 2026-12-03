import { startServer } from "./server/index.ts";

startServer().catch((err) => {
  console.error("MarketLens server startup failed:", err);
  process.exit(1);
});
