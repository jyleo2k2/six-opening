---
name: git-session-manager
description: 병렬 개발 작업을 전용 브랜치·worktree·claim·PR로 격리하고 수정 범위 충돌을 차단한다. 코드나 문서 수정, 새 작업 시작·재개, 브랜치·worktree·PR 정리 전에 사용한다.
---

# Git Session Manager

프로젝트 루트의 `.git-session.json`을 정책 원본으로 사용한다. 아래 명령은 모두 저장소 루트의 `scripts/git-session-manager.mjs`를 호출한다.

## 작업 시작 전

1. `node scripts/git-session-manager.mjs status`를 실행한다.
2. `git status --short --branch`와 `git worktree list`를 확인한다.
3. 기본 브랜치의 루트 worktree에서는 파일을 수정하지 않는다.
4. 이미 현재 브랜치에 활성 claim이 있으면 `heartbeat` 후 이어서 작업한다.

새 작업은 깨끗한 루트 worktree에서 시작한다. AI·작업자·작업명 형식은 `.git-session.json` 값을 따른다.

```sh
node scripts/git-session-manager.mjs start \
  --ai codex \
  --worker owner \
  --task fix-login \
  --path src/auth
```

기존 규칙 worktree를 등록하거나 범위를 넓힐 때는 해당 worktree에서 `claim`한다.

```sh
node scripts/git-session-manager.mjs claim \
  --ai codex \
  --worker owner \
  --path src/shared
```

## 작업 중

- 수정 전에 예상 경로를 모두 claim한다. 범위가 늘면 먼저 claim을 갱신한다.
- 다른 활성 claim이나 열린 PR과 겹치면 범위를 나누거나 기존 작업을 끝낸다.
- 개발 서버 설정이 있으면 `serve`·`stop`으로 세션에 배정된 포트를 사용한다.
- 장시간 작업은 `heartbeat`로 활동 시각을 갱신한다.
- 첫 의미 있는 커밋을 push한 뒤 Draft PR을 열고 설정된 필수 본문 섹션을 채운다.

## 종료

PR 병합과 clean 상태를 확인한 뒤 `stop`, `release` 순서로 claim을 해제한다. 루트 worktree의 `gc --dry-run`으로 정리 대상을 확인한 다음 `gc`를 실행한다.

## 검증

```sh
node scripts/git-session-manager.mjs check-config
node scripts/git-session-manager.mjs check-guards
node scripts/git-session-manager.mjs guard
git diff --check
```
