import { build } from "esbuild";
import { fileURLToPath } from "node:url";

export async function buildValidation() {
  await build({
    entryPoints: [fileURLToPath(new URL("../public/validation.jsx", import.meta.url))],
    outfile: fileURLToPath(new URL("../public/validation.bundle.js", import.meta.url)),
    bundle: true,
    minify: true,
    target: ["es2022"],
    platform: "browser",
    format: "iife",
    define: { "process.env.NODE_ENV": '"production"' },
    legalComments: "none",
    logLevel: "info",
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await buildValidation();
