// Live check: a run must be readable while it is still going.
import { createAppServer } from "../server.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), "live-"));
const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), "liver-"));
const server = createAppServer({ sessionsDir, runsDir, streamChat: async () => { throw new Error("unused"); } });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const started = await fetch(`${base}/api/runs`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({
    brief: { startupName: "Watch Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" },
    config: { preset: "standard", policy: "rule", ticks: 60, agents: 120 },
    seed: 909,
  }),
});
const { id } = await started.json();

const seen = [];
let complete = false;
for (let attempt = 0; attempt < 400 && !complete; attempt += 1) {
  const response = await fetch(`${base}/api/runs/${id}/view`);
  const view = await response.json();
  if (!response.ok) {
    seen.push(`http${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
    continue;
  }
  seen.push(`${view.status}:${(view.series || []).length}`);
  if (view.status !== "running") complete = true;
  else await new Promise((resolve) => setTimeout(resolve, 25));
}

const intermediate = new Set(seen.filter((entry) => entry.startsWith("running:") && entry !== "running:0"));
console.log("distinct intermediate states:", intermediate.size);
console.log("sampled:", [...new Set(seen)].slice(0, 12).join(" "));
const final = await (await fetch(`${base}/api/runs/${id}/view`)).json();
console.log("final:", final.status, "days:", final.series.length, "agents:", final.agents.length);
console.log(intermediate.size > 1 ? "PASS: the run was watchable before it finished" : "FAIL: only the finished run was visible");

server.close();
fs.rmSync(sessionsDir, { recursive: true, force: true });
fs.rmSync(runsDir, { recursive: true, force: true });
