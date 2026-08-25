# Portable Git Session Harness

여러 AI·작업자의 변경을 작업별 브랜치, worktree, 경로 claim, 개발 포트, Draft PR로 격리하는 하네스다. 프로젝트 고유 값은 `.git-session.json` 한 파일에 모으고, 실행 코드는 Node.js 표준 라이브러리만 사용한다.

## 바로 다른 저장소에 설치

1. `templates/git-session.example.json`을 복사해 작업자, 총괄 작업자, 작업명 정규식, 핫스팟, 개발 서버를 수정한다.
2. 대상 저장소 루트를 지정해 미리 확인한 뒤 설치한다.

```powershell
node tooling/git-session-harness/install.mjs `
  --target C:\dev\other-project `
  --config C:\temp\other-project.git-session.json `
  --dry-run

node tooling/git-session-harness/install.mjs `
  --target C:\dev\other-project `
  --config C:\temp\other-project.git-session.json
```

설치기는 관리자·포트 도우미, Git 훅, GitHub 정책 워크플로, Codex·Claude 스킬을 복사하고 `core.hooksPath`를 설정한다. 기존 PR 템플릿과 `.claude/settings.json`은 내용이 다르면 보존하며 직접 병합할 파일로 보고한다. 그 외 필수 파일 충돌은 설치 전에 중단하고, 명시적인 `--force`에만 덮어쓴다.

## 저장소와 분리된 전달용 번들

아래 명령은 실행 코드까지 포함한 독립 폴더를 만든다. 이 폴더만 복사한 뒤 그 안의 `install.mjs`를 실행할 수 있다.

```powershell
node tooling/git-session-harness/export.mjs --output C:\temp\git-session-harness
cd C:\temp\git-session-harness
node install.mjs --target C:\dev\other-project --config C:\temp\other-project.git-session.json
```

## 주요 설정

- `allowedAIs`, `allowedWorkers`, `integrationOwner`: 브랜치 신원과 총괄 전용 경로 소유자
- `taskPattern`, `taskPatternFlags`: 브랜치의 작업명 형식
- `ownerOnlyPaths`, `hotspots`: 단독 소유 경로와 충돌 주의 경로
- `fallbackPort`, `portStart`, `portEnd`: 일반 실행 포트와 세션 배정 범위
- `guardPairs`: 모든 `AGENTS.md`·`CLAUDE.md` 쌍 일치 검사 여부
- `requiredPrSections`: 새 PR 본문에 필요한 제목
- `registryName`: Git 공용 디렉터리에 둘 상태 파일 접두사. `null`이면 저장소 폴더명 사용
- `devServer`: `serve`로 실행할 프로그램. 필요 없으면 `null`

Node 기반 서버 예시는 다음과 같다. `{port}`, `{worktree}`, `{cwd}`를 인자에서 사용할 수 있다.

```json
{
  "devServer": {
    "cwd": "web",
    "command": "node",
    "args": ["node_modules/next/dist/bin/next", "dev", "-p", "{port}"],
    "dependencyCheck": "node_modules/next/dist/bin/next",
    "installCommand": "npm ci"
  }
}
```

## 설치 후 확인

```powershell
node scripts/git-session-manager.mjs check-config
node scripts/git-session-manager.mjs check-guards
node scripts/git-session-manager.mjs status
git config --get core.hooksPath
```

프로젝트 루트의 `AGENTS.md`와 `CLAUDE.md`에는 “코드·문서 수정 전에 `git-session-manager` 스킬을 사용한다”는 트리거와, 기본 브랜치 루트 worktree는 관제 전용이라는 팀 규칙을 추가한다. 기존 `.claude/settings.json`이 보존됐다고 설치기가 알리면 `templates/claude-settings.json`의 두 훅을 기존 설정에 병합한다.
