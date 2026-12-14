# TIDEBLADE: CLAYSIDE — 1차 MVP

3D 클레이 디오라마 스타일 **사이드뷰 액션 RPG** 1차 MVP입니다.
`work/aigit/neon-bay-051/render-pipeline/`(하늘·구름·높이안개·태양·IBL·톤매핑)을 그대로 복사해 재사용했고,
게임 쪽은 three.js만 있으면 도는 **정적 빌드**(서버 없이 파일만으로 실행)입니다.

```
clay-side-rpg/
  index.html               진입점 (importmap: three → ./vendor/three.module.js)
  src/
    config.js              GAME_TITLE · 화폐/세계 상수 · 밸런스 수치(TUNE) · 웨이브 정의
    i18n.js                5개국어(ko/en/ja/es/pt-BR) 사전, ?lang= 및 런타임 전환
    clay.js                클레이 재질/지오메트리 (clay-material 역할: 매트 roughness,
                           가짜 SSS, p-norm 슈퍼블롭 + 노이즈 럼프, 절차적 노멀/러프니스맵)
    world.js               떠 있는 점토 디오라마(마을·초원·보스 고리·배경 언덕)
    hero.js                물결검사(이동/점프/대시·3연타 콤보·회오리·충격파) + 절차 애니메이션
    monsters.js            점토 슬라임·고블린·점토 골렘(보스) 모델·AI·피격 반응
    fx.js                  타격 파편·슬래시·데미지 팝업·먼지·링·레벨업 연출
    audio.js               WebAudio 합성(파일 0개): 타격 3겹·슬래시·스킬·레벨업 등
    input.js               키보드 + 터치 가상 패드 (엣지 1회 소비)
    ui.js                  HUD·타이틀·결과창·언어 칩·쿨다운 링
    hud.css                클레이 UI 스타일(외부 폰트 없음)
  render-pipeline/         네온베이 M1 공통 3D 렌더링 모듈 (수정 없이 재사용)
  vendor/three.module.js   three r158
  tools/verify.py          Headless Chromium(WebGL2/SwiftShader) 검증 스크립트
  shots/                   검증 스크린샷 + 단계별 결과 JSON
  verify.json              최종 검증 결과 (ok=true, 콘솔/예외 0건)
```

## 실행

```bash
# 아무 정적 서버나 사용 (ES module + importmap)
cd clay-side-rpg
python3 -m http.server 8080
# → http://127.0.0.1:8080/index.html?lang=ko
```

언어는 `?lang=ko|en|ja|es|pt-BR` 또는 화면 우측 상단 칩/숫자키 1~5로 바꿉니다.

## 조작

| 동작 | PC 키보드 | 모바일(가로) |
| --- | --- | --- |
| 이동 | ← → / A D | 하단 좌측 ◀ ▶ |
| 점프 | Space / ↑ / W | 점프 버튼 |
| 공격(3연타) | J / Z | 공격 버튼 |
| 회오리(스킬1, MP 26) | K / X | 회오리 버튼 |
| 충격파(스킬2, MP 34) | L / C | 충격파 버튼 |
| 대시(무적 프레임) | Shift / V | 대시 버튼 |
| 자동 사냥 | F | 자동 버튼 |
| 일시정지 / 재시작 | P, Esc / R | – |
| 시간대 전환(파이프라인) | T | 상단 ☀ 버튼 |

## 1차 MVP 범위 (이번에 구현된 것)

* **주인공**: 물결검사 — 이동·점프·공중제어, 대시(무적), 3연타 콤보(입력 버퍼링), 스킬 2종(회오리/충격파), HP/MP/경험치/레벨.
* **몬스터**: 점토 슬라임(도약 접촉), 고블린(예고 후 몽둥이), 보스 「점토 골렘」(광역 내려찍기·돌진·2페이즈), 3웨이브 진행.
* **타격감 6겹**: 히트스톱(0.045~0.085s) · 스크린 셰이크 · 데미지 팝업(크리티컬 별도) · 점토 파편 · WebAudio 3겹 타격음 · 넉백/경직.
* **연출**: 슬래시 아크, 회오리 링, 충격파 파동, 웨이브 클리어/보스 등장 연출, 레벨업 기둥, 피격 시 화면 플래시.
* **UI**: 클레이 종이 질감 HUD(HP/MP/EXP/레벨·웨이브·남은 적·물방울·보스 HP), 쿨다운 링, 콤보 카운터, 다국어 칩, 결과창(승리/패배/재도전).
* **기술**: three.js r158 WebGL2, `render-pipeline` 재사용(하늘/구름/높이안개/태양/IBL/ACES 톤매핑), 절차적 클레이 재질·지오메트리, 그림자(태양광이 그림자 캐스터), `?q=low` 소프트웨어 렌더러/저사양 프리셋.

## 검증 (`tools/verify.py`)

```bash
python3 tools/verify.py all      # shots + i18n + mobile + report
python3 tools/verify.py report   # shots/phase-*.json → verify.json
```

* PC 1280×720 (키보드): 이동 · 점프 · 콤보 적중 · **적 처치** · 회오리/충격파 MP 소모·쿨다운 · 대시 · 보스 피해 · 자동 사냥 · 언어 단축키 · 시간대 전환.
* 모바일 844×390 (터치): 가상 패드 7개 버튼 노출 · 터치 시작 · 이동 · 점프 · 공격 적중 · 스킬 MP 소모.
* i18n: `?lang=ko|en|ja|es|pt-BR` 각각 HUD 문자열·`<html lang>` 일치, 런타임 전환(키 2) 확인.
* 콘솔 error 0건 · 페이지 예외 0건 (모든 페이지).
* 스크린샷: `shots/01-title.png`, `02-combat.png`, `03-skill-boss.png`, `04-mobile.png`, `05-i18n-en.png`.

> SwiftShader(소프트웨어 GPU)에서는 MSAA 4x가 10배 느려서, 상호작용 검증은 `?q=low`(MSAA·그림자·픽셀비율 축소)로 돌리고
> 스크린샷은 실제 배포 설정(MSAA 4x)으로 촬영했습니다. 게임 로직은 동일한 코드 경로입니다.

## 알려진 한계 / 다음 단계

* 이번 범위는 "1차 MVP"라서 마을 상점·전직·택시·창고·캐시샵은 없습니다. (사양서의 2차 마일스톤 항목)
* 스킬은 2종(회오리/충격파)만. 물결검사 외 직업(소금 마법사 등) 미구현.
* 레벨 상한 100은 데이터상 열려 있으나 3웨이브 기준 밸런스만 맞춰져 있습니다.
* 사운드는 WebAudio 합성(외부 음원 없음)이고, iOS는 첫 터치 이후 소리가 납니다.
* 공개 URL 배포는 하지 않았습니다(정적 zip만). 필요하면 `clay-side-rpg/` 폴더를 그대로 호스팅하면 됩니다.
