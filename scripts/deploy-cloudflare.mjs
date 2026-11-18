import { spawnSync } from "node:child_process";

const run = (script, args = [], env = process.env) => {
  const result = spawnSync(process.execPath, [script, ...args], {
    stdio: "inherit",
    env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run("scripts/sync-kits.mjs");
run("scripts/run-framework.mjs", ["build"], {
  ...process.env,
  LUCOF_DEPLOY_TARGET: "cloudflare",
});
run("node_modules/wrangler/bin/wrangler.js", [
  "deploy",
  "--config",
  "dist/server/wrangler.json",
]);
