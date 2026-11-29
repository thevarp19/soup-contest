import { existsSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const dist = resolve(root, "dist");
const out = resolve(root, "dist.zip");

if (!existsSync(resolve(dist, "index.html"))) {
  console.error("dist/index.html is missing; run the build first.");
  process.exit(1);
}
rmSync(out, { force: true });
execFileSync("zip", ["-r", "../dist.zip", "."], { cwd: dist, stdio: "inherit" });
