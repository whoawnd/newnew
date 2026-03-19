/* ============================================================
   Shadow Land — game.js  (버그 수정 완전판)
   핵심 수정:
   1. sessionStorage 키를 lobby.js와 동일하게 통일 (sl_room, sl_player, sl_name, sl_role)
   2. 게임 페이지 진입 시 joinRoom 대신 reconnect 메시지 사용
   3. reconnectSuccess / reconnectFailed 핸들러 추가
   4. gameState 수신 시 myPlayer 역할 세션에 저장
   ============================================================ */

'use strict';

const game = (() => {

  // ============================================================
  // 상태
  // ============================================================
  let ws = null;
  let state = {
    playerId: null,
    playerName: null,
    roomId: null,
    role: null,
    gameState: null,
    myPlayer: null,
    currentAction: null,
    currentActionDetail: null,
    selectedTarget: null,
    turnDone: false,
    cameraCount: 0
  };

  // ============================================================
  // 세션 복원 + WebSocket 연결
  // ============================================================
  function init() {
    // ★ 수정: lobby.js와 동일한 키 사용 (sl_room, sl_player, sl_name, sl_role)
    state.roomId     = sessionStorage.getItem('sl_room');
    state.playerId   = sessionStorage.getItem('sl_player');
    state.playerName = sessionStorage.getItem('sl_name');
    const roleData   = sessionStorage.getItem('sl_role');

    if (!state.roomId || !state.playerName) {
      // sessionStorage 없으면 로비로
      showFallbackError('게임 정보가 없습니다. 로비로 이동합니다.');
      setTimeout(() => window.location.href = '/', 2500);
      return;
    }

    if (roleData) {
      try {
        const parsed = JSON.parse(roleData);
        state.role = parsed.role;
      } catch (e) {}
    }

    // HUD 초기화
    const hudRoomEl = document.getElementById('hudRoomId');
    if (hudRoomEl) hudRoomEl.textContent = state.roomId;

    // WebSocket 연결
    connect();
  }

  function connect() {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${protocol}://${location.host}`);

    ws.onopen = () => {
      // ★ 수정: joinRoom 대신 reconnect 메시지 사용
      // 서버가 게임 중인 방에 기존 플레이어로 재접속 처리
      send('reconnect', { name: state.playerName, roomId: state.roomId });
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleMessage(msg);
      } catch (e) {
        console.error('Parse error:', e);
      }
    };

    ws.onclose = () => {
      ui.showToast('연결이 끊겼습니다. 재연결 중...', 'error');
      setTimeout(connect, 3000);
    };

    ws.onerror = (err) => console.error('WS error:', err);
  }

  function send(type, payload = {}) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }));
    }
  }

  // ============================================================
  // 메시지 핸들러
  // ============================================================
  function handleMessage(msg) {
    switch (msg.type) {
      case 'connected':           onConnected(msg);               break;
      case 'reconnectSuccess':    onReconnectSuccess(msg.payload); break;
      case 'reconnectFailed':     onReconnectFailed(msg.payload);  break;
      case 'joinedRoom':          onJoinedRoom(msg.payload);       break;
      case 'gameState':           onGameState(msg.payload);        break;
      case 'gameStarted':         onGameStarted(msg.payload);      break;
      case 'roleAssigned':        onRoleAssigned(msg.payload);     break;
      case 'newTurn':             onNewTurn(msg.payload);          break;
      case 'turnStatus':          onTurnStatus(msg.payload);       break;
      case 'turnTimeout':         onTurnTimeout(msg.payload);      break;
      case 'turnEvents':          onTurnEvents(msg.payload);       break;
      case 'pingReceived':        onPingReceived(msg.payload);     break;
      case 'cameraPlaced':        onCameraPlaced(msg.payload);     break;
      case 'cameraUpdate':        onCameraUpdate(msg.payload);     break;
      case 'actionConfirmed':     onActionConfirmed(msg.payload);  break;
      case 'chat':                onChat(msg.payload);             break;
      case 'teamChat':            onTeamChat(msg.payload);         break;
      case 'playerDisconnected':  onPlayerDisconnected(msg.payload); break;
      case 'gameOver':            onGameOver(msg.payload);         break;
      case 'lobbyUpdate':         /* 로비 업데이트 무시 */         break;
      case 'error':
        ui.showToast(msg.payload?.msg || '오류 발생', 'error');
        // 게임 진행 중 에러가 아닌 경우만 로그 출력
        console.warn('Server error:', msg.payload?.msg);
        break;
    }
  }

  function onConnected(msg) {
    console.log('[ShadowLand] Connected to server, sending reconnect...');
  }

  // ★ 새로 추가: 재접속 성공
  function onReconnectSuccess(payload) {
    // 서버에서 받은 플레이어 ID 업데이트 (ws가 교체되므로)
    state.playerId = payload.playerId;
    state.role     = payload.role;

    // sessionStorage 업데이트
    sessionStorage.setItem('sl_player', payload.playerId);
    if (payload.role) {
      sessionStorage.setItem('sl_role', JSON.stringify({
        role: payload.role,
        roleName: payload.roleName,
        roleColor: payload.roleColor,
        team: payload.team
      }));
    }

    ui.addLogEntry('🔗 재접속 성공! 게임에 복귀했습니다.', 'system');
    ui.showToast('게임에 복귀했습니다!', 'success');
  }

  // ★ 새로 추가: 재접속 실패
  function onReconnectFailed(payload) {
    const reason = payload?.reason || '재접속에 실패했습니다.';
    ui.showToast(reason, 'error');
    showFallbackError(reason);
    setTimeout(() => window.location.href = '/', 3000);
  }

  function onJoinedRoom(payload) {
    ui.addLogEntry('🔗 서버에 연결되었습니다.', 'system');
  }

  function onGameState(payload) {
    state.gameState = payload;
    state.myPlayer  = payload.myPlayer;

    // 역할 세션 업데이트
    if (!state.role && state.myPlayer?.role) {
      state.role = state.myPlayer.role;
      sessionStorage.setItem('sl_role', JSON.stringify({ role: state.role }));
    }

    // 맵 렌더링
    mapRenderer.render(payload, state);

    // HUD 업데이트
    ui.updateHUD(payload, state.myPlayer);

    // 캐릭터 패널 업데이트
    ui.updateCharacterPanel(state.myPlayer, payload.zones);

    // 현재 구역 정보 업데이트
    const currentZone = payload.zones?.[state.myPlayer?.zoneId];
    if (currentZone) {
      ui.updateZonePanel(
        currentZone,
        state.myPlayer,
        (monster) => onMonsterClick(monster),
        (gimmick) => onGimmickClick(gimmick)
      );
    }

    // 플레이어 목록 업데이트
    ui.updatePlayersOverlay(payload.allPlayers || [], state.playerId);

    // 마피아 카메라 버튼
    if (state.myPlayer?.role === 'mafia') {
      document.getElementById('btnCamera')?.classList.remove('hidden');
      const cameras = state.myPlayer.cameras || [];
      state.cameraCount = cameras.length;
      updateCameraCountDisplay();
    }

    // 역할에 따른 버튼 상태
    updateActionButtonsForRole();
  }

  function onGameStarted(payload) {
    ui.addLogEntry('⚔️ 게임이 시작되었습니다!', 'system');
    ui.startTimer(60);
  }

  function onRoleAssigned(payload) {
    state.role = payload.role;
    // ★ 수정: 올바른 키에 저장
    sessionStorage.setItem('sl_role', JSON.stringify(payload));
    ui.addLogEntry(`🎭 역할 배정: ${payload.roleName}`, 'system');
  }

  function onNewTurn(payload) {
    state.turnDone          = false;
    state.currentAction     = null;
    state.currentActionDetail = null;
    state.selectedTarget    = null;

    // 턴 완료 버튼 초기화
    const btn = document.getElementById('btnTurnComplete');
    if (btn) {
      btn.disabled = false;
      btn.classList.remove('done');
      btn.innerHTML = '<i class="fas fa-check-double"></i> <span>턴 완료</span>';
    }

    cancelAction();
    ui.updateActionDisplay(null);
    ui.startTimer(payload.timeLimit || 60);

    ui.addLogEntry(`🔄 턴 ${payload.turn} 시작! (제한 시간: ${payload.timeLimit}초)`, 'system');
    ui.showToast(`턴 ${payload.turn} 시작!`, 'info');
  }

  function onTurnStatus(payload) {
    const progressText = document.getElementById('turnProgressText');
    if (progressText) {
      progressText.textContent = `${payload.completedCount}/${payload.totalAlive} 완료`;
    }
  }

  function onTurnTimeout(payload) {
    ui.stopTimer();
    ui.showToast('⏰ 시간 초과! 자동으로 턴이 진행됩니다.', 'warning');
    ui.addLogEntry('⏰ 턴 시간 초과로 자동 진행되었습니다.', 'system');
  }

  function onTurnEvents(payload) {
    ui.stopTimer();

    if (payload.events && payload.events.length > 0) {
      payload.events.forEach(event => {
        if (!event.message) return;

        let logType = 'system';
        if (event.type === 'playerDeath' || event.type === 'mafiaExecuted') logType = 'death';
        else if (event.type === 'combat' || event.type === 'monsterDefeated')  logType = 'combat';
        else if (event.type === 'gimmick')   logType = 'gimmick';
        else if (event.type === 'move')      logType = 'move';
        else if (event.type === 'zoneShrinkWarning' || event.type === 'zoneClosed' || event.type === 'forcedMove') logType = 'shrink';

        ui.addLogEntry(event.message, logType);

        if (event.type === 'playerDeath' || event.type === 'mafiaExecuted') {
          ui.showToast(event.message, 'error', 5000);
        } else if (event.type === 'zoneShrinkWarning') {
          ui.showToast(event.message, 'warning', 6000);
        }
      });
    }
  }

  function onPingReceived(payload) {
    ui.showPingPopup(payload);
  }

  function onCameraPlaced(payload) {
    state.cameraCount = (payload.cameras || []).length;
    updateCameraCountDisplay();
    ui.showToast(`📷 카메라가 설치되었습니다! (${state.cameraCount}/3)`, 'success');
    ui.addLogEntry(`📷 카메라 설치 완료`, 'system');
    cancelAction();
  }

  function onCameraUpdate(payload) {
    state.cameraCount = (payload.cameras || []).length;
    updateCameraCountDisplay();
  }

  function onActionConfirmed(payload) {
    const actionNames = { move: '이동', fight: '전투', gimmick: '기믹 사용', ping: '핑 전송', camera: '카메라 설치' };
    ui.addLogEntry(`✓ 행동 확정: ${actionNames[payload.actionType] || payload.actionType}`, 'system');
  }

  function onChat(payload) {
    ui.appendChatMsg(payload, state.playerId);
  }

  function onTeamChat(payload) {
    ui.appendChatMsg({ ...payload, type: 'team' }, state.playerId);
  }

  function onPlayerDisconnected(payload) {
    ui.addLogEntry(`⚠️ ${ui.escapeHtml(payload.playerName)}이(가) 연결을 끊었습니다.`, 'system');
    ui.showToast(`${payload.playerName} 연결 끊김`, 'warning');
  }

  function onGameOver(payload) {
    ui.stopTimer();
    ui.showGameOver(payload.winner, payload.events);

    if (payload.winner === 'citizen') {
      ui.addLogEntry('🏆 시민 팀이 승리했습니다!', 'system');
    } else {
      ui.addLogEntry('💀 마피아 팀이 승리했습니다!', 'death');
    }
  }

  // ============================================================
  // 행동 선택
  // ============================================================
  function selectAction(actionType) {
    if (state.turnDone) {
      ui.showToast('이미 턴을 완료했습니다.', 'info');
      return;
    }

    const role = state.myPlayer?.role;

    if (actionType === 'fight' && role === 'citizen') {
      ui.showToast('시민은 직접 전투가 불가능합니다!', 'error');
      return;
    }
    if (actionType === 'ping' && role !== 'citizen') {
      ui.showToast('핑 전송은 시민만 가능합니다!', 'error');
      return;
    }
    if (actionType === 'camera') {
      if (role !== 'mafia') {
        ui.showToast('카메라 설치는 마피아만 가능합니다!', 'error');
        return;
      }
      if (state.cameraCount >= 3) {
        ui.showToast('카메라는 최대 3개까지 설치 가능합니다.', 'error');
        return;
      }
    }

    cancelAction();
    state.currentAction = actionType;

    document.querySelectorAll('.action-btn').forEach(btn => btn.classList.remove('active'));
    const capKey = actionType.charAt(0).toUpperCase() + actionType.slice(1);
    document.getElementById(`btn${capKey}`)?.classList.add('active');

    hideAllActionDetails();
    document.getElementById(`actionDetail${capKey}`)?.classList.remove('hidden');

    if (actionType === 'fight')   populateFightTargets();
    if (actionType === 'gimmick') populateGimmickTargets();

    mapRenderer.setActionMode(actionType);
    ui.updateActionDisplay(actionType);
  }

  function cancelAction() {
    state.currentAction       = null;
    state.currentActionDetail = null;
    state.selectedTarget      = null;

    document.querySelectorAll('.action-btn').forEach(btn => btn.classList.remove('active'));
    hideAllActionDetails();
    mapRenderer.setActionMode(null);
    ui.updateActionDisplay(null);
  }

  function hideAllActionDetails() {
    document.querySelectorAll('.action-detail').forEach(el => el.classList.add('hidden'));
  }

  function populateFightTargets() {
    const container = document.getElementById('fightTargetList');
    if (!container || !state.gameState) return;

    container.innerHTML = '';
    const myZoneId = state.myPlayer?.zoneId;
    const zone = state.gameState.zones?.[myZoneId];
    const monsters = zone?.monsters?.filter(m => m.currentHp > 0) || [];

    if (monsters.length === 0) {
      container.innerHTML = '<p style="font-size:0.8rem;color:var(--text-dim)">현재 구역에 몬스터가 없습니다.</p>';
      return;
    }

    monsters.forEach(m => {
      const item = document.createElement('div');
      item.className = 'target-item';
      item.innerHTML = `${m.icon} <strong>${m.name}</strong> <span style="color:var(--text-dim)">HP:${m.currentHp}/${m.hp} ATK:${m.atk}</span>`;
      item.onclick = () => {
        document.querySelectorAll('.target-item').forEach(i => i.classList.remove('selected'));
        item.classList.add('selected');
        state.selectedTarget = m;
        state.currentActionDetail = m.name;
        send('playerAction', { actionType: 'fight', targetMonsterId: m.id });
        ui.updateActionDisplay('fight', m.name);
        ui.showToast(`${m.icon} ${m.name}과(와) 전투 준비`, 'info');
      };
      container.appendChild(item);
    });
  }

  function populateGimmickTargets() {
    const container = document.getElementById('gimmickTargetList');
    if (!container || !state.gameState) return;

    container.innerHTML = '';
    const myZoneId = state.myPlayer?.zoneId;
    const zone = state.gameState.zones?.[myZoneId];
    const gimmicks = zone?.gimmicks?.filter(g => !g.used) || [];

    if (gimmicks.length === 0) {
      container.innerHTML = '<p style="font-size:0.8rem;color:var(--text-dim)">사용 가능한 기믹이 없습니다.</p>';
      return;
    }

    gimmicks.forEach(g => {
      if (g.type === 'passage' && state.myPlayer?.role !== 'citizen') return;
      const item = document.createElement('div');
      item.className = 'target-item';
      item.innerHTML = `${g.icon} <strong>${g.name}</strong> <span style="color:var(--text-dim);font-size:0.75rem">${g.desc}</span>`;
      item.onclick = () => {
        document.querySelectorAll('.target-item').forEach(i => i.classList.remove('selected'));
        item.classList.add('selected');
        state.selectedTarget = g;
        state.currentActionDetail = g.name;
        send('playerAction', { actionType: 'gimmick', targetGimmickId: g.id });
        ui.updateActionDisplay('gimmick', g.name);
        ui.showToast(`✨ ${g.name} 사용 준비`, 'info');
      };
      container.appendChild(item);
    });
  }

  // 맵 클릭 핸들러
  function onZoneClick(zoneId) {
    if (!state.currentAction) return;
    const zone = state.gameState?.zones?.[zoneId];
    if (!zone) return;

    if (state.currentAction === 'move') {
      if (zone.closed) { ui.showToast('붕괴된 구역으로 이동할 수 없습니다!', 'error'); return; }
      if (zoneId === state.myPlayer?.zoneId) { ui.showToast('이미 해당 구역에 있습니다.', 'info'); return; }
      state.selectedTarget = zoneId;
      state.currentActionDetail = zone.name;
      send('playerAction', { actionType: 'move', targetZoneId: zoneId });
      ui.updateActionDisplay('move', zone.name);
      ui.showToast(`🚶 ${zone.name}으로 이동 준비`, 'info');

    } else if (state.currentAction === 'ping') {
      if (zone.closed) { ui.showToast('붕괴된 구역으로 핑을 보낼 수 없습니다!', 'error'); return; }
      const message = document.getElementById('pingMessage')?.value || '';
      send('sendPing', { targetZoneId: zoneId, message });
      ui.updateActionDisplay('ping', zone.name);
      ui.showToast(`📍 ${zone.name}으로 핑 전송!`, 'success');
      cancelAction();

    } else if (state.currentAction === 'camera') {
      if (state.myPlayer?.role !== 'mafia') return;
      if (zone.closed) { ui.showToast('붕괴된 구역에는 카메라를 설치할 수 없습니다!', 'error'); return; }
      send('placeCamera', { zoneId });
      ui.updateActionDisplay('camera', zone.name);
    }
  }

  function onMonsterClick(monster) {
    if (state.turnDone || !monster) return;
    selectAction('fight');
    setTimeout(() => {
      state.selectedTarget = monster;
      state.currentActionDetail = monster.name;
      send('playerAction', { actionType: 'fight', targetMonsterId: monster.id });
      ui.updateActionDisplay('fight', monster.name);
    }, 100);
  }

  function onGimmickClick(gimmick) {
    if (state.turnDone || !gimmick || gimmick.used) return;
    selectAction('gimmick');
    setTimeout(() => {
      state.selectedTarget = gimmick;
      state.currentActionDetail = gimmick.name;
      send('playerAction', { actionType: 'gimmick', targetGimmickId: gimmick.id });
      ui.updateActionDisplay('gimmick', gimmick.name);
    }, 100);
  }

  // ============================================================
  // 턴 완료
  // ============================================================
  function completeTurn() {
    if (state.turnDone) {
      ui.showToast('이미 턴을 완료했습니다.', 'info');
      return;
    }

    send('turnComplete', {});
    state.turnDone = true;

    const btn = document.getElementById('btnTurnComplete');
    if (btn) {
      btn.disabled = true;
      btn.classList.add('done');
      btn.innerHTML = '<i class="fas fa-check-double"></i> <span>대기 중...</span>';
    }

    ui.addLogEntry('✅ 턴 완료! 다른 플레이어를 기다리는 중...', 'system');
    ui.showToast('턴 완료! 대기 중...', 'success');
  }

  // ============================================================
  // 채팅
  // ============================================================
  function sendChat() {
    const input = document.getElementById('gameChatInput');
    const message = input?.value.trim();
    if (!message) return;

    const tab = ui.getCurrentChatTab();
    if (tab === 'team') {
      send('teamChat', { message });
    } else {
      send('chat', { message });
    }

    if (input) input.value = '';
  }

  // ============================================================
  // 역할 기반 버튼 업데이트
  // ============================================================
  function updateActionButtonsForRole() {
    const role = state.myPlayer?.role;
    if (!role) return;

    const btnFight  = document.getElementById('btnFight');
    const btnPing   = document.getElementById('btnPing');
    const btnCamera = document.getElementById('btnCamera');

    if (role === 'citizen') {
      btnFight?.classList.add('disabled-action');
      if (btnFight) btnFight.title = '시민은 전투 불가';
      btnPing?.classList.remove('hidden');
    } else {
      btnFight?.classList.remove('disabled-action');
      btnPing?.classList.add('hidden');
    }

    if (role === 'mafia') {
      btnCamera?.classList.remove('hidden');
    }
  }

  function updateCameraCountDisplay() {
    const el = document.getElementById('cameraCountLeft');
    if (el) el.textContent = 3 - state.cameraCount;
  }

  // ============================================================
  // 폴백 에러 표시 (sessionStorage 없을 때)
  // ============================================================
  function showFallbackError(message) {
    const body = document.body;
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position:fixed;inset:0;background:rgba(10,10,26,0.95);
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      z-index:9999;font-family:'Rajdhani',sans-serif;color:#c4a35a;
    `;
    overlay.innerHTML = `
      <div style="font-size:3rem;margin-bottom:1rem">⚠️</div>
      <h2 style="font-family:'Cinzel',serif;margin-bottom:0.5rem">접속 오류</h2>
      <p style="color:#aaa;text-align:center;max-width:400px">${message}</p>
      <p style="color:#666;font-size:0.85rem;margin-top:1rem">잠시 후 로비로 이동합니다...</p>
    `;
    body.appendChild(overlay);
  }

  // ============================================================
  // 초기화
  // ============================================================
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    selectAction,
    cancelAction,
    completeTurn,
    sendChat,
    onZoneClick,
    getState: () => state
  };

})();
