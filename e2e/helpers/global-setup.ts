import { rmSync } from "node:fs";
import path from "node:path";
import { purgeDemoData } from "./db";

// Reset the demo accounts + demo org in Supabase so every run starts from a clean
// "brand new user" state, and drop stale storage-state files from the previous run.
export default async function globalSetup() {
  rmSync(path.resolve(__dirname, "../.auth"), { recursive: true, force: true });
  await purgeDemoData();
}
