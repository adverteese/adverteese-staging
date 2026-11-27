import fs from "fs";
import path from "path";
import { describe, expect, test } from "vitest";
import process from "node:process";

const functionsDir = path.join(process.cwd(), "supabase/functions");
const emailFunctionDirs = fs
  .readdirSync(functionsDir)
  .filter((name) => /^send-.*-email$/.test(name));

describe("send-*-email functions", () => {
  emailFunctionDirs.forEach((dir) => {
    test(`${dir} should not contain inline HTML`, () => {
      const content = fs.readFileSync(
        path.join(functionsDir, dir, "index.ts"),
        "utf8",
      );
      expect(content).not.toMatch(/=\s*`[^`]*</);
      expect(content).not.toMatch(/=\s*'[^']*</);
      expect(content).not.toMatch(/=\s*"[^"]*</);
    });
  });
});
