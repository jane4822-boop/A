# render-pipeline (M1)

부산 오픈월드 `NEON BAY 051`을 위해 만든 **독립 3D 렌더링 모듈**입니다.
게임 에셋·맵 데이터에 전혀 의존하지 않고 three.js만 있으면 동작하므로
`CRYOBREACH` · `헌터나` · `VELOCE GT`에 폴더째 복사해 그대로 씁니다.

```
render-pipeline/
  index.js      공개 엔트리 (RenderPipeline, 개별 모듈 re-export)
  pipeline.js   파사드: 씬/카메라를 받아 하늘·구름·안개·태양·IBL·톤매핑을 묶음
  sky.js        대기 산란 하늘 (Rayleigh/Mie 해석 근사, HDRI 없음) + CPU 근사 skyColorAt
  clouds.js     절차적 fBm 구름 레이어
  fog.js        지수 높이 안개 (머티리얼 주입, 포스트 프로세스 불필요)
  sun.js        아침/낮/노을/밤 프리셋 + Directional/Hemisphere 리그
  env.js        PMREMGenerator 절차적 IBL (스로틀 갱신)
  tonemap.js    HalfFloat HDR 타깃 + ACES/Filmic/Linear 톤매핑 + 비네트/디더
```

## 최소 사용법

```js
import * as THREE from 'three';
import { RenderPipeline } from './render-pipeline/index.js';

const renderer = new THREE.WebGLRenderer({ antialias: false });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 40000);

const rp = new RenderPipeline(renderer, scene, camera, { preset: 'day' });
rp.register(worldRoot);          // 씬 머티리얼에 높이 안개 주입
rp.setSize(innerWidth, innerHeight, Math.min(devicePixelRatio, 1.5));

function frame(dt) {
  rp.update(dt);                 // 태양·하늘·구름·안개·IBL 갱신
  rp.render();                   // HDR 렌더 → 톤매핑 → 캔버스
}
```

## 공개 API

| 호출 | 설명 |
| --- | --- |
| `new RenderPipeline(renderer, scene, camera, opts)` | `opts`: `preset`, `tonemap`, `exposure`, `iblResolution`, `samples` |
| `rp.register(object3D)` | 서브트리 머티리얼에 높이 안개 셰이더 주입 |
| `rp.setPreset('morning'\|'day'\|'sunset'\|'night', {animate})` | 시간대 전환 (기본 1.35초 스무스 lerp) |
| `rp.cycleTime(±1)` | 다음/이전 시간대 |
| `rp.setTonemap(TonemapMode.ACES \| .FILMIC \| .NONE)` / `rp.cycleTonemap()` | 톤매핑 전환 |
| `rp.setSize(w, h, pixelRatio)` | HDR 타깃 리사이즈 |
| `rp.update(dt)` / `rp.render()` | 프레임 루프 |
| `rp.onUpdate(fn)` | 파라미터 변화 콜백(안개색, 야간 발광 등) |
| `rp.params` | 현재 보간된 태양/안개/구름 파라미터 |
| `rp.ibl.stats` → `rp.stats` | PMREM 재생성 횟수·소요 시간 |

개별 모듈만 쓰고 싶을 때: `new SkyDome()`, `new HeightFog()`, `new CloudLayer()`,
`new SunRig()`, `new ProceduralIBL(renderer)`, `new ToneMapper(renderer)`.

## 설계 메모

* **하늘**: `θ`·공기량(Kasten–Young) 근사 + Rayleigh/Mie 위상함수로 인스캐터를 계산합니다.
  태양 디스크/글로우, 지평선 헤이즈, 야간 별 필드를 같은 셰이더에서 처리하므로
  별도 텍스처·HDRI가 필요 없습니다.
* **안개**: 카메라→표면 광선의 지수 높이 밀도를 해석 적분해 `fogFactor`를 만듭니다
  (`τ = ρ0·e^(−k·C.y)·(1−e^(−k·dy·D))/(k·dy)`). `onBeforeCompile` 주입이라
  반투명·인스턴싱 머티리얼에도 그대로 적용되고 깊이 패스가 필요 없습니다.
* **IBL**: 하늘 셰이더를 그대로 그린 env 씬을 `PMREMGenerator.fromScene()`으로
  프리필터링합니다. 시간대 전환 중에는 갱신하지 않고, 전환이 끝난 뒤 1회만
  재생성합니다(`throttle` 0.18초).
* **톤매핑**: 씬은 `NoToneMapping`으로 HalfFloat MSAA 타깃에 렌더하고,
  풀스크린 패스에서 ACES(Narkowicz) / Filmic(Uncharted2) / Linear를 선택합니다.
  노출·비네트·디더도 이 패스에서 처리해 게임 코드가 셰이더를 다시 컴파일하지 않습니다.

## 이식 체크리스트

1. `render-pipeline/` 폴더 복사 + `three` import map(또는 번들) 유지.
2. 씬의 기존 안개(`scene.fog`)를 끄고 `rp.register(root)` 호출.
3. 하늘 돔이 카메라를 따라가므로 카메라 far 평면을 20,000 이상으로.
4. `renderer.toneMapping`은 파이프라인이 `NoToneMapping`으로 덮어씁니다(의도된 동작).
5. 모바일에서는 `antialias:false` + `pixelRatio` 1.5 이하 권장(MSAA는 HDR 타깃이 담당).
