# ASHFALL — MERIDIAN / SURVIVAL

Aftershock(spawn.co/@mattshumer/aftershock) 스타일의 묵직한 전장 연출을 목표로 만든 **3D 좀비 서바이벌 웹게임**입니다.
빌드 도구·외부 CDN 없이 정적 파일만으로 동작하며(`file://` 더블클릭 실행 가능), three.js r160(로컬 `vendor/`) 위에서
HDR + ACES + 블룸 파이프라인, 파괴 가능한 엄폐물, 웨이브 좀비 AI, 모바일 가로 멀티터치를 구현했습니다.

## 실행

```bash
# 1) 그냥 열기
index.html 을 브라우저로 열기 (Chrome/Edge/Safari 최신, WebGL2 필요)

# 2) 로컬 서버 (권장: 모바일 테스트·캐시 회피)
python3 -m http.server 8080
# http://localhost:8080/index.html
```

- 언어: `?lang=ko|en|ja|es|pt-BR` (미지정 시 기기 언어, 한국어 기본). 타이틀/일시정지에서 변경 가능.
- 모바일 강제 모드: `?mobile=1`.

## 조작

### PC
| 입력 | 동작 |
|---|---|
| `W A S D` | 이동 |
| 마우스 | 시점 (클릭 시 포인터 잠금) |
| **마우스 휠** | 조준 줌 (FOV 76° → 40°) |
| 좌클릭 | 사격 (소총 연사) |
| `R` | 재장전 |
| `1 2 3 4` | 소총 / 샷건 / 로켓 / 수류탄 |
| `G` | 수류탄 투척 |
| `Shift` | 질주 |
| `Space` | 회피 구르기 |
| `Esc` | 일시정지 |

### 모바일 (가로)
- 화면 왼쪽 = 가상 스틱 이동, 오른쪽 드래그 = 시점, `발사` 버튼 = 사격(누른 채 드래그하면 사격+시점 동시), `ZOOM`·`재장전`·`무기`·`G`.
- 세로로 돌리면 회전 안내가 뜹니다. 터치 입력은 `pointerId`/`touch identifier` 별로 역할을 고정하고 `touchcancel·blur·visibilitychange`에서 전부 초기화해 입력 고착을 막습니다.

## 게임 구성

- **좀비 3종**: 워커(100 HP · 1.35 m/s · 12 dmg), 러너(65 HP · 4.6 m/s · 8 dmg), 탱커/폭발형(450 HP · 30 dmg, 사망 시 폭발). 웨이브가 오를수록 러너·탱커 비율이 증가합니다(1~2 워커 100% → 11+ 워커 40 / 러너 42 / 탱커 18).
- **무기 3종 + 수류탄**: 소총(26 dmg · 30/210 · 히트스캔), 샷건(9펠릿 · 6/42), 로켓(직격 45 + 폭발 120 · 6.2 m), 수류탄(6.4 m · 130). 헤드샷 2.0배.
- **파괴 요소**: 나무 상자(60) · 나무 울타리(80) · 모래주머니(180) · 드럼통(100, 연쇄 폭발) · 콘크리트 방호벽(250) · 대형 쓰레기통(400). 파괴 시 파편(InstancedMesh 강체 근사) + 먼지 + 충격파.
- **연출**: HDR HalfFloat 렌더타깃 → 다중 밉 블룸 → ACES 톤매핑 · 틸/오렌지 그레이딩 · 비네팅 · 필름 그레인 · 색수차. 2,048 섀도우 맵, 달빛 디렉셔널 + 화재/가로등 포인트 라이트(점멸), 지평선 화염 글로우, 부유 먼지·불티, 안개.
- **타격감**: 히트마커(일반/크리티컬/처치), 데미지 숫자, 트레이서, 머즐 플래시, 혈흔·스파크, Trauma² 카메라 셰이크, 절차적 WebAudio(발사·폭발·울음·재장전·피격).
- **HUD**: 체력·웨이브·잔존·점수·처치·킬피드·탄약·재장전 바·조준 크로스헤어·줌 미터·피격 비네트·웨이브 토스트·정비 카운트다운.

## 파일 구조

```
index.html            # 진입점. vendor → i18n → audio → post → world → fx → props → zombies → weapons → player → hud → game
css/hud.css           # HUD·메뉴·모바일 컨트롤 (필름 그레인/타이포)
js/i18n.js            # GAME_TITLE 단일 상수 + ko/en/ja/es/pt-BR 사전
js/audio.js           # WebAudio 절차적 사운드 (노이즈 버퍼·필터·컴프레서)
js/post.js            # HDR RT · 블룸(밝기추출+가우시안) · ACES 합성
js/world.js           # 메리디안 거리: 절차적 텍스처·건물·차량·화재·하늘·조명·콜라이더·먼지
js/fx.js              # 파티클 풀 · 파편 강체 · 트레이서 · 충격파 · 데미지 숫자 · 폭발 스프라이트
js/props.js           # 파괴 가능 엄폐물 (HP·파편·드럼 연쇄 폭발)
js/zombies.js         # 인스턴스드 좀비 바디 · 3아키타입 AI · 웨이브 스폰 · 고어
js/weapons.js         # 뷰모델 3종 · 히트스캔/로켓/수류탄 · 탄약·재장전
js/player.js          # FPS 컨트롤러 (포인터락·휠 줌·터치 멀티터치·회피·셰이크)
js/hud.js             # DOM HUD 바인딩 · 모바일 버튼 · 토스트 · 킬피드
js/game.js            # 상태머신 · 웨이브/폭발 데미지 · 루프(고정 1/60 스텝) · 카메라
vendor/three.min.js   # three.js r160 (MIT)
tools/                # Playwright 검증 하네스 (verify.py, verify_late.py, mobile_menus.py …)
shots/                # 검증 스크린샷 25장 + 참조(shots/ref)
```

## 검증 (Headless Chromium · WebGL2/SwiftShader)

- PC 1280×720: 타이틀 → 5개국어 → 시작 → 이동 → 휠 줌(FOV 76→69) → 소총 3킬 → 드럼통 연쇄 파괴 → 일시정지/재개 → 게임오버 → 재시작. **콘솔 error 0 · 페이지 예외 0**.
- 모바일 844×390 (터치, DPR 1.6): 타이틀 → 터치 시작 → 조이스틱 이동(16.8 m) → 시점 드래그(yaw −0.588) → 발사 버튼(탄 30→27) → 무기 교체(샷건→로켓) → 수류탄 폭발 → 일본어/스페인어 → 세로 회전 안내. **콘솔 error 0 · 예외 0**.
- 결과 원본: `tools/verify-report.json`, 스크린샷: `shots/01…21`.

## 조정 지점

- 타이틀: `js/i18n.js`의 `GAME_TITLE` 한 곳.
- 난이도: `js/zombies.js`의 `TYPES`, `js/game.js`의 `rollType/startWave`.
- 화면 톤: `js/game.js`의 `post.params`(exposure·bloom·vignette·grain), `js/world.js`의 `scene.fog`.
- 성능: 일시정지 → 화질 HIGH/LOW (MSAA·블룸 밉·픽셀비).

## 라이선스

게임 코드: 이 프로젝트 산출물. three.js r160 — MIT (`vendor/three.min.js` 헤더 참조).
