import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("skill administration and usage preserve authorization across account changes", () => {
    const result = spawnSync(process.execPath, ["test", fileURLToPath(new URL("./fixtures/skills-admin-access.harness.tsx", import.meta.url))], { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8", timeout: 30000 });
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stderr).toContain("0 fail");
}, 35000);
