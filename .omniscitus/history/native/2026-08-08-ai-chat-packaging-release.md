# AI 채팅 패키징·릴리스 — 설치본에서만 터지는 버그와 v1.7.3

**Participants**: Dan, claude

## Summary
개발 환경에서는 절대 재현되지 않고 **패키징된 설치본에서만** 드러나는 AI 채팅 계열
버그를 잡고 릴리스로 내보내는 유닛. 기능 구축 서사인 [[2026-07-16-ai-editing-assistant]]
(8세션, 2026-08-08 종료)를 이어받아, 배포·검증 관점으로 성격을 바꿔 시작한다.

## Context
- **Background**: Dan이 자기 맥에 설치한 Vibecut v1.7.1에서 AI 채팅을 쓰자 보내는
  메시지마다 빨간 `spawn ENOTDIR` 배지가 떴다. 같은 코드가 `make rec`(dev)에서는
  멀쩡히 동작 — 이 비대칭 자체가 원인의 힌트였다.
- **Requirements**: 원인을 추측이 아니라 재현으로 확정할 것. 고친 뒤 설치본을 실제로
  교체해 동작을 확인할 것. 머지·PR·공개 릴리스까지 최신화할 것.
- **Decisions**:
  ① SDK의 기본 바이너리 탐색에 의존하지 않고 `pathToClaudeCodeExecutable`를 **명시 전달**
     — SDK는 자기 모듈 위치(`import.meta.url`) 기준으로 resolve하는데 패키징 시 그 위치가
     `app.asar` 내부라 구조적으로 틀린 경로가 나온다
  ② 후보 경로 순서를 **unpacked 우선**으로. `existsSync`가 asar 내부 경로에 `true`를
     주므로 순서가 곧 결과다
  ③ 경로 계산을 순수 함수(`vendoredClaudeBinaryCandidates`)로 분리해 packaged/dev/win32를
     테스트로 고정
  ④ 릴리스는 기존 관행대로 `v*` 태그 푸시 → `build.yml`이 전 플랫폼 발행
- **Constraints**: Electron은 `fs`를 asar-aware하게 패치하지만 `child_process`는 패치하지
  않는다 — 이 비대칭이 버그의 본질이자, 앞으로 asar 안에서 무언가를 spawn하려는 모든
  코드에 동일하게 적용되는 제약. 로컬 Node가 20.12라 `npx vitest run`은 기본 jsdom
  환경에서 `ERR_REQUIRE_ESM`로 전부 실패(이 세션과 무관한 기존 문제) — electron 쪽
  테스트는 `--environment node`로 우회, CI(Node 22)에서는 정상 통과.

## Timeline

### 2026-08-08
**Focus**: `spawn ENOTDIR` 원인 규명 → 수정 → PR #16 머지 → 설치본 교체 → v1.7.3 공개 릴리스
- **원인 확정(추측 아님)**: 압축된 `sdk.mjs`에서 실제 해석 코드를 찾아냄 —
  `pathToClaudeCodeExecutable`가 없으면 `createRequire(fileURLToPath(import.meta.url))`로
  `@anthropic-ai/claude-agent-sdk-darwin-arm64/claude`를 resolve. 패키징 시 결과가
  `.../Resources/app.asar/node_modules/.../claude`. 이 경로를 node로 직접 spawn해
  `ENOTDIR` 재현 — `app.asar`는 디렉토리가 아니라 파일이므로 경로 중간에 파일이 낀 꼴
- **설정은 이미 정상이었음**: `asarUnpack`이 맞게 걸려 있어 실제 242MB 바이너리는
  `app.asar.unpacked/`에 실행권한·hardened runtime 서명까지 온전히 존재했고 직접 실행하면
  `2.1.211 (Claude Code)`가 뜬다. 문제는 **SDK가 그쪽을 안 보고 asar 쪽을 봤다**는 것
- **수정**: `vendoredClaudeBinaryCandidates(appPath, platform, arch)` 순수 함수로 분리하고
  `app.asar` → `app.asar.unpacked` 리라이트를 **첫 후보**로. dev엔 asar가 없어 후보 1개.
  `query()`에 `pathToClaudeCodeExecutable` 명시 전달(못 찾으면 SDK 탐색으로 fallback).
  테스트 3개(packaged/dev/win32)
- **문서 정정**: `docs/ai-providers.md`의 "SDK가 vendored 바이너리를 알아서 찾는다"는
  서술이 곧 이 버그의 원인 — 정정하고 함정을 명시적으로 기록
- **릴리스**: PR [#16] CI 9/9 pass → 머지(main 1.7.3) → `npm run build:mac`(Developer ID
  서명) → `/Applications/Vibecut.app` 1.7.1→1.7.3 교체(구버전은 삭제 않고 휴지통 보관,
  강제 종료 대신 AppleScript `quit`) → 설치본에서 선택 경로 재현 검증(spawn 성공,
  `2.1.211`) → `v1.7.3` 태그 푸시 → 전 플랫폼 빌드 4/4 성공, 자산 6종 발행(Latest)
- 랜딩은 무수정 — 다운로드 버튼이 GitHub API로 최신 릴리스 자산을 런타임에 찾아가는
  구조라 릴리스 발행만으로 자동 최신화

**Learned**: 개발 환경에서 재현되지 않는 버그는 "환경 차이"가 아니라 **패키징이 만드는
구조 차이**를 의심해야 한다 — asar는 파일이면서 디렉토리처럼 보이는 물건이고, Electron이
`fs`만 asar-aware하게 패치했기 때문에 `existsSync`는 참인데 `spawn`은 실패하는 어긋난
세계가 생긴다. 이 비대칭 위에서는 "존재 확인 후 사용"이라는 평소의 안전 패턴이 오히려
틀린 경로를 확정시킨다. 재현 스크립트 한 줄(`spawnSync(asar내부경로)`)이 추측 몇 겹보다
빨랐다.

## Pending
- [ ] 설치본에서 AI 채팅 end-to-end 실확인 — 이번엔 경로 해석까지만 검증했고 실제로 앱을
      열어 메시지를 보내보는 확인은 미실시(GUI 조작 필요)
- [ ] Homebrew cask·winget에 v1.7.3 반영 — 자동 트리거가 아니라 `workflow_dispatch` 수동
      실행(AUR·nix는 release published에 자동으로 따라감)
- [ ] 로컬 vitest 환경 정상화 — Node 22로 올리면 `npx vitest run` 전체가 복구됨
      (현재 jsdom `ERR_REQUIRE_ESM`로 전 스위트 실패, 이 세션과 무관한 기존 문제)

### 이월 (closed 유닛 [[2026-07-16-ai-editing-assistant]]에서)
- [ ] Codex/Gemini 실기기 검증 — 두 CLI 모두 로컬 미설치라 spawn 경로 미확인
- [ ] A4 restyle_webcam 실검증 + Lucy Pro 단가(~$0.15/s) 명시 의무
- [ ] A5 웹캠 로컬 배경 효과(설계 확정, 미구현)
- [ ] 자막·효과·speed 램프 재시작 후 실검증 묶음
- [ ] 기존 프로젝트 자막 크기 1회 재조정(1080p 기준 px 전환 후속)
- [ ] 내보내기(export) 트리거 툴 검토

## Notes
관련: [[2026-07-16-ai-editing-assistant]](2026-08-08 closed — 기능 구축 서사),
[[2026-07-16-open-source-release-plan]](릴리스·홍보 서사).
릴리스 파이프라인: `v*` 태그 푸시 → `build.yml` 전 플랫폼 발행 → release published가
`aur-publish`·`bump-nix-package` 자동 트리거. Homebrew·winget은 수동 dispatch.
