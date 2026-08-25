#!/usr/bin/env -S node --no-warnings=ExperimentalWarning

import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const VERSION = "0.1.0";
const DEFAULT_TLDS = ["com", "io", "ai", "dev", "sh"];
const PREFIXES = ["use", "try", "get", "go", "join", "meet", "hello", "hey", "my", "our", "we", "with", "on", "open", "next", "one", "discover", "choose"];
const MODIFIERS = ["open", "next", "smart", "super", "tiny", "bold", "bright", "clever", "happy", "pure", "vivid", "wild"];
const GENERAL_SUFFIXES = ["hq", "hub", "labs", "works", "studio", "forge", "base", "house", "club", "crew", "guild", "collective", "network", "space", "place", "world", "zone", "flow", "spark", "nest", "den", "yard", "camp", "town", "garden", "garage"];
const GROUP_WORDS = ["assembly", "circle", "club", "collective", "commons", "community", "crew", "guild", "network", "society", "team", "tribe", "village"];
const BUILDER_WORDS = ["builders", "craft", "factory", "forge", "founders", "garage", "launch", "makers", "studio", "venture", "works"];
const TECH_WORDS = ["bits", "byte", "cloud", "code", "dev", "digital", "logic", "stack", "tech"];
const AI_WORDS = ["agent", "bot", "brain", "gen", "mind", "pilot", "prompt"];

function parseArgs(argv) {
  const options = { query: [], tlds: DEFAULT_TLDS, limit: 20, ai: "none", check: true, json: false };
  const args = [...argv];
  while (args.length) {
    const arg = args.shift();
    if (arg === "--tlds" || arg === "--tld") options.tlds = (args.shift() || "com").split(",").map(cleanTld).filter(Boolean);
    else if (arg === "--limit") options.limit = Math.max(1, Math.min(100, Number(args.shift()) || 20));
    else if (arg === "--ai") options.ai = args.shift() || "none";
    else if (arg === "--no-check") options.check = false;
    else if (arg === "--json") options.json = true;
    else if (arg === "--version" || arg === "-v") options.version = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
    else options.query.push(arg);
  }
  options.query = options.query.join(" ").trim();
  return options;
}

function cleanTld(value) {
  return value.toLowerCase().replace(/^\./, "").replace(/[^a-z0-9-]/g, "");
}

function normalizeLabel(value) {
  const label = value.toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "");
  return label.length >= 3 && label.length <= 63 && !label.includes("--") ? label : "";
}

function significantWords(input) {
  const stop = new Set(["a", "an", "and", "app", "business", "called", "company", "community", "domain", "for", "name", "named", "of", "platform", "product", "project", "service", "site", "the", "to", "tool", "website", "with"]);
  return [...new Set(input.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 1 && !stop.has(word)))];
}

function generateLabels(input) {
  const named = input.toLowerCase().match(/(?:called|named)\s+["']?([a-z0-9-]+)/)?.[1];
  const words = significantWords(input);
  const roots = [...new Set([named, ...words].filter(Boolean).map(normalizeLabel).filter(Boolean))].slice(0, 8);
  if (!roots.length) roots.push("build", "gather", "spark");
  const primary = roots[0];
  const lower = input.toLowerCase();
  const associations = [
    ...(lower.match(/communit|group|member|people|social|together/) ? GROUP_WORDS : []),
    ...(lower.match(/business|entrepren|founder|maker|startup/) ? BUILDER_WORDS : []),
    ...(lower.match(/code|developer|digital|nerd|software|tech/) ? TECH_WORDS : []),
    ...(lower.match(/\bai\b|agent|artificial|generative|llm|model|prompt/) ? AI_WORDS : []),
  ];
  const labels = [];
  const seen = new Set();
  const add = value => {
    const label = normalizeLabel(value);
    if (label && !seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  };

  add(primary);
  const suffixes = [...GENERAL_SUFFIXES, ...associations];
  const patternCount = Math.max(PREFIXES.length, suffixes.length, MODIFIERS.length);
  for (let index = 0; index < patternCount; index++) {
    if (PREFIXES[index]) add(PREFIXES[index] + primary);
    if (suffixes[index] && primary !== suffixes[index]) add(primary + suffixes[index]);
    if (MODIFIERS[index]) add(MODIFIERS[index] + primary);
  }

  for (const root of roots.slice(1)) {
    add(primary + root);
    add(root + primary);
    for (const prefix of PREFIXES.slice(0, 8)) add(prefix + root);
    for (const suffix of GENERAL_SUFFIXES.slice(0, 12)) add(root + suffix);
  }

  for (let i = 0; i < roots.length; i++) {
    for (let j = 0; j < roots.length; j++) if (i !== j) add(roots[i] + roots[j]);
  }
  return labels;
}

function extractJson(text) {
  try { return JSON.parse(text); } catch {}
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
  throw new Error("AI did not return valid JSON");
}

async function runProcess(command, args, input, cwd, timeoutMs = 120_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["pipe", "pipe", "pipe"], env: process.env });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGTERM");
      reject(new Error(`${command} timed out`));
    }, timeoutMs);
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} exited ${code ?? `via ${signal || "unknown signal"}`}: ${(stderr || stdout).trim().slice(-500)}`));
    });
    child.stdin.end(input);
  });
}

async function generateWithAi(provider, input) {
  if (provider === "none") return [];
  const dir = await mkdtemp(join(tmpdir(), "domainhunt-ai-"));
  const schemaPath = join(dir, "schema.json");
  const outputPath = join(dir, "output.json");
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["labels"],
    properties: { labels: { type: "array", minItems: 8, maxItems: 100, items: { type: "string" } } },
  };
  const prompt = `Generate domain-name labels for this request:\n${input}\n\nReturn JSON only as {"labels":[...]}. Omit TLDs, spaces, punctuation, explanations, and duplicates. Prefer short, memorable, pronounceable labels. Do not use tools or modify files.`;
  await writeFile(schemaPath, JSON.stringify(schema));
  try {
    if (["codex", "ollama", "lmstudio"].includes(provider)) {
      const args = ["exec", "--sandbox", "read-only", "--skip-git-repo-check", "--ephemeral", "--color", "never", "--output-schema", schemaPath, "-o", outputPath];
      if (provider !== "codex") args.push("--oss", "--local-provider", provider);
      args.push("-");
      await runProcess("codex", args, prompt, dir);
      return extractJson(await readFile(outputPath, "utf8")).labels.map(normalizeLabel).filter(Boolean);
    }
    if (provider === "cursor") {
      const { stdout } = await runProcess("cursor-agent", ["--print", "--output-format", "json", prompt], "", dir);
      const wrapper = extractJson(stdout);
      return extractJson(wrapper.result || stdout).labels.map(normalizeLabel).filter(Boolean);
    }
    throw new Error(`Unknown AI provider: ${provider}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function openCache() {
  const dir = process.env.DOMAINHUNT_DATA_DIR || join(homedir(), ".local", "share", "domainhunt");
  await mkdir(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, "cache.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS checks (
      domain TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      checked_at INTEGER NOT NULL
    );
  `);
  return db;
}

let services;
async function rdapServices() {
  if (process.env.DOMAINHUNT_RDAP_BASE) return { get: () => process.env.DOMAINHUNT_RDAP_BASE };
  if (services) return services;
  const response = await fetch("https://data.iana.org/rdap/dns.json", { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`IANA RDAP bootstrap returned HTTP ${response.status}`);
  const payload = await response.json();
  services = new Map();
  for (const [tlds, urls] of payload.services || []) for (const tld of tlds) services.set(tld.toLowerCase(), urls[0]);
  return services;
}

function cacheLifetime(status) {
  return status === "registered" ? 24 * 60 * 60 * 1000 : 10 * 60 * 1000;
}

async function isAvailable(db, domain) {
  const cached = db.prepare("SELECT status,checked_at FROM checks WHERE domain=?").get(domain);
  if (cached && Date.now() - cached.checked_at < cacheLifetime(cached.status)) return cached.status === "available";
  const tld = domain.split(".").at(-1);
  const registry = (await rdapServices()).get(tld);
  if (!registry) return false;
  const url = new URL(`domain/${domain}`, registry.endsWith("/") ? registry : `${registry}/`);
  const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(8_000), headers: { accept: "application/rdap+json, application/json" } });
  const status = response.status === 404 ? "available" : response.status === 200 ? "registered" : "unknown";
  db.prepare(`INSERT INTO checks(domain,status,checked_at) VALUES(?,?,?)
    ON CONFLICT(domain) DO UPDATE SET status=excluded.status,checked_at=excluded.checked_at`)
    .run(domain, status, Date.now());
  return status === "available";
}

async function filterAvailable(db, domains) {
  const available = new Array(domains.length);
  let cursor = 0;
  async function worker() {
    while (cursor < domains.length) {
      const index = cursor++;
      try { available[index] = await isAvailable(db, domains[index]); }
      catch { available[index] = false; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, domains.length) }, worker));
  return domains.filter((_, index) => available[index]);
}

async function findAvailable(db, domains, limit) {
  const results = [];
  const batchSize = Math.max(60, limit * 4);
  for (let offset = 0; offset < domains.length && results.length < limit; offset += batchSize) {
    results.push(...await filterAvailable(db, domains.slice(offset, offset + batchSize)));
  }
  return results.slice(0, limit).sort((a, b) => a.localeCompare(b));
}

function help() {
  return `domainhunt ${VERSION}

Usage:
  domainhunt "community for technical founders called nerds"
  domainhunt "short names for an AI company" --tlds com,io --limit 25
  domainhunt "developer community" --ai codex

Options:
  --tlds com,io       TLDs to check (default: com,io,ai,dev,sh)
  --limit 20          Maximum results (default: 20)
  --ai PROVIDER       none, codex, cursor, ollama, or lmstudio
  --json              Output a JSON array
  --no-check          Skip availability checks
  --help              Show this help`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return console.log(help());
  if (options.version) return console.log(VERSION);
  if (!options.query) throw new Error("Provide a description or keywords.");
  const aiLabels = await generateWithAi(options.ai, options.query);
  const labels = [...new Set([...aiLabels, ...generateLabels(options.query)])];
  const domains = labels.flatMap(label => options.tlds.map(tld => `${label}.${tld}`));
  let results;
  if (options.check) {
    const db = await openCache();
    try { results = await findAvailable(db, domains, options.limit); }
    finally { db.close(); }
  } else {
    results = domains.slice(0, options.limit).sort((a, b) => a.localeCompare(b));
  }
  if (options.json) console.log(JSON.stringify(results, null, 2));
  else if (results.length) console.log(results.join("\n"));
}

main().catch(error => {
  console.error(`domainhunt: ${error.message}`);
  process.exitCode = 1;
});
