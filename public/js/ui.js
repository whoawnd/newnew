/* ============================================================
   Shadow Land — ui.js
   UI 헬퍼 함수들 (토스트, 로그, 채팅 탭, 핑 팝업 등)
   게임 화면에서 사용
   ============================================================ */

'use strict';

const ui = (() => {

  let currentChatTab = 'public'; // 'public' | 'team'
  let playersOverlayOpen = false;
  let pingTimer = null;

  // ============================================================
  // 토스트 알림
  // ============================================================
  function showToast(message, type = 'info', duration = 3000) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), duration + 100);
  }

  // ============================================================
  // 이벤트 로그
  // ============================================================
  function addLogEntry(message, type = 'system') {
    const log = document.getElementById('eventLog');
    if (!log) return;

    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;

    const time = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    entry.innerHTML = `<span style="color:var(--text-dim);font-size:0.7rem">[${time}]</span> ${message}`;
    log.appendChild(entry);
    log.scrollTop = log.scrollHeight;

    // 너무 많아지면 오래된 것 제거
    while (log.children.length > 50) {
      log.removeChild(log.firstChild);
    }
  }

  function clearLog() {
    const log = document.getElementById('eventLog');
    if (log) log.innerHTML = '';
  }

  // ============================================================
  // 채팅
  // ============================================================
  function appendChatMsg(payload, myPlayerId) {
    const container = document.getElementById('gameChatMessages');
    if (!container) return;

    const el = document.createElement('div');
    const isMe = payload.playerId === myPlayerId;
    el.className = `chat-msg ${payload.type === 'team' ? 'team-msg' : ''}`;
    el.innerHTML = `
      <span class="msg-name${isMe ? ' me' : ''}">${escapeHtml(payload.playerName)}</span>
      <span class="msg-sep">:</span>
      <span class="msg-text">${escapeHtml(payload.message)}</span>
    `;
    container.appendChild(el);
    container.scrollTop = container.scrollHeight;

    // 현재 탭과 다른 탭의 메시지면 탭에 알림
    if (payload.type === 'team' && currentChatTab !== 'team') {
      document.getElementById('tabTeam')?.classList.add('has-notification');
    } else if (payload.type !== 'team' && currentChatTab !== 'public') {
      document.getElementById('tabPublic')?.classList.add('has-notification');
    }
  }

  function switchChatTab(tab) {
    currentChatTab = tab;

    document.getElementById('tabPublic')?.classList.toggle('active', tab === 'public');
    document.getElementById('tabTeam')?.classList.toggle('active', tab === 'team');

    // 알림 해제
    if (tab === 'public') {
      document.getElementById('tabPublic')?.classList.remove('has-notification');
    } else {
      document.getElementById('tabTeam')?.classList.remove('has-notification');
    }
  }

  function getCurrentChatTab() {
    return currentChatTab;
  }

  // ============================================================
  // 핑 팝업
  // ============================================================
  function showPingPopup(payload) {
    const popup = document.getElementById('pingPopup');
    const fromEl = document.getElementById('pingFrom');
    const msgEl = document.getElementById('pingMessage2');

    if (!popup) return;

    fromEl.textContent = `📍 ${payload.from} (${payload.fromZone}) → ${payload.targetZone}`;
    msgEl.textContent = payload.message || '핑!';

    popup.classList.remove('hidden');

    if (pingTimer) clearTimeout(pingTimer);
    pingTimer = setTimeout(() => {
      popup.classList.add('hidden');
    }, 5000);

    // 로그에도 추가
    addLogEntry(
      `📍 <strong>${escapeHtml(payload.from)}</strong>의 핑: ${escapeHtml(payload.targetZone)} — "${escapeHtml(payload.message || '')}"`,
      'ping'
    );
  }

  function closePingPopup() {
    const popup = document.getElementById('pingPopup');
    popup?.classList.add('hidden');
    if (pingTimer) clearTimeout(pingTimer);
  }

  // ============================================================
  // 플레이어 목록 오버레이
  // ============================================================
  function togglePlayersOverlay() {
    playersOverlayOpen = !playersOverlayOpen;
    const popup = document.getElementById('playersListPopup');
    popup?.classList.toggle('hidden', !playersOverlayOpen);
  }

  function updatePlayersOverlay(allPlayers, myPlayerId) {
    const container = document.getElementById('playersList');
    const countEl = document.getElementById('aliveCount');
    if (!container) return;

    const alive = allPlayers.filter(p => p.alive).length;
    if (countEl) countEl.textContent = alive;

    container.innerHTML = '';
    allPlayers.forEach(player => {
      const el = document.createElement('div');
      el.className = 'player-entry';

      const color = getPlayerColor(player, myPlayerId);
      el.innerHTML = `
        <span class="player-entry-dot" style="background:${color}"></span>
        <span class="player-entry-name">${escapeHtml(player.name)}${player.id === myPlayerId ? ' (나)' : ''}</span>
        <span class="player-entry-status ${player.alive ? 'alive' : 'dead'}">
          ${player.alive ? '생존' : '사망'}
        </span>
      `;
      container.appendChild(el);
    });
  }

  function getPlayerColor(player, myPlayerId) {
    if (player.id === myPlayerId) return '#4a9eff';
    if (!player.alive) return '#555';
    // 역할을 알 수 없는 경우 기본 색
    const roleColors = {
      citizen: '#4a9eff', tanker: '#00e5cc', healer: '#2dc653',
      mafia: '#e63946', spy: '#9b5de5'
    };
    return roleColors[player.role] || '#c4a35a';
  }

  // ============================================================
  // HUD 업데이트
  // ============================================================
  function updateHUD(gameState, myPlayer) {
    // 턴
    const turnEl = document.getElementById('hudTurn');
    if (turnEl) turnEl.textContent = gameState.turn;

    // 내 역할
    const roleEl = document.getElementById('myRoleName');
    const roleDot = document.getElementById('myRoleDot');
    if (roleEl && myPlayer) {
      const roleNames = {
        citizen: '시민', tanker: '탱커', healer: '힐러',
        mafia: '마피아', spy: '스파이'
      };
      const roleColors = {
        citizen: '#4a9eff', tanker: '#00e5cc', healer: '#2dc653',
        mafia: '#e63946', spy: '#9b5de5'
      };
      roleEl.textContent = roleNames[myPlayer.role] || '-';
      if (roleDot) roleDot.style.background = roleColors[myPlayer.role] || '#c4a35a';
    }

    // HP
    if (myPlayer) {
      const hp = myPlayer.stats?.hp ?? 100;
      const maxHp = myPlayer.stats?.maxHp ?? 100;
      const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));

      const hpText = document.getElementById('myHpText');
      const hpFill = document.getElementById('myHpFill');
      if (hpText) hpText.textContent = `${hp}/${maxHp}`;
      if (hpFill) hpFill.style.width = `${pct}%`;
    }

    // 턴 진행상황
    const progressText = document.getElementById('turnProgressText');
    if (progressText) {
      progressText.textContent = `${gameState.turnCompletedCount}/${gameState.totalAlive} 완료`;
    }
  }

  // ============================================================
  // 타이머
  // ============================================================
  let timerInterval = null;
  let timerSeconds = 60;

  function startTimer(seconds) {
    timerSeconds = seconds;
    if (timerInterval) clearInterval(timerInterval);

    const barFill = document.getElementById('timerBarFill');
    const timerText = document.getElementById('timerText');

    timerInterval = setInterval(() => {
      timerSeconds--;

      if (timerText) timerText.textContent = timerSeconds;
      if (barFill) {
        const pct = (timerSeconds / seconds) * 100;
        barFill.style.width = `${pct}%`;

        if (timerSeconds <= 10) {
          barFill.classList.add('warning');
          if (timerSeconds <= 5) showToast(`⏰ ${timerSeconds}초!`, 'warning');
        } else {
          barFill.classList.remove('warning');
        }
      }

      if (timerSeconds <= 0) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  // ============================================================
  // 캐릭터 패널 업데이트
  // ============================================================
  function updateCharacterPanel(myPlayer, zones) {
    if (!myPlayer) return;

    // 역할 이미지
    const avatarImg = document.getElementById('charAvatarImg');
    if (avatarImg) {
      avatarImg.src = getRoleImageUrl(myPlayer.role);
      avatarImg.alt = myPlayer.role;
    }

    // 현재 구역 배지
    const zoneBadge = document.getElementById('myZoneBadge');
    if (zoneBadge && zones) {
      const zone = zones[myPlayer.zoneId];
      if (zone) zoneBadge.textContent = zone.name;
    }

    // 능력치 바
    const atkVal = myPlayer.stats?.attack ?? 10;
    const defVal = myPlayer.stats?.defense ?? 10;
    const healVal = myPlayer.stats?.heal ?? 10;
    const maxStat = Math.max(atkVal, defVal, healVal, 30);

    updateStatBar('statAtk', 'statAtkVal', atkVal, maxStat);
    updateStatBar('statDef', 'statDefVal', defVal, maxStat);
    updateStatBar('statHeal', 'statHealVal', healVal, maxStat);

    // 부스트 표시
    const boostIndicator = document.getElementById('boostIndicator');
    if (boostIndicator) {
      const hasBoost = (myPlayer.defenseBoost > 0) || (myPlayer.healBoost > 0);
      boostIndicator.style.display = hasBoost ? 'block' : 'none';
    }
  }

  function updateStatBar(barId, valId, value, max) {
    const bar = document.getElementById(barId);
    const valEl = document.getElementById(valId);
    if (bar) bar.style.width = `${Math.min(100, (value / max) * 100)}%`;
    if (valEl) valEl.textContent = value;
  }

  // ============================================================
  // 구역 정보 패널 업데이트
  // ============================================================
  function updateZonePanel(zone, myPlayer, onMonsterClick, onGimmickClick) {
    if (!zone) return;

    const nameEl = document.getElementById('zoneNameBig');
    const descEl = document.getElementById('zoneDesc');
    const monstersEl = document.getElementById('zoneMonsters');
    const gimmicksEl = document.getElementById('zoneGimmicks');
    const playersEl = document.getElementById('zonePlayers');

    if (nameEl) nameEl.textContent = zone.name;

    // 지형 설명
    const terrainEffects = {
      plains:    '빠른 이동, 완전 노출',
      forest:    '시민 은신 가능, 몬스터 多',
      hills:     '시야 확보, 방어에 유리',
      cave:      '보물상자 多, 어두움',
      swamp:     '이동 느림, 독 데미지',
      village:   '건물 은신, 상자 多',
      lava:      '화염 몬스터, 고위험 고수익',
      temple:    '룬 기믹, 능력치 부스트',
      mine:      '광물 채취, 어두운 통로',
      tundra:    '이동 느림, 시야 제한',
      desert:    '함정 많음, 은신 어려움',
      fortress:  '마피아 홈그라운드',
      graveyard: '유령 몬스터, 저주 기믹',
      coast:     '숨을 곳 多, 낙사 위험',
      mountain:  '전체 시야, 마지막 결전'
    };
    if (descEl) descEl.textContent = terrainEffects[zone.type] || '';

    // 몬스터 목록
    if (monstersEl) {
      monstersEl.innerHTML = '';
      const aliveMonsters = zone.monsters?.filter(m => m.currentHp > 0) || [];
      if (aliveMonsters.length === 0) {
        monstersEl.innerHTML = '<span style="color:var(--text-dim);font-size:0.75rem">몬스터 없음</span>';
      } else {
        aliveMonsters.forEach(m => {
          const tag = document.createElement('span');
          tag.className = 'monster-tag';
          tag.innerHTML = `${m.icon} ${m.name} <span style="color:var(--text-dim)">(HP:${m.currentHp}/${m.hp})</span>`;
          tag.title = `공격력: ${m.atk} / HP: ${m.currentHp}`;
          tag.onclick = () => onMonsterClick && onMonsterClick(m);
          monstersEl.appendChild(tag);
        });
      }
    }

    // 기믹 목록
    if (gimmicksEl) {
      gimmicksEl.innerHTML = '';
      const gimmicks = zone.gimmicks || [];
      if (gimmicks.length === 0) {
        gimmicksEl.innerHTML = '<span style="color:var(--text-dim);font-size:0.75rem">기믹 없음</span>';
      } else {
        gimmicks.forEach(g => {
          const tag = document.createElement('span');
          tag.className = `gimmick-tag${g.used ? ' used' : ''}`;
          tag.innerHTML = `${g.icon} ${g.name}`;
          tag.title = g.desc;
          if (!g.used) tag.onclick = () => onGimmickClick && onGimmickClick(g);
          gimmicksEl.appendChild(tag);
        });
      }
    }

    // 같은 구역 플레이어
    if (playersEl) {
      playersEl.innerHTML = '';
      const playersInZone = zone.playersInZone || [];
      if (playersInZone.length === 0) {
        playersEl.innerHTML = '<span style="color:var(--text-dim);font-size:0.75rem">혼자</span>';
      } else {
        playersInZone.forEach(p => {
          const tag = document.createElement('span');
          tag.className = 'player-tag';
          const isMe = p.id === myPlayer?.id;
          tag.textContent = `👤 ${p.name}${isMe ? ' (나)' : ''}`;
          playersEl.appendChild(tag);
        });
      }
    }
  }

  // ============================================================
  // 행동 선택 표시
  // ============================================================
  function updateActionDisplay(action, detail) {
    const display = document.getElementById('actionSelectedDisplay');
    if (!display) return;

    if (!action) {
      display.className = 'action-selected-display';
      display.innerHTML = '<i class="fas fa-hourglass-half"></i> 행동을 선택하세요';
      return;
    }

    display.className = 'action-selected-display has-action';
    const icons = { move: '🚶', fight: '⚔️', gimmick: '✨', ping: '📍', camera: '📷' };
    const names = { move: '이동', fight: '전투', gimmick: '기믹 사용', ping: '핑 전송', camera: '카메라 설치' };
    display.innerHTML = `${icons[action] || '✓'} <strong>${names[action] || action}</strong>${detail ? ` — ${detail}` : ''}`;
  }

  // ============================================================
  // 역할 이미지 URL
  // ============================================================
  function getRoleImageUrl(role) {
    const urls = {
      citizen: 'images/char_citizen.png',
      tanker:  'images/char_tanker.png',
      healer:  'images/char_healer.png',
      mafia:   'images/char_mafia.png',
      spy:     'images/char_spy.png'
    };
    return urls[role] || '';
  }

  // ============================================================
  // 게임 오버 화면
  // ============================================================
  function showGameOver(winner, events) {
    const overlay = document.getElementById('gameOverOverlay');
    const icon = document.getElementById('gameOverIcon');
    const title = document.getElementById('gameOverTitle');
    const result = document.getElementById('gameOverResult');
    const eventsEl = document.getElementById('gameOverEvents');

    if (!overlay) return;

    if (winner === 'citizen') {
      icon.textContent = '🏆';
      title.textContent = '시민 팀 승리!';
      result.textContent = '마피아가 처형되었습니다. 정의가 승리했습니다!';
      title.style.color = '#4a9eff';
    } else {
      icon.textContent = '💀';
      title.textContent = '마피아 팀 승리!';
      result.textContent = '모든 시민이 제거되었습니다. 어둠이 땅을 지배합니다...';
      title.style.color = '#e63946';
    }

    if (eventsEl && events) {
      eventsEl.innerHTML = '';
      events.filter(e => e.message).forEach(e => {
        const item = document.createElement('div');
        item.className = 'game-over-event-item';
        item.textContent = e.message;
        eventsEl.appendChild(item);
      });
    }

    overlay.classList.remove('hidden');
  }

  // ============================================================
  // 유틸
  // ============================================================
  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
  }

  // 공개 인터페이스
  return {
    showToast,
    addLogEntry,
    clearLog,
    appendChatMsg,
    switchChatTab,
    getCurrentChatTab,
    showPingPopup,
    closePingPopup,
    togglePlayersOverlay,
    updatePlayersOverlay,
    updateHUD,
    startTimer,
    stopTimer,
    updateCharacterPanel,
    updateZonePanel,
    updateActionDisplay,
    getRoleImageUrl,
    showGameOver,
    escapeHtml
  };

})();
