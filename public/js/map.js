/* ============================================================
   Shadow Land — map.js
   2D 맵 렌더링 시스템
   - 15개 구역 타일 생성
   - 지형 이미지, 플레이어 아바타, 몬스터/기믹 아이콘
   - 카메라 아이콘 (마피아용)
   - 구역 폐쇄 오버레이
   - 행동 모드에 따른 인터랙션
   ============================================================ */

'use strict';

const mapRenderer = (() => {

  // ============================================================
  // 지형 이미지 URL 매핑
  // ============================================================
  const TERRAIN_IMAGES = {
    plains:    'images/terrain_plains.png',
    forest:    'images/terrain_forest.png',
    hills:     'images/terrain_hills.png',
    cave:      'images/terrain_cave.png',
    swamp:     'images/terrain_swamp.png',
    village:   'images/terrain_village.png',
    lava:      'images/terrain_lava.png',
    temple:    'images/terrain_temple.png',
    mine:      'images/terrain_mine.png',
    tundra:    'images/terrain_tundra.png',
    desert:    'images/terrain_desert.png',
    fortress:  'images/terrain_fortress.png',
    graveyard: 'images/terrain_graveyard.png',
    coast:     'images/terrain_coast.png',
    mountain:  'images/terrain_mountain.png'
  };

  // 역할 색상
  const ROLE_COLORS = {
    citizen: '#4a9eff',
    tanker:  '#00e5cc',
    healer:  '#2dc653',
    mafia:   '#e63946',
    spy:     '#9b5de5',
    unknown: '#c4a35a'
  };

  // 현재 행동 모드
  let currentActionMode = null;
  let lastGameState = null;
  let lastPlayerState = null;

  // ============================================================
  // 메인 렌더링
  // ============================================================
  function render(gameState, playerState) {
    lastGameState = gameState;
    lastPlayerState = playerState;

    const grid = document.getElementById('mapGrid');
    if (!grid) return;

    // 기존 타일이 없으면 새로 생성, 있으면 업데이트
    const existingTiles = grid.querySelectorAll('.zone-tile');
    if (existingTiles.length === 0) {
      buildGrid(grid, gameState, playerState);
    } else {
      updateGrid(grid, gameState, playerState);
    }
  }

  function buildGrid(grid, gameState, playerState) {
    grid.innerHTML = '';

    // 5x3 그리드 (row 0-2, col 0-4)
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        const zoneIndex = row * 5 + col;
        const zone = gameState.zones[zoneIndex];
        if (!zone) continue;

        const tile = createZoneTile(zone, gameState, playerState);
        grid.appendChild(tile);
      }
    }
  }

  function updateGrid(grid, gameState, playerState) {
    const tiles = grid.querySelectorAll('.zone-tile');
    tiles.forEach((tile, index) => {
      const zone = gameState.zones[index];
      if (!zone) return;
      updateZoneTile(tile, zone, gameState, playerState);
    });
  }

  // ============================================================
  // 구역 타일 생성
  // ============================================================
  function createZoneTile(zone, gameState, playerState) {
    const tile = document.createElement('div');
    tile.className = 'zone-tile';
    tile.dataset.zoneId = zone.id;

    tile.onclick = () => {
      if (game && typeof game.onZoneClick === 'function') {
        game.onZoneClick(zone.id);
      }
    };

    updateZoneTile(tile, zone, gameState, playerState);
    return tile;
  }

  function updateZoneTile(tile, zone, gameState, playerState) {
    const myPlayer = playerState.myPlayer;
    const myPlayerId = playerState.playerId;
    const isMafia = myPlayer?.role === 'mafia';

    // 클래스 업데이트
    tile.className = 'zone-tile';
    if (zone.id === myPlayer?.zoneId) tile.classList.add('my-zone');
    if (zone.closed) tile.classList.add('closed');
    if (zone.closingWarning) tile.classList.add('zone-warning');

    // 행동 모드에 따른 하이라이트
    if (currentActionMode === 'move' && !zone.closed && zone.id !== myPlayer?.zoneId) {
      tile.classList.add('hoverable');
    }
    if (currentActionMode === 'ping' && !zone.closed) {
      tile.classList.add('hoverable');
    }
    if (currentActionMode === 'camera' && !zone.closed) {
      tile.classList.add('hoverable');
    }

    tile.innerHTML = '';

    // 배경 이미지
    const bg = document.createElement('div');
    bg.className = 'zone-bg';
    const imgUrl = TERRAIN_IMAGES[zone.type] || TERRAIN_IMAGES.plains;
    bg.style.backgroundImage = `url(${imgUrl})`;
    tile.appendChild(bg);

    // 그라디언트 오버레이
    const overlay = document.createElement('div');
    overlay.className = 'zone-overlay';
    tile.appendChild(overlay);

    // 폐쇄 오버레이
    if (zone.closed) {
      const closedOverlay = document.createElement('div');
      closedOverlay.className = 'closed-overlay';
      closedOverlay.innerHTML = '💀';
      tile.appendChild(closedOverlay);
    }

    // 경고 오버레이
    if (zone.closingWarning && !zone.closed) {
      const warnOverlay = document.createElement('div');
      warnOverlay.style.cssText = `
        position:absolute;inset:0;background:rgba(255,80,0,0.15);
        display:flex;align-items:flex-start;justify-content:flex-end;
        padding:4px;z-index:2;pointer-events:none;
      `;
      warnOverlay.innerHTML = '<span style="font-size:1rem;animation:warningBlink 0.8s infinite">⚠️</span>';
      tile.appendChild(warnOverlay);
    }

    // 플레이어 아바타 렌더링
    renderPlayersInZone(tile, zone, myPlayerId, isMafia);

    // 몬스터/기믹 아이콘 렌더링
    renderZoneIcons(tile, zone);

    // 카메라 아이콘 (마피아용)
    if (isMafia && zone.cameras && zone.cameras.length > 0) {
      const camIcon = document.createElement('div');
      camIcon.className = 'camera-icon';
      camIcon.textContent = '📷';
      camIcon.title = `카메라 ${zone.cameras.length}개 설치됨`;
      tile.appendChild(camIcon);
    }

    // 구역 이름
    const nameEl = document.createElement('div');
    nameEl.className = 'zone-name';
    nameEl.textContent = zone.name;
    tile.appendChild(nameEl);

    // 내 구역 표시 배지
    if (zone.id === myPlayer?.zoneId) {
      const myBadge = document.createElement('div');
      myBadge.style.cssText = `
        position:absolute;top:4px;left:4px;
        background:rgba(74,158,255,0.7);
        color:white;font-size:0.55rem;font-weight:700;
        padding:1px 5px;border-radius:6px;z-index:4;
        letter-spacing:0.05em;
      `;
      myBadge.textContent = '위치';
      tile.appendChild(myBadge);
    }

    // 툴팁
    tile.title = buildZoneTooltip(zone, isMafia);
  }

  function renderPlayersInZone(tile, zone, myPlayerId, isMafia) {
    const playersInZone = zone.playersInZone || [];
    if (playersInZone.length === 0) return;

    const row = document.createElement('div');
    row.className = 'zone-players-row';

    playersInZone.forEach(p => {
      const avatar = document.createElement('div');
      avatar.className = 'player-avatar';
      const isMe = p.id === myPlayerId;

      if (isMe) {
        avatar.classList.add('my-avatar');
      }

      // 역할에 따른 색상 (마피아는 역할 보임, 나머지는 자신만)
      let color = ROLE_COLORS.unknown;
      if (isMe && p.role) {
        color = ROLE_COLORS[p.role] || ROLE_COLORS.unknown;
      } else if (isMafia && p.role) {
        color = ROLE_COLORS[p.role] || ROLE_COLORS.unknown;
      }

      avatar.style.background = color;
      avatar.title = p.name + (isMe ? ' (나)' : '');

      // 이니셜 표시
      const initial = (p.name || '?').charAt(0).toUpperCase();
      avatar.textContent = initial;

      row.appendChild(avatar);
    });

    tile.appendChild(row);
  }

  function renderZoneIcons(tile, zone) {
    // 몬스터 아이콘
    const aliveMonsters = zone.monsters?.filter(m => m.currentHp > 0) || [];
    const gimmicks = zone.gimmicks?.filter(g => !g.used) || [];

    if (aliveMonsters.length === 0 && gimmicks.length === 0) return;

    const iconsRow = document.createElement('div');
    iconsRow.className = 'zone-icons-row';

    // 최대 4개까지 표시 (공간 제한)
    let iconCount = 0;

    aliveMonsters.forEach(m => {
      if (iconCount >= 4) return;
      const icon = document.createElement('span');
      icon.className = 'zone-icon';
      icon.textContent = m.icon;
      icon.title = `${m.name} (HP:${m.currentHp})`;
      iconsRow.appendChild(icon);
      iconCount++;
    });

    gimmicks.forEach(g => {
      if (iconCount >= 4) return;
      const icon = document.createElement('span');
      icon.className = 'zone-icon';
      icon.textContent = g.icon;
      icon.title = `${g.name}: ${g.desc}`;
      iconsRow.appendChild(icon);
      iconCount++;
    });

    // 더 있으면 숫자 표시
    const totalMore = (aliveMonsters.length + gimmicks.length) - iconCount;
    if (totalMore > 0) {
      const more = document.createElement('span');
      more.className = 'zone-icon';
      more.style.cssText = 'font-size:0.65rem;color:var(--gold);font-weight:700;';
      more.textContent = `+${totalMore}`;
      iconsRow.appendChild(more);
    }

    tile.appendChild(iconsRow);
  }

  function buildZoneTooltip(zone, isMafia) {
    const lines = [`[${zone.name}]`];

    // 몬스터
    const monsters = zone.monsters?.filter(m => m.currentHp > 0) || [];
    if (monsters.length > 0) {
      lines.push(`몬스터: ${monsters.map(m => `${m.icon}${m.name}`).join(', ')}`);
    }

    // 기믹
    const gimmicks = zone.gimmicks?.filter(g => !g.used) || [];
    if (gimmicks.length > 0) {
      lines.push(`기믹: ${gimmicks.map(g => `${g.icon}${g.name}`).join(', ')}`);
    }

    // 플레이어
    const players = zone.playersInZone || [];
    if (players.length > 0) {
      lines.push(`플레이어: ${players.map(p => p.name).join(', ')}`);
    }

    if (zone.closed) lines.push('⛔ 붕괴된 구역');
    if (zone.closingWarning) lines.push('⚠️ 다음 턴 붕괴 예정!');

    // 마피아 카메라 정보
    if (isMafia && zone.cameras && zone.cameras.length > 0) {
      lines.push(`📷 카메라 ${zone.cameras.length}개 설치됨`);
    }

    return lines.join('\n');
  }

  // ============================================================
  // 행동 모드 설정
  // ============================================================
  function setActionMode(mode) {
    currentActionMode = mode;

    const grid = document.getElementById('mapGrid');
    if (!grid) return;

    // 모든 타일에서 액션 관련 클래스 제거
    grid.querySelectorAll('.zone-tile').forEach(tile => {
      tile.classList.remove('selected-zone');
    });

    // 모드별 안내 표시
    if (mode === 'move') {
      showMapModeHint('이동할 구역을 클릭하세요', 'blue');
      grid.style.cursor = 'crosshair';
    } else if (mode === 'ping') {
      showMapModeHint('핑을 보낼 구역을 클릭하세요', 'green');
      grid.style.cursor = 'pointer';
    } else if (mode === 'camera') {
      showMapModeHint('카메라를 설치할 구역을 클릭하세요 📷', 'purple');
      grid.style.cursor = 'cell';
    } else {
      hideMapModeHint();
      grid.style.cursor = '';
    }

    // 마지막 상태로 재렌더링
    if (lastGameState && lastPlayerState) {
      updateGrid(grid, lastGameState, lastPlayerState);
    }
  }

  function showMapModeHint(text, color) {
    let hint = document.getElementById('mapModeHint');
    if (!hint) {
      hint = document.createElement('div');
      hint.id = 'mapModeHint';
      hint.style.cssText = `
        position:absolute;
        top:8px;left:50%;transform:translateX(-50%);
        padding:6px 16px;border-radius:20px;
        font-family:var(--ff-body);font-size:0.82rem;font-weight:600;
        z-index:20;pointer-events:none;
        animation:fadeInDown 0.3s ease;
      `;
      document.querySelector('.map-grid-wrapper')?.appendChild(hint);
    }

    const colors = {
      blue:   { bg: 'rgba(74,158,255,0.15)', border: '#4a9eff', text: '#4a9eff' },
      green:  { bg: 'rgba(45,198,83,0.15)',  border: '#2dc653', text: '#2dc653' },
      purple: { bg: 'rgba(155,93,229,0.15)', border: '#9b5de5', text: '#9b5de5' }
    };

    const c = colors[color] || colors.blue;
    hint.style.background = c.bg;
    hint.style.border = `1px solid ${c.border}`;
    hint.style.color = c.text;
    hint.textContent = text;
    hint.style.display = 'block';
  }

  function hideMapModeHint() {
    const hint = document.getElementById('mapModeHint');
    if (hint) hint.style.display = 'none';
  }

  // ============================================================
  // 특정 구역 강조
  // ============================================================
  function highlightZone(zoneId) {
    const grid = document.getElementById('mapGrid');
    if (!grid) return;

    grid.querySelectorAll('.zone-tile').forEach(tile => {
      if (parseInt(tile.dataset.zoneId) === zoneId) {
        tile.classList.add('selected-zone');
      } else {
        tile.classList.remove('selected-zone');
      }
    });
  }

  // ============================================================
  // 공개 인터페이스
  // ============================================================
  return {
    render,
    setActionMode,
    highlightZone
  };

})();
