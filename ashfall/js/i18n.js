/* ASHFALL — title + i18n (ko/en/ja/es/pt-BR). Single source of truth for the game name. */
(function (window) {
  'use strict';

  /* ---- single title constant: change here only ---- */
  var GAME_TITLE = 'ASHFALL';
  var GAME_SUBTITLE = 'MERIDIAN / SURVIVAL';
  var GAME_TAGLINE = 'DEAD AIR · 64 HOURS AFTER THE FALL';

  var DICT = {
    ko: {
      lang: '한국어',
      title: GAME_TITLE,
      subtitle: GAME_SUBTITLE,
      tagline: GAME_TAGLINE,
      singlePlayer: '싱글 플레이어',
      solo: '솔로',
      start: '생존 시작',
      resume: '계속하기',
      restart: '다시 시작',
      settings: '설정',
      language: '언어',
      controls: '조작',
      howtoTitle: '생존 지침',
      howto: [
        '<b>W A S D</b> 이동 · <b>마우스</b> 시점 · <b>휠</b> 조준 줌',
        '<b>좌클릭</b> 사격 · <b>R</b> 재장전 · <b>1 2 3 4</b> 무기 전환',
        '<b>G</b> 수류탄 투척 · <b>Shift</b> 질주 · <b>Space</b> 회피 구르기',
        '엄폐물과 드럼통은 부술 수 있습니다. 드럼통을 노리세요.'
      ],
      mobile: '모바일: 왼쪽 스틱 이동, 오른쪽 드래그 시점, 발사 버튼 사격',
      loading: '불러오는 중',
      loadingWorld: '생존 구역 동기화 중',
      clickToPlay: '클릭하여 시작',
      health: '체력',
      ammo: '탄약',
      wave: '웨이브',
      score: '점수',
      kills: '처치',
      remaining: '잔존',
      reload: '재장전',
      reloading: '재장전 중',
      lowAmmo: '탄약 부족',
      noAmmo: '탄약 없음',
      empty: '빈 탄창',
      waveIncoming: '웨이브 {n} 접근',
      waveCleared: '웨이브 {n} 정리 완료',
      nextWave: '다음 웨이브까지 {s}초',
      resupply: '보급 완료 · 체력 +25 · 탄약 충전',
      gameOver: '작전 실패',
      survived: '{n} 웨이브 생존',
      finalScore: '최종 점수 {s}',
      again: '다시 도전',
      menu: '메인 메뉴',
      paused: '일시정지',
      pausedHint: '클릭하여 계속',
      fps: 'FPS',
      rifle: 'AR-6 소총',
      shotgun: 'M12 샷건',
      rocket: 'RL-4 로켓',
      grenade: '수류탄',
      headshot: '헤드샷',
      killfeed: '{w} 로 처치',
      destroyed: '파괴',
      hintAim: '휠로 줌',
      hintFire: '발사',
      hintMove: '이동',
      hintSwitch: '무기',
      hintReload: '재장전',
      hintGrenade: '수류탄',
      soundOn: '소리 켬',
      soundOff: '소리 끔',
      quality: '화질',
      qualityLow: '낮음',
      qualityHigh: '높음',
      sens: '시점 감도',
      bossWave: '대형 개체 접근',
      combo: '연속 처치',
      intermission: '정비 시간',
      tip1: '머리를 노리면 한 발에 정리됩니다.',
      tip2: '드럼통을 쏘면 주변 개체가 함께 무너집니다.',
      tip3: '체력이 낮으면 엄폐물 뒤에서 회복을 기다리세요.'
    },
    en: {
      lang: 'English',
      title: GAME_TITLE,
      subtitle: GAME_SUBTITLE,
      tagline: GAME_TAGLINE,
      singlePlayer: 'SINGLE-PLAYER',
      solo: 'SOLO',
      start: 'BEGIN SURVIVAL',
      resume: 'RESUME',
      restart: 'RESTART',
      settings: 'SETTINGS',
      language: 'LANGUAGE',
      controls: 'CONTROLS',
      howtoTitle: 'FIELD MANUAL',
      howto: [
        '<b>W A S D</b> move · <b>mouse</b> look · <b>wheel</b> aim zoom',
        '<b>Left click</b> fire · <b>R</b> reload · <b>1 2 3 4</b> weapons',
        '<b>G</b> grenade · <b>Shift</b> sprint · <b>Space</b> dodge roll',
        'Cover and drums break. Aim for the red drums.'
      ],
      mobile: 'Mobile: left stick to move, drag right side to look, FIRE to shoot',
      loading: 'LOADING',
      loadingWorld: 'SYNCING SURVIVAL ZONE',
      clickToPlay: 'CLICK TO DEPLOY',
      health: 'HEALTH',
      ammo: 'AMMO',
      wave: 'WAVE',
      score: 'SCORE',
      kills: 'KILLS',
      remaining: 'LEFT',
      reload: 'RELOAD',
      reloading: 'RELOADING',
      lowAmmo: 'LOW AMMO',
      noAmmo: 'NO AMMO',
      empty: 'EMPTY',
      waveIncoming: 'WAVE {n} INBOUND',
      waveCleared: 'WAVE {n} CLEARED',
      nextWave: 'NEXT WAVE IN {s}',
      resupply: 'RESUPPLIED · +25 HP · AMMO REFILLED',
      gameOver: 'MISSION FAILED',
      survived: 'SURVIVED {n} WAVES',
      finalScore: 'FINAL SCORE {s}',
      again: 'TRY AGAIN',
      menu: 'MAIN MENU',
      paused: 'PAUSED',
      pausedHint: 'CLICK TO RESUME',
      fps: 'FPS',
      rifle: 'AR-6 RIFLE',
      shotgun: 'M12 SHOTGUN',
      rocket: 'RL-4 ROCKET',
      grenade: 'GRENADE',
      headshot: 'HEADSHOT',
      killfeed: 'DOWNED BY {w}',
      destroyed: 'DESTROYED',
      hintAim: 'WHEEL ZOOM',
      hintFire: 'FIRE',
      hintMove: 'MOVE',
      hintSwitch: 'WEAPON',
      hintReload: 'RELOAD',
      hintGrenade: 'GRENADE',
      soundOn: 'SOUND ON',
      soundOff: 'SOUND OFF',
      quality: 'QUALITY',
      qualityLow: 'LOW',
      qualityHigh: 'HIGH',
      sens: 'LOOK SENS',
      bossWave: 'HEAVY INBOUND',
      combo: 'STREAK',
      intermission: 'REGROUP',
      tip1: 'Headshots drop a walker in one shot.',
      tip2: 'Shoot the drums to wipe a crowd at once.',
      tip3: 'Low health? Break line of sight behind cover.'
    },
    ja: {
      lang: '日本語',
      title: GAME_TITLE,
      subtitle: GAME_SUBTITLE,
      tagline: GAME_TAGLINE,
      singlePlayer: 'シングルプレイ',
      solo: 'ソロ',
      start: 'サバイバル開始',
      resume: '再開',
      restart: 'やり直す',
      settings: '設定',
      language: '言語',
      controls: '操作',
      howtoTitle: 'サバイバル手順',
      howto: [
        '<b>W A S D</b> 移動 · <b>マウス</b> 視点 · <b>ホイール</b> 照準ズーム',
        '<b>左クリック</b> 射撃 · <b>R</b> リロード · <b>1 2 3 4</b> 武器切替',
        '<b>G</b> グレネード · <b>Shift</b> ダッシュ · <b>Space</b> 回避',
        '遮蔽物とドラム缶は破壊できます。赤いドラム缶を狙え。'
      ],
      mobile: 'モバイル：左スティックで移動、右側ドラッグで視点、FIREで射撃',
      loading: '読み込み中',
      loadingWorld: 'サバイバル区域を同期中',
      clickToPlay: 'クリックして開始',
      health: '体力',
      ammo: '弾薬',
      wave: 'ウェーブ',
      score: 'スコア',
      kills: '撃破',
      remaining: '残り',
      reload: 'リロード',
      reloading: 'リロード中',
      lowAmmo: '弾薬不足',
      noAmmo: '弾薬なし',
      empty: '空マガジン',
      waveIncoming: 'ウェーブ {n} 接近',
      waveCleared: 'ウェーブ {n} 制圧',
      nextWave: '次のウェーブまで {s} 秒',
      resupply: '補給完了 · 体力 +25 · 弾薬補充',
      gameOver: '作戦失敗',
      survived: '{n} ウェーブ生存',
      finalScore: '最終スコア {s}',
      again: '再挑戦',
      menu: 'メインメニュー',
      paused: '一時停止',
      pausedHint: 'クリックで再開',
      fps: 'FPS',
      rifle: 'AR-6 ライフル',
      shotgun: 'M12 ショットガン',
      rocket: 'RL-4 ロケット',
      grenade: 'グレネード',
      headshot: 'ヘッドショット',
      killfeed: '{w} で撃破',
      destroyed: '破壊',
      hintAim: 'ホイールでズーム',
      hintFire: '射撃',
      hintMove: '移動',
      hintSwitch: '武器',
      hintReload: 'リロード',
      hintGrenade: 'グレネード',
      soundOn: 'サウンド ON',
      soundOff: 'サウンド OFF',
      quality: '画質',
      qualityLow: '低',
      qualityHigh: '高',
      sens: '視点感度',
      bossWave: '大型個体 接近',
      combo: '連続撃破',
      intermission: '再編成',
      tip1: '頭を狙えば一発で倒せます。',
      tip2: 'ドラム缶を撃つと周囲の個体ごと崩れます。',
      tip3: '体力が低いときは遮蔽物の陰で立て直せ。'
    },
    es: {
      lang: 'Español',
      title: GAME_TITLE,
      subtitle: GAME_SUBTITLE,
      tagline: GAME_TAGLINE,
      singlePlayer: 'UN JUGADOR',
      solo: 'SOLO',
      start: 'COMENZAR SUPERVIVENCIA',
      resume: 'CONTINUAR',
      restart: 'REINICIAR',
      settings: 'AJUSTES',
      language: 'IDIOMA',
      controls: 'CONTROLES',
      howtoTitle: 'MANUAL DE CAMPO',
      howto: [
        '<b>W A S D</b> mover · <b>ratón</b> mirar · <b>rueda</b> zoom de puntería',
        '<b>Clic izquierdo</b> disparar · <b>R</b> recargar · <b>1 2 3 4</b> armas',
        '<b>G</b> granada · <b>Shift</b> esprintar · <b>Space</b> esquiva',
        'La cobertura y los bidones se rompen. Apunta a los bidones rojos.'
      ],
      mobile: 'Móvil: palanca izquierda para mover, arrastra a la derecha para mirar, FUEGO para disparar',
      loading: 'CARGANDO',
      loadingWorld: 'SINCRONIZANDO ZONA DE SUPERVIVENCIA',
      clickToPlay: 'CLIC PARA DESPLEGAR',
      health: 'SALUD',
      ammo: 'MUNICIÓN',
      wave: 'OLEADA',
      score: 'PUNTOS',
      kills: 'BAJAS',
      remaining: 'RESTAN',
      reload: 'RECARGAR',
      reloading: 'RECARGANDO',
      lowAmmo: 'MUNICIÓN BAJA',
      noAmmo: 'SIN MUNICIÓN',
      empty: 'VACÍO',
      waveIncoming: 'OLEADA {n} EN CAMINO',
      waveCleared: 'OLEADA {n} ELIMINADA',
      nextWave: 'PRÓXIMA OLEADA EN {s}',
      resupply: 'REABASTECIDO · +25 SALUD · MUNICIÓN LLENA',
      gameOver: 'MISIÓN FALLIDA',
      survived: 'SOBREVIVISTE {n} OLEADAS',
      finalScore: 'PUNTUACIÓN FINAL {s}',
      again: 'REINTENTAR',
      menu: 'MENÚ PRINCIPAL',
      paused: 'PAUSA',
      pausedHint: 'CLIC PARA CONTINUAR',
      fps: 'FPS',
      rifle: 'FUSIL AR-6',
      shotgun: 'ESCOPETA M12',
      rocket: 'COHETE RL-4',
      grenade: 'GRANADA',
      headshot: 'TIRO A LA CABEZA',
      killfeed: 'DERRIBADO CON {w}',
      destroyed: 'DESTRUIDO',
      hintAim: 'RUEDA ZOOM',
      hintFire: 'DISPARO',
      hintMove: 'MOVER',
      hintSwitch: 'ARMA',
      hintReload: 'RECARGA',
      hintGrenade: 'GRANADA',
      soundOn: 'SONIDO ON',
      soundOff: 'SONIDO OFF',
      quality: 'CALIDAD',
      qualityLow: 'BAJA',
      qualityHigh: 'ALTA',
      sens: 'SENSIBILIDAD',
      bossWave: 'PESADO EN CAMINO',
      combo: 'RACHA',
      intermission: 'REAGRUPARSE',
      tip1: 'Un tiro a la cabeza tumba a un caminante.',
      tip2: 'Dispara a los bidones para arrasar a la multitud.',
      tip3: '¿Poca salud? Rompe la línea de visión tras la cobertura.'
    },
    'pt-BR': {
      lang: 'Português (BR)',
      title: GAME_TITLE,
      subtitle: GAME_SUBTITLE,
      tagline: GAME_TAGLINE,
      singlePlayer: 'UM JOGADOR',
      solo: 'SOLO',
      start: 'INICIAR SOBREVIVÊNCIA',
      resume: 'CONTINUAR',
      restart: 'REINICIAR',
      settings: 'AJUSTES',
      language: 'IDIOMA',
      controls: 'CONTROLES',
      howtoTitle: 'MANUAL DE CAMPO',
      howto: [
        '<b>W A S D</b> mover · <b>mouse</b> olhar · <b>roda</b> zoom de mira',
        '<b>Clique esquerdo</b> atirar · <b>R</b> recarregar · <b>1 2 3 4</b> armas',
        '<b>G</b> granada · <b>Shift</b> correr · <b>Space</b> esquiva',
        'Coberturas e tambores quebram. Mire nos tambores vermelhos.'
      ],
      mobile: 'Celular: direcional esquerdo move, arraste à direita para olhar, FOGO para atirar',
      loading: 'CARREGANDO',
      loadingWorld: 'SINCRONIZANDO ZONA DE SOBREVIVÊNCIA',
      clickToPlay: 'CLIQUE PARA ENTRAR',
      health: 'VIDA',
      ammo: 'MUNIÇÃO',
      wave: 'ONDA',
      score: 'PONTOS',
      kills: 'ABATES',
      remaining: 'RESTAM',
      reload: 'RECARREGAR',
      reloading: 'RECARREGANDO',
      lowAmmo: 'MUNIÇÃO BAIXA',
      noAmmo: 'SEM MUNIÇÃO',
      empty: 'VAZIO',
      waveIncoming: 'ONDA {n} CHEGANDO',
      waveCleared: 'ONDA {n} ELIMINADA',
      nextWave: 'PRÓXIMA ONDA EM {s}',
      resupply: 'REABASTECIDO · +25 VIDA · MUNIÇÃO CHEIA',
      gameOver: 'MISSÃO FRACASSADA',
      survived: 'SOBREVIVEU A {n} ONDAS',
      finalScore: 'PONTUAÇÃO FINAL {s}',
      again: 'TENTAR DE NOVO',
      menu: 'MENU PRINCIPAL',
      paused: 'PAUSADO',
      pausedHint: 'CLIQUE PARA CONTINUAR',
      fps: 'FPS',
      rifle: 'FUZIL AR-6',
      shotgun: 'ESPINGARDA M12',
      rocket: 'FOGUETE RL-4',
      grenade: 'GRANADA',
      headshot: 'TIRO NA CABEÇA',
      killfeed: 'ABATIDO COM {w}',
      destroyed: 'DESTRUÍDO',
      hintAim: 'RODA ZOOM',
      hintFire: 'FOGO',
      hintMove: 'MOVER',
      hintSwitch: 'ARMA',
      hintReload: 'RECARGA',
      hintGrenade: 'GRANADA',
      soundOn: 'SOM ON',
      soundOff: 'SOM OFF',
      quality: 'QUALIDADE',
      qualityLow: 'BAIXA',
      qualityHigh: 'ALTA',
      sens: 'SENSIBILIDADE',
      bossWave: 'PESADO CHEGANDO',
      combo: 'SEQUÊNCIA',
      intermission: 'REAGRUPAR',
      tip1: 'Tiro na cabeça derruba um caminhante de uma vez.',
      tip2: 'Atire nos tambores para varrer a multidão.',
      tip3: 'Vida baixa? Quebre a linha de visão atrás da cobertura.'
    }
  };

  var LANGS = ['ko', 'en', 'ja', 'es', 'pt-BR'];

  function detect() {
    try {
      var q = new URLSearchParams(window.location.search).get('lang');
      if (q && DICT[q]) return q;
      var saved = window.localStorage && localStorage.getItem('ashfall.lang');
      if (saved && DICT[saved]) return saved;
      var list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'en'];
      for (var i = 0; i < list.length; i++) {
        var l = String(list[i]);
        if (/^ko/i.test(l)) return 'ko';
        if (/^ja/i.test(l)) return 'ja';
        if (/^es/i.test(l)) return 'es';
        if (/^pt/i.test(l)) return 'pt-BR';
        if (/^en/i.test(l)) return 'ko'; // Korean owner default; en UI still selectable
      }
    } catch (e) { /* ignore */ }
    return 'ko';
  }

  var current = detect();

  var I18N = {
    GAME_TITLE: GAME_TITLE,
    GAME_SUBTITLE: GAME_SUBTITLE,
    GAME_TAGLINE: GAME_TAGLINE,
    LANGS: LANGS,
    DICT: DICT,
    get lang() { return current; },
    setLang: function (lang) {
      if (!DICT[lang]) return current;
      current = lang;
      try { localStorage.setItem('ashfall.lang', lang); } catch (e) { /* ignore */ }
      window.dispatchEvent(new CustomEvent('ashfall:lang', { detail: lang }));
      return current;
    },
    t: function (key, vars) {
      var table = DICT[current] || DICT.en;
      var value = table[key];
      if (value === undefined) value = DICT.en[key];
      if (value === undefined) return key;
      if (Array.isArray(value)) return value.slice();
      if (vars) {
        value = String(value).replace(/\{(\w+)\}/g, function (m, k) {
          return (vars[k] !== undefined) ? vars[k] : m;
        });
      }
      return value;
    },
    /* apply to a DOM subtree using data-i18n / data-i18n-html attributes */
    apply: function (root) {
      var scope = root || document;
      var nodes = scope.querySelectorAll('[data-i18n]');
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].textContent = I18N.t(nodes[i].getAttribute('data-i18n'));
      }
      var htmlNodes = scope.querySelectorAll('[data-i18n-html]');
      for (var j = 0; j < htmlNodes.length; j++) {
        htmlNodes[j].innerHTML = I18N.t(htmlNodes[j].getAttribute('data-i18n-html'));
      }
      document.documentElement.setAttribute('lang', current);
    }
  };

  window.I18N = I18N;
  window.GAME_TITLE = GAME_TITLE;
})(window);
