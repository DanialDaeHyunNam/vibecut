# AI 채팅 패키징·릴리스 — 설치본 전용 버그와 모델 카탈로그

**Participants**: Dan, claude

## Summary
AI 채팅을 **사용자 손에 도달하는 형태로** 유지하는 유닛 — 개발 환경에서는 재현되지 않고
패키징된 설치본에서만 드러나는 버그, 그리고 모델 출시를 따라가는 카탈로그 관리.
기능 구축 서사인 [[2026-07-16-ai-editing-assistant]](8세션, 2026-08-08 종료)를 이어받아
배포·검증 관점으로 성격을 바꿔 시작했다.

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
- **Decisions(2026-08-08 연속 세션 추가)**:
  ⑤ 모델 목록은 **하드코딩 유지**. 동적 조회(Models API)는 구독 인증이라 API key가 없고,
     조회되더라도 사용자 구독에 없는 모델까지 나열하게 된다. 피커는 큐레이션된 라벨·순서가
     오히려 장점
  ⑥ 새 모델이 나와도 **은퇴 모델을 즉시 지우지 않는다** — Opus 4.8은 Opus 5의 거부 시
     공식 폴백 대상이라, 피커에 남겨 사용자가 직접 우회할 수 있게 한다
  ⑦ 기본값(`isDefault`) 변경에 **강제 마이그레이션을 붙이지 않는다** — 사용자가 명시적으로
     고른 값을 덮어쓰는 셈이라, 저장값이 없는 사용자에게만 적용되게 둔다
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

### 2026-08-08 (연속 세션)
**Focus**: Opus 5 출시 반영 → v1.7.4 릴리스. 모델 최신화가 어떤 종류의 작업인지 확정
- **먼저 실측해서 작업 성격을 확정**: 새 모델 반영이 데이터 변경인지 SDK 업그레이드인지가
  불분명했다. 이미 배포된 v1.7.3의 번들 CLI 바이너리(2.1.211, 7월 21일 빌드)에
  `--model claude-opus-5`를 직접 넣어보니 그대로 동작 → **모델 해석은 서버 측**이고
  SDK 버전업·네이티브 재빌드가 필요 없음이 확정됐다
- 실패 모드도 확인: `claude-opus-99`는 "It may not exist or you may not have access to it"
  라는 읽을 수 있는 메시지를 반환(조용한 실패 아님). 목록에서 모델을 빼는 것도 안전 —
  `useAiChat.ts:256`이 저장값을 목록과 대조해 없으면 `isDefault`로 폴백
- `MODELS`에 `claude-opus-5` 추가 + 기본값 이관. Opus 4.8은 교체가 아니라 **기본값만 해제**
  하고 목록에 유지(Decisions ⑥). 판단 근거 3줄을 `MODELS` 주석으로 코드에 박아
  다음 모델 출시 때 같은 조사를 반복하지 않게 함
- v1.7.4 발행(PR #18, CI 9/9) → 전 플랫폼 자산 6종 → 로컬 설치본 1.7.3→1.7.4 교체
- Codex·Gemini 프로바이더는 미변경 — 사용자 설치 CLI에 가용성이 묶여 있고 둘 다 로컬
  미설치라 검증 불가

**Learned**: "최신화 어떻게 할까"류 질문은 **작업의 성격부터 실측으로 확정**하는 게 답의
절반이었다. 명령 두 줄(정상 ID·엉터리 ID를 배포된 바이너리에 직접 투입)로 "SDK를 올려야
하나, 바이너리를 다시 말아야 하나"가 전부 해소되고 한 줄 편집으로 줄었다. 그리고 그
결론은 코드 주석으로 남겨야 재사용된다 — 다음 사람이 같은 자리에서 같은 의심을 시작하기
때문. 부수적으로, `asar extract-file`은 리다이렉트를 무시하고 cwd에 쓴다(세션 초반 레포
루트를 더럽힌 원인) — 검증용 추출은 같은 명령 안에서 정리까지 묶어야 한다.

## Pending
- [ ] 설치본에서 AI 채팅 end-to-end 실확인 — 경로 해석과 모델 목록까지만 검증했고 실제로
      앱을 열어 메시지를 보내보는 확인은 미실시(GUI 조작 필요). 기존 사용자는 저장된 모델이
      이기므로 Opus 5를 쓰려면 피커에서 직접 선택 필요
- [ ] Homebrew cask·winget에 최신 릴리스 반영 — v1.7.3·v1.7.4 둘 다 미반영. 자동 트리거가
      아니라 `workflow_dispatch` 수동 실행(AUR·nix는 release published에 자동으로 따라감).
      릴리스마다 쌓이는 항목이라 릴리스 체크리스트에 넣는 편이 낫다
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
랜딩(`site/index.html`)은 릴리스마다 손댈 필요 없음 — 다운로드 버튼이 GitHub API로 최신
릴리스 자산을 런타임에 조회한다(버전 하드코딩 없음).

모델 카탈로그 위치: `electron/ai/providers/*.ts`의 `MODELS` 배열(프로바이더별 1개).
Claude 쪽 갱신은 한 줄 편집이며 그 근거는 `claudeCode.ts`의 `MODELS` 주석에 있다.
