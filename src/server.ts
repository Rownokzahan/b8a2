import app from "./app";
import config from "./config/env";
import { initDB, pool } from "./db";

const main = async () => {
  await initDB();

  app.listen(config.port, () => {
    console.log(`The server is running on port : ${config.port}`);
  });
};

main().catch(async (error: unknown) => {
  console.error("Server startup failed:", error);
  await pool.end();
  process.exitCode = 1;
});
