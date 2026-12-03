import { fileURLToPath } from "node:url";
import path from "node:path";
import { runOfflineDemo } from "../lib/simulation/demo.mjs";

export async function main() {
  const result = await runOfflineDemo();
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return result;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === currentFile) {
  main().catch((error) => {
    process.stderr.write(`${String(error?.message || "Offline demo failed.").slice(0, 500)}\n`);
    process.exitCode = 1;
  });
}
