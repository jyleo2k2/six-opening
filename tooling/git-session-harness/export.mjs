#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const bundleRoot = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(bundleRoot, "..", "..");
const outputFlag = process.argv.indexOf("--output");

try {
  if (outputFlag < 0 || !process.argv[outputFlag + 1]) {
    throw new Error("필수 옵션이 없습니다: --output <새 폴더>");
  }
  const output = path.resolve(process.cwd(), process.argv[outputFlag + 1]);
  if (fs.existsSync(output)) throw new Error(`출력 경로가 이미 있습니다: ${output}`);
  fs.mkdirSync(path.join(output, "payload", "scripts"), { recursive: true });
  for (const file of ["README.md", "install.mjs", "export.mjs"]) {
    fs.copyFileSync(path.join(bundleRoot, file), path.join(output, file));
  }
  fs.cpSync(path.join(bundleRoot, "templates"), path.join(output, "templates"), { recursive: true });
  for (const file of ["git-session-manager.mjs", "dev-port.mjs"]) {
    const destination = path.join(output, "payload", "scripts", file);
    fs.copyFileSync(path.join(repositoryRoot, "scripts", file), destination);
    if (file === "git-session-manager.mjs") fs.chmodSync(destination, 0o755);
  }
  process.stdout.write(`[git-session-harness] 독립 번들 생성 완료: ${output}\n`);
} catch (error) {
  process.stderr.write(`[git-session-harness] ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
