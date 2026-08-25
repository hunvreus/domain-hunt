import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import test from "node:test";

const cli = new URL("../bin/domainhunt.mjs", import.meta.url).pathname;

function run(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], { env: { ...process.env, ...env } });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", code => resolve({ code, stdout, stderr }));
  });
}

test("prints a plain sorted list", async () => {
  const result = await run(["nerds community", "--no-check", "--limit", "8"]);
  assert.equal(result.code, 0, result.stderr);
  const domains = result.stdout.trim().split("\n");
  assert.equal(domains.length, 8);
  assert.deepEqual(domains, [...domains].sort((a, b) => a.localeCompare(b)));
});

test("generates broad affix patterns across the default TLDs", async () => {
  const result = await run(["something", "--no-check", "--limit", "100", "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const domains = JSON.parse(result.stdout);
  for (const domain of ["usesomething.com", "trysomething.com", "somethinghq.com", "somethinghq.dev", "somethinghq.ai", "somethinghq.sh", "somethinghq.io"]) {
    assert.ok(domains.includes(domain), `missing ${domain}`);
  }
});

test("uses structured suggestions from the Codex adapter", async () => {
  const root = await mkdtemp(join(tmpdir(), "domainhunt-ai-test-"));
  const binDir = join(root, "bin");
  await mkdir(binDir);
  const fakeCodex = join(binDir, "codex");
  await writeFile(fakeCodex, `#!/usr/bin/env node
import { writeFileSync } from "node:fs";
const args = process.argv.slice(2);
writeFileSync(args[args.indexOf("-o") + 1], JSON.stringify({ labels: ["nerdnook", "nerdport", "buildnerds", "nerdharbor", "nerdfolk", "nerdyard", "nerdunion", "nerdgang"] }));
`);
  await chmod(fakeCodex, 0o755);
  try {
    const result = await run(["nerds community", "--ai", "codex", "--no-check", "--limit", "100", "--json"], { PATH: `${binDir}:${process.env.PATH}` });
    assert.equal(result.code, 0, result.stderr);
    assert.ok(JSON.parse(result.stdout).includes("nerdnook.com"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("hides registered and unknown domains", async () => {
  const server = createServer((request, response) => {
    response.statusCode = request.url.endsWith("/availabletest.com") ? 404 : 200;
    response.end();
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const dataDir = await mkdtemp(join(tmpdir(), "domainhunt-rdap-test-"));
  try {
    const result = await run(["availabletest", "--limit", "20", "--json"], {
      DOMAINHUNT_DATA_DIR: dataDir,
      DOMAINHUNT_RDAP_BASE: `http://127.0.0.1:${address.port}/`,
    });
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), ["availabletest.com"]);
  } finally {
    server.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
