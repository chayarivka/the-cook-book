import dotenv from "dotenv";
import { app } from "./app.js";
import { readConfig } from "./config/env.js";

dotenv.config({ quiet: true });
const { port } = readConfig(process.env);

app.listen(port, "127.0.0.1", () => {
  console.log(`API listening on http://127.0.0.1:${port}`);
});
