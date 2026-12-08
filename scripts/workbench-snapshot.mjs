import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function git(...args) {
  const result = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0)
    throw new Error(result.stderr || "Git command failed");
  return result.stdout;
}
const initialHead = git("rev-parse", "HEAD").trim();
const files = [
  ...new Set(
    git("ls-files", "-z", "--cached", "--others", "--exclude-standard")
      .split("\0")
      .filter(Boolean),
  ),
].sort();
const digest = createHash("sha256");
const included = [];
const fileHashes = new Map();
for (const name of files) {
  const path = resolve(root, name);
  const rel = relative(root, path);
  if (rel.startsWith("..") || isAbsolute(rel))
    throw new Error(`Source escaped the repository: ${name}`);
  if (!existsSync(path)) continue;
  if (!lstatSync(path).isFile())
    throw new Error(`Only regular source files are supported: ${name}`);
  const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
  digest.update(name).update("\0").update(hash).update("\n");
  included.push(name);
  fileHashes.set(name, hash);
}
const hash = digest.digest("hex");
const head = git("rev-parse", "HEAD").trim();
if (head !== initialHead)
  throw new Error("The source commit changed while freezing the snapshot.");
const dirty = Boolean(git("status", "--porcelain").trim());
const snapshot = join(root, ".local", "docker-test", "source", hash);
const manifest = {
  head,
  dirty,
  hash,
  commit: head + (dirty ? `-dirty.${hash.slice(0, 12)}` : ""),
  version: readFileSync(join(root, "VERSION"), "utf8").trim(),
  builtAt: new Date().toISOString(),
  source: snapshot,
  files: included.length,
};
if (process.argv.includes("--copy")) {
  if (existsSync(join(snapshot, "workbench-source-manifest.json")))
    throw new Error(
      "This source snapshot is already frozen. Use the Test entrypoint to replace the previous test environment.",
    );
  mkdirSync(snapshot, { recursive: true });
  const directories = new Set();
  for (const name of included) {
    const target = join(snapshot, name);
    const directory = dirname(target);
    if (!directories.has(directory)) {
      mkdirSync(directory, { recursive: true });
      directories.add(directory);
    }
    copyFileSync(join(root, name), target);
    if (
      createHash("sha256").update(readFileSync(target)).digest("hex") !==
      fileHashes.get(name)
    )
      throw new Error(
        `Source changed while freezing the snapshot: ${name}. Retry after saving your work.`,
      );
  }
  if (git("rev-parse", "HEAD").trim() !== initialHead)
    throw new Error("The source commit changed while copying the snapshot.");
  writeFileSync(
    join(snapshot, "workbench-source-manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
}
process.stdout.write(JSON.stringify(manifest));
