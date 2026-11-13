import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const cli = path.resolve("src/cli.ts");

function help(args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", cli, ...args], { encoding: "utf8" });
}

describe("cli help", () => {
  it("prints usage for --help without a TTY", () => {
    const result = help(["--help"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("USAGE");
    expect(result.stdout).not.toContain("requires a TTY");
  });

  it("prints usage for help", () => {
    const result = help(["help"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("USAGE");
  });
});
