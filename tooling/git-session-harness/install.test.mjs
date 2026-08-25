import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const bundleRoot = path.dirname(fileURLToPath(import.meta.url));
const installer = path.join(bundleRoot, "install.mjs");
const exporter = path.join(bundleRoot, "export.mjs");

function execute(executable, args, cwd, allowFailure = false) {
  const result = spawnSync(executable, args, {
    cwd,
    encoding: "utf8",
    shell: false,
    windowsHide: true,
  });
  if (!allowFailure && result.status !== 0) {
    assert.fail(`${executable} ${args.join(" ")} failed: ${result.stderr || result.stdout}`);
  }
  return result;
}

function initializeRepository(root) {
  fs.mkdirSync(root, { recursive: true });
  execute("git", ["init", "-b", "main"], root);
  execute("git", ["config", "user.name", "Harness Test"], root);
  execute("git", ["config", "user.email", "harness@example.com"], root);
  fs.writeFileSync(path.join(root, "README.md"), "# target\n", "utf8");
  execute("git", ["add", "README.md"], root);
  execute("git", ["commit", "-m", "init"], root);
}

function writePortableConfig(file) {
  const config = JSON.parse(
    fs.readFileSync(path.join(bundleRoot, "templates", "git-session.example.json"), "utf8"),
  );
  config.allowedWorkers = ["alice", "bob"];
  config.integrationOwner = "alice";
  config.registryName = "portable-test";
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

test("다른 Git 저장소에 설정·훅·정책·양쪽 스킬을 설치한다", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "git-session-install-"));
  const target = path.join(temporaryRoot, "target");
  const config = path.join(temporaryRoot, "policy.json");
  initializeRepository(target);
  writePortableConfig(config);

  const preview = execute(
    process.execPath,
    [installer, "--target", target, "--config", config, "--dry-run"],
    bundleRoot,
  );
  assert.match(preview.stdout, /설치 예정/u);
  assert.equal(fs.existsSync(path.join(target, ".git-session.json")), false);

  execute(process.execPath, [installer, "--target", target, "--config", config], bundleRoot);
  for (const file of [
    ".git-session.json",
    "scripts/git-session-manager.mjs",
    "scripts/dev-port.mjs",
    ".githooks/pre-commit",
    ".githooks/pre-push",
    ".github/workflows/session-policy.yml",
    ".agents/skills/git-session-manager/SKILL.md",
    ".claude/skills/git-session-manager/SKILL.md",
  ]) {
    assert.equal(fs.existsSync(path.join(target, file)), true, file);
  }
  assert.equal(
    fs.readFileSync(path.join(target, ".agents/skills/git-session-manager/SKILL.md"), "utf8"),
    fs.readFileSync(path.join(target, ".claude/skills/git-session-manager/SKILL.md"), "utf8"),
  );
  assert.equal(execute("git", ["config", "--get", "core.hooksPath"], target).stdout.trim(), ".githooks");
  const branchCheck = execute(
    process.execPath,
    [path.join(target, "scripts", "git-session-manager.mjs"), "check-branch", "--branch", "codex/bob/fix-login"],
    target,
  );
  assert.match(branchCheck.stdout, /bob \/ fix-login/u);

  fs.appendFileSync(path.join(target, "scripts", "git-session-manager.mjs"), "\n// local change\n", "utf8");
  const conflict = execute(
    process.execPath,
    [installer, "--target", target, "--config", config],
    bundleRoot,
    true,
  );
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /다른 내용의 파일/u);
});

test("내보낸 독립 번들만으로 새 저장소에 설치한다", () => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "git-session-export-"));
  const exported = path.join(temporaryRoot, "bundle");
  const target = path.join(temporaryRoot, "target");
  const config = path.join(temporaryRoot, "policy.json");
  initializeRepository(target);
  writePortableConfig(config);

  execute(process.execPath, [exporter, "--output", exported], bundleRoot);
  assert.equal(
    fs.existsSync(path.join(exported, "payload", "scripts", "git-session-manager.mjs")),
    true,
  );
  execute(
    process.execPath,
    [path.join(exported, "install.mjs"), "--target", target, "--config", config],
    exported,
  );
  assert.equal(fs.existsSync(path.join(target, "scripts", "git-session-manager.mjs")), true);
  assert.match(
    execute(
      process.execPath,
      [path.join(target, "scripts", "git-session-manager.mjs"), "check-config"],
      target,
    ).stdout,
    /alice,bob/u,
  );
});
