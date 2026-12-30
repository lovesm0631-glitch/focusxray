# Focus X-Ray

**내보내기 전에, 먼저 엑스레이. — axe가 0건이라고요? 이제 Tab을 눌러보세요.**

Focus X-Ray는 실제 헤드리스 Chromium 브라우저로 페이지를 열어 **Tab 키를 한 번씩 누르며** 포커스 전/후 픽셀을 비교하고, 자동 규칙 검사기들이 볼 수 없는 것들을 판정합니다. **WCAG 2.4.7(포커스 표시)**, **2.4.11(포커스 가려짐)**, **2.4.13(포커스 표현)**, **1.4.11(비텍스트 명도 대비)** 그리고 탭 순서·키보드 트랩까지. 스톱마다 증거가 남습니다: 전 | 픽셀 차이 | 후 이미지, 라벨이 붙은 필름스트립, JSON, PR 코멘트용 Markdown, 자체 완결 HTML 리포트.

- 🌐 **웹 + Report Studio (탭 안에서 100% 로컬):** https://focusxray.vercel.app/ko · English: https://focusxray.vercel.app · Studio: https://focusxray.vercel.app/ko/studio
- 📦 **CLI (GitHub에서 바로 실행 — 아직 npm에 발행되지 않음):** `npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000`
- 🐙 **소스:** https://github.com/lovesm0631-glitch/focusxray
- 🧹 **형제 도구 — 안 쓰는 CSS:** [CSS X-Ray](https://cssxray.vercel.app) (https://github.com/lovesm0631-glitch/cssxray)는 실제 브라우저로 정말 지울 수 있는 CSS 규칙을 찾아 줍니다.

---

## axe가 못 보는 것

| 기준 | 수준 | Focus X-Ray가 측정하는 것 |
| --- | --- | --- |
| **2.4.7 포커스 표시** | A | 실제 Tab 입력 → 포커스 계산 스타일과/또는 요소 주변 픽셀이 변했는가? 변화 없음 = 위반. |
| **2.4.11 포커스 가려짐 (최소)** | AA | 포커스 후 요소 위 7 × 5 격자에 `document.elementFromPoint` 히트 테스트를 해 스티키 헤더·고정 바·모달·오버레이가 덮고 있는지 찾습니다. 100% 가림 = 위반, 부분 가림 = 주의(2.4.12 AAA에서도 문제). |
| **2.4.13 포커스 표현** | AAA | 바뀐 픽셀 면적 ÷ 요소 둘레 = 유효 표시 두께(**2 CSS px 이상** 필요). 전/후 픽셀 대비와 계산된 outline·box-shadow·border 색 대비가 **3:1 이상**이어야 합니다. |
| **1.4.11 비텍스트 명도 대비** | AA | 포커스 표시 색과 인접 배경의 대비(계산 스타일 + 샘플링 픽셀): **3:1 미만** = 위반. |
| **탭 순서** | 권장 | 양수 `tabindex`와 DOM 순서를 거스르는 이동. |
| **키보드 트랩** | A | Tab을 반복해도 같은 요소에 머물면 트랩으로 보고하고 탐색을 멈추며 CI를 실패시킵니다. |

axe-core 메인테이너들도 axe에 **눈에 보이는 포커스 표시를 검사하는 규칙이 없다**고 밝혔습니다(이슈 `dequelabs/axe-core#4262`). Lighthouse와 pa11y도 검사하지 않으며 axe DevTools Pro IGT는 유료입니다. Focus X-Ray는 실제 키 입력과 실제 픽셀로 이 한 가지 일을 제대로 합니다.

### 비슷한 도구와의 차이

- **telerik/keylens** (2★)는 실제 브라우저에서 Tab을 눌러 키보드 트랩을 보고하지만, 전/후 픽셀 차이·2.4.11 오버레이 히트 테스트·3:1 표시 대비 측정·필름스트립·베이스라인 비교가 없습니다.
- **A11y-Pulse/audits** (22★, 패키지당 주간 다운로드 약 540회)는 별도 AST/DOM 검사를 제공합니다. Focus X-Ray는 픽셀 수준 증거, 가린 요소의 이름, 라벨이 붙은 필름스트립, 하나로 합친 JSON/Markdown/HTML 리포트, 신규/해결/유지 베이스라인 비교를 하나의 CLI에 담았습니다.
- **axe-core / pa11y / Lighthouse**는 나머지 100여 개 WCAG 규칙에 여전히 훌륭합니다. 그대로 쓰고, 키보드 포커스에는 Focus X-Ray를 더하세요.

## 빠른 시작

Focus X-Ray는 **아직 npm에 발행되지 않았습니다**(`npx focusxray`는 404). 그래서 CLI는 GitHub에서 바로 설치·실행합니다(Node 20+ 필요). 첫 실행 때 패키지 `prepare` 스크립트가 `lib/`를 빌드합니다.

```bash
# 로컬 개발 서버
npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000

# 로컬 폴더나 HTML 파일 (임시 localhost 포트로 서빙)
npx --yes github:lovesm0631-glitch/focusxray ./dist
npx --yes github:lovesm0631-glitch/focusxray ./index.html

# 모바일 뷰포트, 한국어 리포트
npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000 --viewport 390x844 --lang ko

# 베이스라인 저장 후 CI에서는 신규 항목만 게이트
npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000 --save-baseline focusxray-baseline.json
npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000 --baseline focusxray-baseline.json --fail-on new
```

저장소를 직접 받아서 쓰려면 `git clone https://github.com/lovesm0631-glitch/focusxray.git && cd focusxray && npm install` — `lib/`가 로컬에 빌드되고, 그 폴더 안에서 `npx focusxray http://localhost:3000`(또는 `node lib/cli/index.js …`)가 동작합니다.

### CLI용 브라우저

`playwright-core`는 브라우저를 내려받지 않습니다. `npx playwright install chromium`을 실행하거나 `FOCUSXRAY_CHROME`로 Chromium/Chrome 실행 파일을 지정하세요. `~/.cache/ms-playwright`에 캐시된 Playwright Chromium은 자동으로 찾습니다.

## CLI가 만드는 것 (`--out`, 기본 `./focusxray-out`)

| 파일 | 내용 |
| --- | --- |
| `focusxray.json` | 기계 판독용 전체 리포트: 스톱별 전/후 계산 스타일, 스타일 변화, 픽셀 측정값, 가린 요소, 기준 판정, 이슈, 탭 정보, 베이스라인 비교. 증거 합성 이미지는 기본으로 data URL로 내장(`--no-embed`면 상대 경로). |
| `focusxray.md` | PR 코멘트 / GitHub Job Summary용 Markdown. |
| `focusxray-report.html` | 자체 완결 HTML 리포트(스크립트·외부 리소스 없음) — 아무 브라우저에서 PDF로 인쇄 가능. |
| `filmstrip.png` | 모든 탭 스톱을 라벨(판정·요소·실패 기준)과 함께 담은 필름스트립. |
| `stops/stop-01.png` | 스톱별 전 \| 자홍색 픽셀 차이 \| 후 합성 이미지. |
| `stops/stop-01-before.png` `-focus.png` `-diff.png` | 같은 스톱의 원본 해상도 크롭. |

번들 픽스처의 터미널 요약 예시:

```
Focus X-Ray 0.1.0 · tests/fixtures/site · 1280×800
  Score 88/100 (FAIL) · 13 tab stops · 5 failures · 2 warnings · 9 passing stops
  2.4.7 Focus Visible: 1 fail · 0 warn · 12 pass · 0 n/a
  2.4.11 Focus Not Obscured (Minimum): 1 fail · 1 warn · 11 pass · 0 n/a
  2.4.13 Focus Appearance: 2 fail · 1 warn · 9 pass · 1 n/a
  1.4.11 Non-text Contrast: 1 fail · 0 warn · 11 pass · 1 n/a
  ✗ #06 2.4.7 #no-ring — No visible focus change was detected …
  ✗ #11 2.4.11 #under-header — Focused element is entirely hidden by header.site-header (sticky) …
```

### CLI 옵션

```
--out <dir>             출력 폴더 (기본 ./focusxray-out)
--max-stops <n>         최대 Tab 입력 횟수 (기본 30)
--viewport <WxH>        테스트할 뷰포트 (기본 1280x800, 모바일은 390x844 등)
--baseline <file>       이전 focusxray.json과 비교 (신규 / 해결 / 유지)
--save-baseline <file>  이번 focusxray.json을 베이스라인 파일로도 저장
--fail-on <mode>        CI 게이트: any | critical(2.4.7 / 2.4.11 / 키보드 트랩) | new(베이스라인 필요) | none
--lang <en|ko>          리포트 언어 (기본 en)
--json                  전체 리포트 JSON을 표준출력으로
--quiet                 콘솔 출력 최소화
--no-embed              focusxray.json에 증거 이미지를 data URL로 내장하지 않음
--timeout <ms>          페이지 탐색 타임아웃 (기본 30000)
--wait <ms>             로드 후 첫 Tab 전 추가 대기 (기본 300)
```

종료 코드: `0` 성공 · `1` 오류 · `2` CI 게이트 실패.

`--fail-on any`는 **위반(fail)**에서만 실패합니다. 주의(warn — 부분 가려짐, 표시가 일부 가려 측정이 불완전함, 양수 `tabindex`, DOM 순서 역전)는 CI를 실패시키지 않습니다. `--fail-on critical`은 2.4.7·2.4.11·키보드 트랩을 봅니다.

## GitHub Action

`action.yml`은 컴포지트 액션입니다. Chromium과 Focus X-Ray를 GitHub에서 설치하고 CLI를 실행한 뒤, Markdown을 Job Summary에 쓰고, PR 코멘트(`comment: true`)를 달고, 출력 폴더 전체를 아티팩트로 올린 다음, CLI 종료 코드로 잡을 실패시킵니다.

```yaml
permissions:
  contents: read
  pull-requests: write

jobs:
  focus:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: lovesm0631-glitch/focusxray@main
        with:
          url: https://preview.example.com
          baseline: focusxray-baseline.json
          fail-on: new
          language: ko
```

입력: `url`(필수), `out`, `max-stops`, `viewport`, `baseline`, `save-baseline`, `fail-on`, `language`, `comment`. 데스크톱+모바일 두 잡 예시는 [`docs/github-action-example.yml`](docs/github-action-example.yml)에 있습니다.

## 베이스라인 워크플로

- 같은 선택자 + 같은 기준 코드 = 같은 이슈 지문(fingerprint).
- `--baseline old.json`은 JSON에 `baseline: { new, fixed, unchanged, scoreDelta, stopCountDelta }`를 추가하고 HTML/Markdown 리포트에 비교 섹션을 넣습니다.
- `--fail-on new`는 현재 이슈가 모두 베이스라인에 있으면 통과, 새 이슈가 나타나면 실패합니다.
- `--save-baseline file.json`은 이번 실행 리포트를 다음 베이스라인으로 저장합니다.

번들 샘플(현재 페이지 vs 이전 페이지): **신규 4 · 해결 6 · 유지 3 · 점수 85 → 88 (+3)**.

## Report Studio (웹, 100% 로컬)

https://focusxray.vercel.app/ko → **Report Studio 열기**(`/ko/studio`, `/studio`). 번들 픽스처에 CLI를 실행해 만든 내장 샘플이 열리며, 파일 선택이나 붙여넣기로 내 `focusxray.json` / 베이스라인을 불러올 수 있습니다.

- 점수·KPI 카드·WCAG 기준 카드, 스톱으로 바로 이동하는 발견 항목 목록.
- 스톱별 증거(전 | 차이 | 후), 위반·주의·통과·기준별 필터, 측정값, 스타일 변화, HTML 스니펫.
- **베이스라인 비교** 탭: 신규 / 해결 / 유지와 점수 변화.
- **화이트라벨 내보내기** 탭: 에이전시명·고객명·작성자·날짜·표지 메모·강조 색·출처 문구 토글·발견 항목만 옵션. iframe 미리보기, 자체 완결 **HTML** 다운로드, **인쇄 / PDF로 저장** 인쇄 창, **비교 HTML** 다운로드, 현재 JSON 다운로드.
- **Pro 활성화** 상자: `/api/verify-license` 호출(fail-closed). Pro($9 한 번, 체크아웃 준비 중)는 출처 문구를 제거하고 이 브라우저에 에이전시 정보를 기억합니다. Report Studio는 키 없이도 지금 모두 사용할 수 있습니다.
- 파일은 탭을 떠나지 않으며, 이 사이트에는 분석·추적 스크립트가 없습니다.

`/api/verify-license`는 Vercel Node 함수입니다: `GUMROAD_PRODUCT_ID`와 `PRO_COOKIE_SECRET`이 없으면 `GET { configured: false }`, `POST 422 not_configured`로 응답합니다. 설정되면 Gumroad로 확인하고 환불·지불 취소·종료 구매를 거부하며 키당 3대 기기로 제한하고 서명된 http-only `fx_pro` 쿠키를 설정합니다(키 자체는 저장 안 함). 테스트 키 훅은 `VERCEL_ENV=production`에서 꺼집니다.

## 무료 vs Pro

| | 무료 | Pro — $9 한 번 (체크아웃 준비 중) |
| --- | --- | --- |
| CLI + GitHub Action (Tab 이동, 픽셀 차이, 베이스라인 비교, JSON/Markdown/HTML/필름스트립) | ✅ MIT 라이선스 | ✅ |
| Report Studio: 보기, 베이스라인 비교, HTML 내보내기, 인쇄 → PDF | ✅ 이 탭에서 | ✅ 이 탭에서 |
| 고객 리포트에서 “Generated with Focus X-Ray” 문구 제거 | — | ✅ |
| 이 브라우저에 에이전시·작성자 정보 기억 | — | ✅ |
| 라이선스 | MIT CLI + 무료 스튜디오 | 1인 좌석, 상업적 사용 포함 |

아직 Gumroad 상품 링크는 없습니다 — Pro 체크아웃은 별도 단계에서 열리고, 이 사이트에서는 결제를 받지 않습니다.

## 동작 방식

1. **실행** — `playwright-core`로 헤드리스 Chromium을 선택한 뷰포트(기본 1280×800, devicePixelRatio 1)로 띄웁니다. 첫 Tab 전에 포커스 가능한 모든 후보의 비포커스 계산 스타일과 DOM 순서를 스냅샷합니다.
2. **스톱마다 Tab 한 번** — 실제 `page.keyboard.press('Tab')`이며 스톱 사이 이동에 `element.focus()`를 쓰지 않습니다. 포커스된 스크린샷을 찍고 활성 요소(태그, 접근성 이름, 고유 CSS 선택자, 박스, DOM 순서, `tabindex`, 포커스 후 계산 스타일)를 읽고, 가려짐을 찾기 위해 요소 위 7 × 5 격자를 히트 테스트합니다.
3. **같은 스크롤 위치에서 비포커스 상태 캡처** — 포커스된 요소를 잠깐 blur하고 두 번째 스크린샷을 찍은 뒤, 스크롤 없이 다시 focus하고 다음 실제 Tab을 이어 갑니다. 스크롤로 인한 거짓 차이를 막고 이 요소의 포커스 변화만 분리합니다.
4. **픽셀 차이** — 크롭 = 요소 박스 + 16px(뷰포트로 제한). 채널 차이가 24를 넘는 픽셀이 표시 마스크가 되고, 바뀐 픽셀 ÷ 둘레 = 유효 두께, 전/후 픽셀 대비 = 픽셀 대비, 계산된 outline·box-shadow·border·배경·색 변화 = 스타일 대비를 줍니다. 보고되는 대비는 둘 중 큰 값입니다.
5. **판정** — `src/core/analyze.ts`의 결정적 규칙이 스톱별 통과/주의/위반/해당 없음, 0–100 가중 점수(통과 1, 주의 0.5, 위반 0, 해당 없음 제외), 이슈 지문, 베이스라인 비교를 만듭니다.
6. **증거** — 스톱별 전 | 자홍색 차이 | 후 합성 이미지, 같은 Chromium이 렌더링한 라벨 필름스트립, Markdown, 자체 완결 HTML 리포트.

## 개인정보·보안

- **CLI:** 내 컴퓨터에서만 실행되고 스스로 네트워크 요청을 하지 않으며 `--out`에만 씁니다. 페이지 HTML은 어디로도 업로드되지 않습니다.
- **Report Studio:** JSON은 브라우저 `File` API로 읽어 이 탭에서 렌더링합니다. 업로드·계정·분석·추적 스크립트 없음.
- **라이선스 엔드포인트:** fail-closed, http-only 서명 쿠키, 키를 저장하지 않음. 리포트는 서버에 도달하지 않습니다.
- **리포트 출력:** HTML 리포트에는 스크립트·외부 스타일시트·원격 이미지가 없고 캡처된 모든 필드는 HTML 이스케이프됩니다.

## 솔직한 한계

- **보조 자료이지 인증이 아닙니다.** 캡처한 뷰포트와 Tab 경로만 검사합니다. 스크린리더·확대·특이 입력은 직접 확인하세요.
- **2.4.11 vs 2.4.12.** 2.4.11(AA)은 포커스된 컴포넌트가 완전히 가려질 때만 위반이며, 부분 가려짐은 2.4.12(AAA)에서 문제가 되므로 주의로 보고합니다. 뷰포트 클리핑은 작성자 콘텐츠 가려짐과 따로 보고합니다.
- **포커스 표시 휴리스틱.** CLI는 `document.activeElement`와 `:focus-visible` 일치에 의존합니다. iframe, shadow DOM 내부, 브라우저 크롬, 캔버스·비디오 내부는 추적하지 않으며, Tab이 iframe으로 들어가면 경고와 함께 멈춥니다.
- **전 상태 캡처.** 같은 스크롤 위치의 비포커스 픽셀을 찍기 위해 활성 요소를 blur → screenshot → refocus합니다. `blur`/`focus` 핸들러가 컨트롤을 없애거나 숨기는 페이지에서는 해당 스톱이 불완전하거나 탐색이 경고와 함께 일찍 멈출 수 있습니다.
- **대비는 근사.** 계산된 단색 배경·반투명 색·그라데이션·배경 이미지는 계산 스타일과 샘플링 픽셀로 근사합니다. 픽셀 대비는 바뀐 픽셀 대비의 중앙값을 씁니다.
- **2.4.13 두께.** 유효 두께 = 바뀐 면적 ÷ 요소 둘레입니다. 2px보다 두꺼운 outline, inset box-shadow, 전체 배경 변화는 통과하고, 조각나거나 끊긴 표시는 엄격한 둘레 면적 계산과 다를 수 있습니다. 부분 가려진 표시는 측정이 불완전하므로 주의가 됩니다.
- **전환·애니메이션**이 Tab 후 100ms에 아직 돌고 있으면 노이즈가 더해질 수 있습니다. 포커스 전환이 긴 페이지는 `--wait`를 늘리세요.
- **점수는 참고용.** 추세와 베이스라인 비교에 쓰고 공식 준수 선언으로 쓰지 마세요.

## 개발

```bash
npm install          # playwright-core, pngjs (+ esbuild, typescript)
npm run build        # lib/ (코어 + CLI) + dist/ (8페이지, 자산, API 함수)
npm run sample       # 픽스처에서 src/web/sample-report.json + sample-baseline.json 재생성
npm test             # 빌드 + 코어 단위 테스트 + SEO 테스트 + 라이선스 테스트
npm run test:cli     # tests/fixtures/site 대상 실제 CLI 12회 (헤드리스 Chromium)
npm run e2e          # Playwright E2E: 데스크톱 1280 + 모바일 360/390/412, 로컬 서버
npm run typecheck    # tsc --noEmit
npm run images       # og.png, og-en.png, favicon.ico 재생성 (Pillow + CJK 폰트 필요)
```

번들 픽스처 페이지: `tests/fixtures/site/index.html`(좋은 링, 표시 누락, 얇은 저대비 링, box-shadow 링, 스티키 헤더 가려짐), `legacy.html`(이전 버그 두 개가 있는 베이스라인), `trap.html`, `order.html`, `good.html`.

## 라이선스

MIT © lovesm0631-glitch. CLI와 GitHub Action은 무료 오픈소스이고, Report Studio는 브라우저에서 로컬로 실행됩니다.
