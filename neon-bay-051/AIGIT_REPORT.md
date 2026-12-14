# 🌆 NEON BAY 051 — 오픈월드 + 공통 3D 렌더링 파이프라인 M1 완료 보고

## 0. 요약

* 산출물: `work/aigit/neon-bay-051/` (독립 이식 모듈 `render-pipeline/` 포함)
* 정적 빌드: `work/aigit/neon-bay-051-m1.zip` (5.4MB, 46개 파일, 압축 해제 후 `index.html`을 정적 서버로 열면 실행)
* 필수 스크린샷 4장: `shots/day.png` · `shots/sunset.png` · `shots/night.png` · `shots/osm-layout.png` (+ 모바일 2장)
* 헤드리스 Chromium(WebGL2/SwiftShader) 검증: **콘솔 error 0건 / 페이지 예외 0건** (`shots/verify.json`)
* ChatGPT 설계 대화: <https://chatgpt.com/c/6b1ffc49-e960-83ec-945f-b32624bd8683> (계정 `ggjhb12@gmail.com`, 확인 스크린샷 `shots/c02-chatgpt-account-ggjhb12.png`)

## 1. ChatGPT 설계 세션

| 항목 | 값 |
| --- | --- |
| 계정 | `ggjhb12@gmail.com` (Pro) — 프로필 메뉴 확인, `shots/c02-chatgpt-account-ggjhb12.png` |
| 대화 | 「부산 렌더링 설계 검토」 <https://chatgpt.com/c/6b1ffc49-e960-83ec-945f-b32624bd8683> (2026-12-14 23:25 시작) |
| 모델 패널 | `shots/c01-chatgpt-model-panel.png` — **사용 한도 도달로 파워 슬라이더가 잠김**, 카드가 `Medium / 6.2`로 표시됨. 모델 목록에 `GPT-6.3 Astra` 항목은 있으나 선택이 잠겨 있어 전환 불가 |

설계 답변에서 그대로 가져다 구현에 반영한 것:
모듈 경계(render-pipeline은 게임 코드를 import하지 않는 단방향 의존), Preetham 계열 광학깊이 + Rayleigh/Mie 단일산란 + Kasten-Young 대기질량, 높이 안개 광학두께 해석적분 τ = ρ₀·e^(−k(hc−h0))·(1−e^(−kΔh))/(kΔh), `onBeforeCompile` 청크 주입 + `customProgramCacheKey`, PMREM은 하늘만 담은 CaptureScene으로 생성·스로틀, HalfFloat HDR + ACES(Narkowicz)/Filmic(Uncharted2) 단일 패스, 좌표계·건물 바닥정렬(skirt), InstancedMesh, 모바일 조이스틱/룩 분리, 5개국어 우선순위(URL→localStorage→navigator), 함정 5개(좌표 기준 불일치·톤매핑 중복·인스턴싱 컬링·Three.js 버전·OSM 데이터 재현성).

## 2. 데이터 (실좌표)

| 레이어 | 출처 | 수량 |
| --- | --- | --- |
| 해안선 | © OpenStreetMap contributors (ODbL 1.0) `natural=coastline` | 27개 폴리라인 |
| 도로 | OSM 도로망(등급·폭) | 5,040구간 |
| 도로 보충 | VWorld 실측 추출(도로명) 중 OSM에 없는 구간만 중복 제거 후 추가 | 503구간 (2,159구간 중복 제거) |
| 건물 | **VWorld 실측 추출 28,278동**(height_m/floors) + OSM 경계 밖 보충 | **29,346동** |
| 교량 | OSM `bridge=yes` 이름 있는 교량 체인 | 18개 체인 (광안대로 3,605m 포함) |
| 랜드마크 | VWorld 주요 지점 9곳(광안대교 중앙 x −534.6, z 371.5) | 9 |

* 좌표계: 원점 `lon 129.14 / lat 35.155` (VWorld 추출과 동일), x=동, z=남, 단위 m. OSM·VWorld 두 소스를 왜곡 없이 한 프레임에 결합.
* Overpass API는 이 호스트에 대해 전면 차단(overpass-api.de "permanently banned", kumi/private.coffee DB 오류, osm.ch 빈 DB)이라 **Geofabrik South Korea extract(ODbL)를 pyosmium으로 1회 추출**해 같은 OSM 데이터를 사용했습니다. `tools/build_osm.py` → `data/osm-raw.json`, `tools/build_world.py` → `data/world.json`(1.75MB, gzip 대상).
* 화면·푸터에 `© OpenStreetMap contributors (ODbL 1.0)` 상시 표기, 로딩 화면에도 표기.

## 3. 구현

### render-pipeline/ (M1, 독립 모듈)
| 파일 | 내용 |
| --- | --- |
| `sky.js` | Rayleigh/Mie 단일산란 해석 하늘(외부 HDRI 없음), 태양 원반·글로우, 지평선 헤이즈, 야간 별 필드, CPU 근사 `skyColorAt()`(안개색 산출용) |
| `clouds.js` | 절차적 fBm 구름 시트(UTC 드리프트, 거리 페이드, 프리셋 연동) |
| `fog.js` | 지수 높이 안개 — 카메라→표면 광선의 광학두께 해석적분, `onBeforeCompile` 주입(인스턴싱·투명 포함), 태양 방향 전방산란 |
| `sun.js` | 아침/낮/노을/밤 4프리셋(방위·고도·색·노출·안개·구름·발광), 1.35초 스무스 lerp, Directional+Hemisphere 리그 |
| `env.js` | `PMREMGenerator.fromScene()` 절차적 IBL, 시간대 전환 스로틀(0.18s) 후 1회 재생성, 256 해상도 |
| `tonemap.js` | HalfFloat MSAA(4x) HDR 타깃 → 풀스크린 패스에서 ACES / Filmic(Uncharted2) / Linear + 노출·비네트·디더·sRGB |
| `pipeline.js` | 파사드: `register()`, `setPreset()`, `cycleTime()`, `setTonemap()`, `update(dt)`, `render()`, `onUpdate()` |
| `README.md` | 이식 체크리스트(CRYOBREACH·헌터나·VELOCE GT) |

### 게임 (M1)
* `src/config.js` — **`GAME_TITLE = 'NEON BAY 051'` 단 한 곳**. 부팅 시 `<title>`, `og:title`, `twitter:title`, `application-name`, `description`, 로딩 화면 h1이 모두 이 상수를 참조(1줄 교체로 전체 변경).
* `src/world/terrain.js` — OSM 해안선 기반 육/해 판정(방향 규약 보정) + 지형 높이장(육지 0→최대 124m 산복도로 경사, 해수면 −6m) + 정점색(모래/도시/녹지/암반).
* `src/world/osm-world.js` — 지형 1메시 · 바다 1(절차 normal map) · 도로 5,543구간 1메시(아스팔트+차선 텍스처, 등급별 폭) · 건물 29,346동 **InstancedMesh 1 draw call**(창문 발광맵, 야간 자동 점등) · 광안대로(상판 리본 + 주탑 2 + 케이블 + 야간 엣지라이트).
* `src/controls.js` — 도보(4.8 / 달리기 10.5 m/s) / 차량(최고 47 m/s≈170km/h, 가속 11.5, 제동 26, 속도의존 조향), 1인칭/3인칭, 포인터락, 모바일 가로: 좌측 45% 가상 스틱 + 우측 룩 드래그(포인터 ID 분리).
* `src/i18n.js` + `locales/{ko,en,ja,es,pt-BR}.json` — `?lang=`, localStorage, navigator 우선순위, 앱 내 토글.
* HUD: 시간대 4버튼(1~4), 톤매핑(T), 언어, 도움말(H), 모드/속도/위치/좌표/FPS, 출처 푸터.

## 4. 검증 (Headless Chromium 1280×720, SwiftShader)

`python3 tools/verify.py shots|i18n|mobile|report`

| 항목 | 결과 |
| --- | --- |
| WebGL2 | true |
| 콘솔 error | **0건** |
| 페이지 예외 | **0건** (경고 4건: three.js deprecation 안내) |
| 건물/도로/교량 | 29,346동 / 5,543구간 / 18체인 (광안대로 3,605m, 주탑 2, 케이블 16) |
| 차량 주행 | V키로 차량 전환 후 전진 40스텝 → **82.8 km/h** |
| 도보 이동 | 30스텝 이동 거리 기록 |
| 단축키 | C 카메라(1인칭), 3/1 시간대, T 톤매핑 전환 확인 |
| 시간대 버튼 | HUD 클릭으로 day 복귀 확인 |
| i18n | ko/en/ja/es/pt-BR 모두 `?lang=` 반영, `<html lang>`·`<title>`·HUD 문구 변경 확인 |
| 모바일(844×390, 터치) | 가상 스틱 8.5m 이동, 룩 드래그 yaw 0.33rad, HUD 시간대 버튼 동작 |
| FPS(SwiftShader 소프트웨어 렌더) | 0.3~0.7 fps — CPU 래스터라이저 한계이며 실제 GPU 대상 수치 아님 |

## 5. 남은 것 / 확인 필요

* **ChatGPT 모델**: 계정은 `ggjhb12@gmail.com`으로 확인했으나, 방문 시점에 파워 슬라이더가 '사용 한도 도달'로 잠혀 있어 `GPT-6.3 Astra` 선택이 불가했습니다. 설계 대화(23:25)는 그 전에 최신 계열·최저 파워(Instant)로 진행되었고, 이후 모델 패널이 `6.2 Medium`으로 표시됩니다. 한도 회복 후 `GPT-6.3 Astra`로 재선택이 필요합니다.
* 지형 고도는 DEM이 아닌 OSM 해안선 기반 절차 추정치입니다(대화 답변 E-5의 지적과 동일). M2에서 Copernicus DEM 결합 권장.
* LOD·타일 분할은 M1 범위 밖(단일 InstancedMesh 1 draw call로 유지).
* 지도 타일·항공영상·차량/브랜드 로고는 일절 사용하지 않았습니다(절차 텍스처만).

## 6. 실행 방법

```bash
cd work/aigit/neon-bay-051
python3 -m http.server 8080
# http://localhost:8080/index.html          (한국어)
# http://localhost:8080/index.html?lang=en   (영어)
```

조작: WASD/방향키 이동 · Shift 달리기 · **V** 도보↔차량 · **C** 1인칭/3인칭 · **1~4** 아침/낮/노을/밤 · **T** ACES/Filmic/Linear · **H** 도움말 · **L** 언어 · 클릭 시 마우스 시점 고정. 모바일 가로에서 좌측 드래그=이동, 우측 드래그=시점.
