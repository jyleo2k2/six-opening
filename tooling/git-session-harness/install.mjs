#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const bundleRoot = path.dirname(fileURLToPath(import.meta.url));

function parseOptions(tokens) {
  const options = {};
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token.startsWith("--")) throw new Error(`알 수 없는 인자입니다: ${token}`);
    const key = token.slice(2).replace(/-([a-z])/gu, (_, letter) => letter.toUpperCase());
    const next = tokens[index + 1];
    options[key] = next && !next.startsWith("--") ? tokens[++index] : true;
  }
  return options;
}

function run(executable, args, cwd, environment = process.env) {
  const result = spawnSync(executable, args, {
    cwd,
    encoding: "utf8",
    env: environment,
    shell: false,
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || `${executable} 실행 실패`).trim());
  }
  return result.stdout.trim();
}

function sourceFile(relative) {
  const candidates = [
    path.join(bundleRoot, "payload", relative),
    path.resolve(bundleRoot, "..", "..", relative),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error(`하네스 원본 파일이 없습니다: ${relative}`);
  return found;
}

function targetFile(root, relative) {
  const target = path.resolve(root, relative);
  const relation = path.relative(root, target);
  if (relation === ".." || relation.startsWith(`..${path.sep}`) || path.isAbsolute(relation)) {
    throw new Error(`대상 저장소 밖의 경로입니다: ${relative}`);
  }
  return target;
}

function contentItem(relative, content, options = {}) {
  return { relative, content: Buffer.from(content), ...options };
}

function fileItem(relative, source, options = {}) {
  return { relative, content: fs.readFileSync(source), ...options };
}

function pullRequestTemplate(sections) {
  return `${sections.map((section) => `${section}\n\n-`).join("\n\n")}\n`;
}

export function installHarness(rawOptions = {}) {
  const invocationRoot = process.cwd();
  const target = path.resolve(invocationRoot, rawOptions.target === true ? "." : rawOptions.target ?? ".");
  if (!fs.existsSync(target)) throw new Error(`대상 폴더가 없습니다: ${target}`);
  const gitRoot = path.resolve(run("git", ["rev-parse", "--show-toplevel"], target));
  if (gitRoot !== target) throw new Error(`--target은 Git 저장소 루트여야 합니다: ${gitRoot}`);

  const managerSource = sourceFile(path.join("scripts", "git-session-manager.mjs"));
  const configSource = rawOptions.config && rawOptions.config !== true
    ? path.resolve(invocationRoot, rawOptions.config)
    : path.join(bundleRoot, "templates", "git-session.example.json");
  if (!fs.existsSync(configSource)) throw new Error(`설정 파일이 없습니다: ${configSource}`);
  const config = JSON.parse(fs.readFileSync(configSource, "utf8"));
  run(process.execPath, [managerSource, "check-config"], target, {
    ...process.env,
    GIT_SESSION_CONFIG: configSource,
  });

  const hooksPath = config.hooksPath ?? ".githooks";
  const sections = config.requiredPrSections ?? [
    "## 작업 정보",
    "## 변경 요약",
    "## 작업 범위",
    "## 공유 핫스팟",
    "## 계약 변경",
    "## 검증",
  ];
  const skill = path.join(bundleRoot, "templates", "SKILL.md");
  const items = [
    fileItem("scripts/git-session-manager.mjs", managerSource, { executable: true }),
    fileItem("scripts/dev-port.mjs", sourceFile(path.join("scripts", "dev-port.mjs"))),
    fileItem(".git-session.json", configSource),
    fileItem(path.join(hooksPath, "pre-commit"), path.join(bundleRoot, "templates", "pre-commit"), { executable: true }),
    fileItem(path.join(hooksPath, "pre-push"), path.join(bundleRoot, "templates", "pre-push"), { executable: true }),
    fileItem(".github/workflows/session-policy.yml", path.join(bundleRoot, "templates", "session-policy.yml")),
    contentItem(".github/pull_request_template.md", pullRequestTemplate(sections), { preserve: true }),
    fileItem(".agents/skills/git-session-manager/SKILL.md", skill),
    fileItem(".claude/skills/git-session-manager/SKILL.md", skill),
    fileItem(".claude/settings.json", path.join(bundleRoot, "templates", "claude-settings.json"), { preserve: true }),
  ];

  const conflicts = [];
  const skipped = [];
  const writes = [];
  for (const item of items) {
    const destination = targetFile(target, item.relative);
    if (!fs.existsSync(destination)) {
      writes.push({ ...item, destination });
      continue;
    }
    if (fs.readFileSync(destination).equals(item.content)) continue;
    if (rawOptions.force) {
      writes.push({ ...item, destination });
    } else if (item.preserve) {
      skipped.push(item.relative);
    } else {
      conflicts.push(item.relative);
    }
  }
  if (conflicts.length > 0) {
    throw new Error(`다른 내용의 파일이 있어 중단했습니다: ${conflicts.join(", ")} (--force로 덮어쓰기)`);
  }
  if (rawOptions.dryRun) {
    return { target, writes: writes.map((item) => item.relative), skipped, dryRun: true };
  }

  for (const item of writes) {
    fs.mkdirSync(path.dirname(item.destination), { recursive: true });
    fs.writeFileSync(item.destination, item.content);
    if (item.executable) fs.chmodSync(item.destination, 0o755);
  }
  run("git", ["config", "core.hooksPath", hooksPath], target);
  run(process.execPath, [path.join(target, "scripts", "git-session-manager.mjs"), "check-config"], target);
  return { target, writes: writes.map((item) => item.relative), skipped, dryRun: false };
}

function printResult(result) {
  const verb = result.dryRun ? "설치 예정" : "설치 완료";
  process.stdout.write(`[git-session-harness] ${verb}: ${result.target}\n`);
  for (const file of result.writes) process.stdout.write(`  + ${file}\n`);
  for (const file of result.skipped) process.stdout.write(`  = 기존 파일 보존: ${file}\n`);
  if (!result.dryRun) {
    process.stdout.write("다음: .git-session.json을 팀 정책에 맞게 검토한 뒤 check-config를 실행하십시오.\n");
  }
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entry === fileURLToPath(import.meta.url)) {
  try {
    printResult(installHarness(parseOptions(process.argv.slice(2))));
  } catch (error) {
    process.stderr.write(`[git-session-harness] ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
