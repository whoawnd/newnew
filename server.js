const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// static 파일 서빙 (public 폴더 전체)
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// ============================================================
// 게임 데이터 정의
// ============================================================

const ROLES = ['citizen', 'citizen', 'citizen', 'tanker', 'healer', 'mafia', 'spy'];

const ROLE_INFO = {
  citizen: { name: '시민',   team: 'citizen', color: '#4a9eff', canFight: false },
  tanker:  { name: '탱커',   team: 'citizen', color: '#00e5cc', canFight: true  },
  healer:  { name: '힐러',   team: 'citizen', color: '#2dc653', canFight: true  },
  mafia:   { name: '마피아', team: 'mafia',   color: '#e63946', canFight: true  },
  spy:     { name: '스파이', team: 'mafia',   color: '#9b5de5', canFight: true  }
};

const ZONES = [
  { id: 0,  name: '황금 평원',    type: 'plains',    row: 0, col: 0 },
  { id: 1,  name: '어둠의 숲',    type: 'forest',    row: 0, col: 1 },
  { id: 2,  name: '바위 언덕',    type: 'hills',     row: 0, col: 2 },
  { id: 3,  name: '수정 동굴',    type: 'cave',      row: 0, col: 3 },
  { id: 4,  name: '독 늪지',      type: 'swamp',     row: 0, col: 4 },
  { id: 5,  name: '폐허 마을',    type: 'village',   row: 1, col: 0 },
  { id: 6,  name: '용암 지대',    type: 'lava',      row: 1, col: 1 },
  { id: 7,  name: '고대 신전',    type: 'temple',    row: 1, col: 2 },
  { id: 8,  name: '광산 갱도',    type: 'mine',      row: 1, col: 3 },
  { id: 9,  name: '얼음 설원',    type: 'tundra',    row: 1, col: 4 },
  { id: 10, name: '사막 오아시스',type: 'desert',    row: 2, col: 0 },
  { id: 11, name: '어둠의 요새',  type: 'fortress',  row: 2, col: 1 },
  { id: 12, name: '묘지',         type: 'graveyard', row: 2, col: 2 },
  { id: 13, name: '절벽 해안',    type: 'coast',     row: 2, col: 3 },
  { id: 14, name: '산 정상',      type: 'mountain',  row: 2, col: 4 }
];

const MONSTER_TEMPLATES = [
  { type: 'wolf',   name: '늑대',          icon: '🐺', atk: 5,  hp: 20, statReward: 2 },
  { type: 'ghost',  name: '유령',          icon: '👻', atk: 3,  hp: 15, statReward: 2 },
  { type: 'fire',   name: '화염 정령',     icon: '🔥', atk: 8,  hp: 30, statReward: 4 },
  { type: 'zombie', name: '좀비',          icon: '🧟', atk: 4,  hp: 25, statReward: 3 },
  { type: 'eagle',  name: '독수리',        icon: '🦅', atk: 6,  hp: 18, statReward: 3 },
  { type: 'golem',  name: '크리스탈 골렘', icon: '💎', atk: 10, hp: 50, statReward: 8, isBoss: true }
];

const GIMMICK_TEMPLATES = [
  { type: 'chest',   name: '보물상자',    icon: '📦', desc: '능력치 랜덤 획득 (+2~5)' },
  { type: 'alchemy', name: '연금술 단지', icon: '⚗️', desc: '공격력 임시 +5 (3턴)' },
  { type: 'altar',   name: '마력의 제단', icon: '🔮', desc: '팀 전체 능력치 +3' },
  { type: 'portal',  name: '전이 포탈',   icon: '🌀', desc: '다른 구역으로 순간이동' },
  { type: 'passage', name: '비밀 통로',   icon: '🕯️', desc: '시민만 사용 가능한 숨겨진 경로' },
  { type: 'curse',   name: '저주의 석판', icon: '💀', desc: '랜덤 디버프' }
];

// ============================================================
// 게임 방 관리
// ============================================================
const rooms = new Map();       // roomId -> gameRoom
const playerToRoom = new Map(); // ws.id -> roomId

function createRoom(roomId) {
  const zoneData = ZONES.map(z => {
    const monsters = [];
    const gimmicks = [];
    const numMonsters = Math.floor(Math.random() * 3) + 1;
    for (let i = 0; i < numMonsters; i++) {
      const tmpl = MONSTER_TEMPLATES[Math.floor(Math.random() * (MONSTER_TEMPLATES.length - 1))];
      monsters.push({ ...tmpl, id: uuidv4(), currentHp: tmpl.hp });
    }
    if (Math.random() < 0.2) {
      const boss = MONSTER_TEMPLATES[MONSTER_TEMPLATES.length - 1];
      monsters.push({ ...boss, id: uuidv4(), currentHp: boss.hp });
    }
    const numGimmicks = Math.floor(Math.random() * 2) + 1;
    for (let i = 0; i < numGimmicks; i++) {
      const tmpl = GIMMICK_TEMPLATES[Math.floor(Math.random() * GIMMICK_TEMPLATES.length)];
      gimmicks.push({ ...tmpl, id: uuidv4(), used: false });
    }
    return { ...z, monsters, gimmicks, closed: false, closingWarning: false };
  });

  return {
    id: roomId,
    players: new Map(),
    phase: 'lobby',  // lobby | playing | ended
    turn: 0,
    turnCompletedPlayers: new Set(),
    cameras: [],
    closedZones: [],
    zones: zoneData,
    winner: null,
    turnTimer: null
  };
}

function createPlayer(ws, name, roomId) {
  return {
    id: ws.id,
    ws,
    name,
    roomId,
    role: null,
    zoneId: Math.floor(Math.random() * 15),
    stats: { attack: 10, defense: 10, heal: 10, hp: 100, maxHp: 100 },
    alive: true,
    ready: false,
    turnDone: false,
    action: null,
    defenseBoost: 0,
    healBoost: 0
  };
}

// ============================================================
// WebSocket 연결 처리
// ============================================================
wss.on('connection', (ws) => {
  ws.id = uuidv4();
  ws.isAlive = true;

  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      handleMessage(ws, msg);
    } catch (e) {
      console.error('Invalid message:', e.message);
    }
  });

  ws.on('close', () => handleDisconnect(ws));
  ws.on('error', (err) => console.error('WS error:', err.message));

  send(ws, { type: 'connected', id: ws.id });
});

// Heartbeat
const heartbeat = setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);
wss.on('close', () => clearInterval(heartbeat));

// ============================================================
// 메시지 라우팅
// ============================================================
function handleMessage(ws, msg) {
  const { type, payload } = msg;
  switch (type) {
    case 'joinRoom':     handleJoinRoom(ws, payload);     break;
    case 'reconnect':    handleReconnect(ws, payload);    break;
    case 'setReady':     handleSetReady(ws, payload);     break;
    case 'startGame':    handleStartGame(ws, payload);    break;
    case 'playerAction': handlePlayerAction(ws, payload); break;
    case 'turnComplete': handleTurnComplete(ws, payload); break;
    case 'placeCamera':  handlePlaceCamera(ws, payload);  break;
    case 'sendPing':     handleSendPing(ws, payload);     break;
    case 'chat':         handleChat(ws, payload);         break;
    case 'teamChat':     handleTeamChat(ws, payload);     break;
    default:
      send(ws, { type: 'error', payload: { msg: '알 수 없는 메시지 타입' } });
  }
}

// ============================================================
// 로비 핸들러
// ============================================================
function handleJoinRoom(ws, { name, roomId }) {
  if (!name || !roomId) {
    return send(ws, { type: 'error', payload: { msg: '이름과 방 ID가 필요합니다.' } });
  }

  let room = rooms.get(roomId);
  if (!room) {
    room = createRoom(roomId);
    rooms.set(roomId, room);
  }

  // 게임 중인 방에 새 플레이어 입장 차단
  if (room.phase === 'playing' || room.phase === 'ended') {
    return send(ws, { type: 'error', payload: { msg: '이미 게임이 진행 중인 방입니다. reconnect 메시지를 사용하세요.' } });
  }

  if (room.players.size >= 7) {
    return send(ws, { type: 'error', payload: { msg: '방이 가득 찼습니다. (최대 7명)' } });
  }

  // 닉네임 중복
  for (const [, p] of room.players) {
    if (p.name === name) {
      return send(ws, { type: 'error', payload: { msg: '이미 사용 중인 닉네임입니다.' } });
    }
  }

  const player = createPlayer(ws, name, roomId);
  room.players.set(ws.id, player);
  playerToRoom.set(ws.id, roomId);

  send(ws, {
    type: 'joinedRoom',
    payload: { roomId, playerId: ws.id, playerName: name, players: getLobbyPlayers(room) }
  });

  broadcastToRoom(room, {
    type: 'lobbyUpdate',
    payload: { players: getLobbyPlayers(room) }
  }, ws.id);

  console.log(`[Room ${roomId}] ${name} joined. Total: ${room.players.size}`);
}

// ============================================================
// 게임 중 재접속 핸들러 (핵심 수정)
// ============================================================
function handleReconnect(ws, { name, roomId }) {
  if (!name || !roomId) {
    return send(ws, { type: 'error', payload: { msg: '재접속에 필요한 정보가 없습니다.' } });
  }

  const room = rooms.get(roomId);
  if (!room) {
    // 방이 없으면 로비로 리다이렉트
    return send(ws, { type: 'reconnectFailed', payload: { reason: '방을 찾을 수 없습니다. 로비로 이동합니다.' } });
  }

  // 같은 이름의 플레이어를 찾아 ws 교체
  let foundPlayer = null;
  for (const [oldId, player] of room.players) {
    if (player.name === name) {
      foundPlayer = player;
      // 기존 맵 엔트리 제거 후 새 ws.id로 재등록
      room.players.delete(oldId);
      playerToRoom.delete(oldId);

      player.id = ws.id;
      player.ws = ws;
      room.players.set(ws.id, player);
      playerToRoom.set(ws.id, roomId);
      break;
    }
  }

  if (!foundPlayer) {
    // 플레이어를 못 찾으면 새 플레이어로 로비에 합류 시도
    if (room.phase === 'lobby' && room.players.size < 7) {
      handleJoinRoom(ws, { name, roomId });
    } else {
      send(ws, { type: 'reconnectFailed', payload: { reason: '게임 중인 방에 참여할 수 없습니다.' } });
    }
    return;
  }

  // 재접속 성공: 역할 정보 재전송
  send(ws, {
    type: 'reconnectSuccess',
    payload: {
      playerId: ws.id,
      playerName: name,
      roomId,
      role: foundPlayer.role,
      roleName: ROLE_INFO[foundPlayer.role]?.name || '',
      roleColor: ROLE_INFO[foundPlayer.role]?.color || '',
      team: ROLE_INFO[foundPlayer.role]?.team || ''
    }
  });

  // 현재 게임 상태 전송
  if (room.phase === 'playing') {
    broadcastGameState(room);
    send(ws, { type: 'newTurn', payload: { turn: room.turn, timeLimit: 60 } });
  }

  console.log(`[Room ${roomId}] ${name} reconnected.`);
}

function handleSetReady(ws, { ready }) {
  const room = getRoomForWs(ws);
  if (!room || room.phase !== 'lobby') return;
  const player = room.players.get(ws.id);
  if (!player) return;

  player.ready = !!ready;
  broadcastToRoom(room, {
    type: 'lobbyUpdate',
    payload: { players: getLobbyPlayers(room) }
  });
}

function handleStartGame(ws, payload) {
  const room = getRoomForWs(ws);
  if (!room) return;

  if (room.phase !== 'lobby') {
    return send(ws, { type: 'error', payload: { msg: '이미 게임이 시작되었습니다.' } });
  }
  if (room.players.size < 2) {
    return send(ws, { type: 'error', payload: { msg: '최소 2명이 필요합니다.' } });
  }

  assignRoles(room);
  room.phase = 'playing';
  room.turn = 1;

  // 각 플레이어에게 역할 전송
  for (const [, player] of room.players) {
    if (!player.ws) continue;
    send(player.ws, {
      type: 'roleAssigned',
      payload: {
        role: player.role,
        roleName: ROLE_INFO[player.role].name,
        roleColor: ROLE_INFO[player.role].color,
        team: ROLE_INFO[player.role].team,
        description: getRoleDescription(player.role)
      }
    });
  }

  // 5초 후 게임 상태 브로드캐스트 + 턴 시작
  // (클라이언트가 역할 카드를 볼 시간)
  setTimeout(() => {
    if (room.phase !== 'playing') return;
    broadcastGameState(room);
    broadcastToRoom(room, { type: 'gameStarted', payload: { turn: room.turn } });
    startTurnTimer(room);
  }, 5000);

  console.log(`[Room ${room.id}] Game started with ${room.players.size} players`);
}

// ============================================================
// 게임 핸들러
// ============================================================
function handlePlayerAction(ws, { actionType, targetZoneId, targetMonsterId, targetGimmickId }) {
  const room = getRoomForWs(ws);
  if (!room || room.phase !== 'playing') return;
  const player = room.players.get(ws.id);
  if (!player || !player.alive || player.turnDone) return;

  player.action = { actionType, targetZoneId, targetMonsterId, targetGimmickId };
  send(ws, { type: 'actionConfirmed', payload: { actionType } });
}

function handleTurnComplete(ws, payload) {
  const room = getRoomForWs(ws);
  if (!room || room.phase !== 'playing') return;
  const player = room.players.get(ws.id);
  if (!player || !player.alive || player.turnDone) return;

  player.turnDone = true;
  room.turnCompletedPlayers.add(ws.id);

  const alivePlayers = getAlivePlayers(room);
  broadcastToRoom(room, {
    type: 'turnStatus',
    payload: { completedCount: room.turnCompletedPlayers.size, totalAlive: alivePlayers.length }
  });

  if (room.turnCompletedPlayers.size >= alivePlayers.length) {
    processTurn(room);
  }
}

function handlePlaceCamera(ws, { zoneId }) {
  const room = getRoomForWs(ws);
  if (!room || room.phase !== 'playing') return;
  const player = room.players.get(ws.id);
  if (!player || player.role !== 'mafia') return;

  const myCount = room.cameras.filter(c => c.playerId === ws.id).length;
  if (myCount >= 3) {
    return send(ws, { type: 'error', payload: { msg: '카메라는 최대 3개까지 설치 가능합니다.' } });
  }

  room.cameras.push({ playerId: ws.id, zoneId, id: uuidv4() });
  send(ws, {
    type: 'cameraPlaced',
    payload: { zoneId, cameras: room.cameras.filter(c => c.playerId === ws.id) }
  });
}

function handleSendPing(ws, { targetZoneId, message }) {
  const room = getRoomForWs(ws);
  if (!room || room.phase !== 'playing') return;
  const player = room.players.get(ws.id);
  if (!player || player.role !== 'citizen' || !player.alive) return;

  let finalMessage = message || '';
  // 스파이가 같은 구역이면 50% 확률 교란
  for (const [, p] of room.players) {
    if (p.role === 'spy' && p.zoneId === player.zoneId && p.alive) {
      if (Math.random() < 0.5) {
        finalMessage = distortPingMessage(message);
      }
      break;
    }
  }

  for (const [, p] of room.players) {
    if (p.alive && ROLE_INFO[p.role]?.team === 'citizen' && p.ws) {
      send(p.ws, {
        type: 'pingReceived',
        payload: {
          from: player.name,
          fromZone: ZONES[player.zoneId]?.name || '',
          targetZone: ZONES[targetZoneId]?.name || '',
          targetZoneId,
          message: finalMessage
        }
      });
    }
  }
}

function handleChat(ws, { message }) {
  const room = getRoomForWs(ws);
  if (!room) return;
  const player = room.players.get(ws.id);
  if (!player) return;

  const chatMsg = {
    id: uuidv4(),
    playerId: ws.id,
    playerName: player.name,
    message: String(message).substring(0, 200),
    timestamp: Date.now(),
    type: 'public'
  };
  broadcastToRoom(room, { type: 'chat', payload: chatMsg });
}

function handleTeamChat(ws, { message }) {
  const room = getRoomForWs(ws);
  if (!room) return;
  const player = room.players.get(ws.id);
  if (!player) return;

  const team = ROLE_INFO[player.role]?.team;
  if (!team) return;

  const chatMsg = {
    id: uuidv4(),
    playerId: ws.id,
    playerName: player.name,
    message: String(message).substring(0, 200),
    timestamp: Date.now(),
    type: 'team',
    team
  };
  for (const [, p] of room.players) {
    if (p.alive && ROLE_INFO[p.role]?.team === team && p.ws) {
      send(p.ws, { type: 'teamChat', payload: chatMsg });
    }
  }
}

function handleDisconnect(ws) {
  const roomId = playerToRoom.get(ws.id);
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) { playerToRoom.delete(ws.id); return; }

  const player = room.players.get(ws.id);
  if (player) {
    if (room.phase === 'lobby') {
      room.players.delete(ws.id);
      broadcastToRoom(room, {
        type: 'lobbyUpdate',
        payload: { players: getLobbyPlayers(room) }
      });
    } else {
      // 게임 중: ws만 null로 (재접속 대기)
      player.ws = null;
      broadcastToRoom(room, {
        type: 'playerDisconnected',
        payload: { playerId: ws.id, playerName: player.name }
      });
    }
  }

  playerToRoom.delete(ws.id);

  if (room.players.size === 0) {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    rooms.delete(roomId);
  }
}

// ============================================================
// 게임 로직
// ============================================================
function assignRoles(room) {
  const players = [...room.players.values()];
  const n = players.length;

  let pool;
  if (n <= 2)      pool = ['citizen', 'mafia'];
  else if (n <= 3) pool = ['citizen', 'citizen', 'mafia'];
  else if (n <= 4) pool = ['citizen', 'citizen', 'tanker', 'mafia'];
  else if (n <= 5) pool = ['citizen', 'citizen', 'tanker', 'healer', 'mafia'];
  else if (n <= 6) pool = ['citizen', 'citizen', 'tanker', 'healer', 'mafia', 'spy'];
  else             pool = [...ROLES];

  // Fisher-Yates 셔플
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // 초기 위치 셔플
  const zoneList = Array.from({ length: 15 }, (_, i) => i);
  for (let i = zoneList.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [zoneList[i], zoneList[j]] = [zoneList[j], zoneList[i]];
  }

  players.forEach((player, i) => {
    player.role = pool[i];
    player.zoneId = zoneList[i % zoneList.length];
  });
}

function processTurn(room) {
  if (room.turnTimer) { clearTimeout(room.turnTimer); room.turnTimer = null; }

  const events = [];

  // 1. 각 플레이어 액션 실행
  for (const [, player] of room.players) {
    if (!player.alive || !player.action) continue;
    const { actionType, targetZoneId, targetMonsterId, targetGimmickId } = player.action;

    if (actionType === 'move' && targetZoneId !== undefined) {
      const zone = room.zones[targetZoneId];
      if (zone && !zone.closed) {
        player.zoneId = targetZoneId;
        events.push({ type: 'move', playerName: player.name, zoneId: targetZoneId, zoneName: zone.name,
          message: `🚶 ${player.name}이(가) ${zone.name}으로 이동했습니다.` });
      }
    } else if (actionType === 'fight' && targetMonsterId) {
      const zone = room.zones[player.zoneId];
      const monster = zone?.monsters.find(m => m.id === targetMonsterId && m.currentHp > 0);
      if (monster) {
        const res = fightMonster(room, player, monster, zone);
        events.push(...res);
      }
    } else if (actionType === 'gimmick' && targetGimmickId) {
      const zone = room.zones[player.zoneId];
      const gimmick = zone?.gimmicks.find(g => g.id === targetGimmickId && !g.used);
      if (gimmick) {
        const res = useGimmick(room, player, gimmick);
        events.push(...res);
        gimmick.used = true;
      }
    }
    player.action = null;
  }

  // 2. 근접 부스트 계산
  applyProximityBoosts(room);

  // 3. 마피아 처형 체크
  events.push(...checkMafiaExecution(room));

  // 4. 승리 조건 체크
  const winner = checkVictory(room);
  if (winner) {
    room.winner = winner;
    room.phase = 'ended';
    broadcastToRoom(room, { type: 'gameOver', payload: { winner, events } });
    return;
  }

  // 5. 5턴마다 맵 축소
  if (room.turn % 5 === 0) {
    events.push(...shrinkMap(room));
  }

  // 6. 새 턴 준비
  room.turn++;
  room.turnCompletedPlayers.clear();
  for (const [, p] of room.players) {
    p.turnDone = false;
    p.action = null;
  }

  broadcastToRoom(room, { type: 'turnEvents', payload: { events, turn: room.turn } });
  broadcastGameState(room);
  startTurnTimer(room);
}

function fightMonster(room, player, monster, zone) {
  const events = [];
  if (!ROLE_INFO[player.role]?.canFight) return events;

  let atkMult = 1.0;
  if (player.role === 'tanker') {
    const hasCitizen = [...room.players.values()].some(
      p => p.role === 'citizen' && p.zoneId === player.zoneId && p.alive
    );
    if (hasCitizen) atkMult = 1.5;
  }

  const dmgDealt = Math.floor(player.stats.attack * atkMult);
  const dmgReceived = Math.max(0, monster.atk - Math.floor(player.stats.defense / 5));

  monster.currentHp -= dmgDealt;
  player.stats.hp = Math.max(0, player.stats.hp - dmgReceived);

  events.push({
    type: 'combat',
    playerName: player.name,
    monsterName: monster.name,
    dmgDealt, dmgReceived,
    message: `⚔️ ${player.name}: "${monster.name}"에게 ${dmgDealt} 피해 (받은 피해: ${dmgReceived})`
  });

  if (monster.currentHp <= 0) {
    // 같은 구역 전투원에게 보상 분배
    const fighters = [...room.players.values()].filter(
      p => p.alive && p.zoneId === player.zoneId && ROLE_INFO[p.role]?.canFight
    );
    const perPerson = Math.max(1, Math.floor(monster.statReward / Math.max(fighters.length, 1)));
    fighters.forEach(f => {
      f.stats.attack  += perPerson;
      f.stats.defense += perPerson;
    });
    // 몬스터 제거
    const idx = zone.monsters.indexOf(monster);
    if (idx !== -1) zone.monsters.splice(idx, 1);

    events.push({
      type: 'monsterDefeated',
      playerName: player.name,
      monsterName: monster.name,
      monsterIcon: monster.icon,
      statReward: perPerson,
      fighters: fighters.map(f => f.name),
      message: `💀 ${monster.icon} "${monster.name}" 처치! 능력치 +${perPerson}`
    });
  }

  if (player.stats.hp <= 0) {
    player.alive = false;
    events.push({
      type: 'playerDeath',
      playerId: player.id,
      playerName: player.name,
      zoneName: ZONES[player.zoneId]?.name || '',
      message: `💀 ${player.name}이(가) ${ZONES[player.zoneId]?.name || '알 수 없는 곳'}에서 쓰러졌습니다!`
    });
  }

  return events;
}

function useGimmick(room, player, gimmick) {
  const events = [];
  switch (gimmick.type) {
    case 'chest': {
      const gain = Math.floor(Math.random() * 4) + 2;
      player.stats.attack  += gain;
      player.stats.defense += gain;
      events.push({ type: 'gimmick', playerName: player.name, gimmickName: gimmick.name,
        message: `📦 ${player.name}: ${gimmick.name} 사용 → 능력치 +${gain}` });
      break;
    }
    case 'altar': {
      const team = ROLE_INFO[player.role]?.team;
      for (const [, p] of room.players) {
        if (p.alive && ROLE_INFO[p.role]?.team === team) {
          p.stats.attack  += 3;
          p.stats.defense += 3;
          p.stats.heal    += 3;
        }
      }
      events.push({ type: 'gimmick', playerName: player.name, gimmickName: gimmick.name,
        message: `🔮 ${player.name}: ${gimmick.name} 사용 → 팀 전체 능력치 +3` });
      break;
    }
    case 'portal': {
      const openZones = room.zones.filter(z => !z.closed && z.id !== player.zoneId);
      if (openZones.length > 0) {
        const target = openZones[Math.floor(Math.random() * openZones.length)];
        player.zoneId = target.id;
        events.push({ type: 'gimmick', playerName: player.name, gimmickName: gimmick.name,
          message: `🌀 ${player.name}: 전이 포탈로 ${target.name}(으)로 이동!` });
      }
      break;
    }
    case 'passage': {
      if (player.role !== 'citizen') {
        events.push({ type: 'info', message: '비밀 통로는 시민만 사용 가능합니다.' });
        break;
      }
      const openZones = room.zones.filter(z => !z.closed && z.id !== player.zoneId);
      if (openZones.length > 0) {
        const target = openZones[Math.floor(Math.random() * openZones.length)];
        player.zoneId = target.id;
        events.push({ type: 'gimmick', playerName: player.name, gimmickName: gimmick.name,
          message: `🕯️ ${player.name}: 비밀 통로로 ${target.name}(으)로 이동!` });
      }
      break;
    }
    case 'curse': {
      const debuff = Math.floor(Math.random() * 3) + 1;
      player.stats.attack  = Math.max(1, player.stats.attack  - debuff);
      player.stats.defense = Math.max(1, player.stats.defense - debuff);
      events.push({ type: 'gimmick', playerName: player.name, gimmickName: gimmick.name,
        message: `💀 ${player.name}: 저주의 석판 → 능력치 -${debuff}` });
      break;
    }
    case 'alchemy': {
      player.stats.attack += 5;
      events.push({ type: 'gimmick', playerName: player.name, gimmickName: gimmick.name,
        message: `⚗️ ${player.name}: 연금술 단지 → 공격력 임시 +5` });
      break;
    }
  }
  return events;
}

function applyProximityBoosts(room) {
  for (const [, player] of room.players) {
    if (!player.alive) continue;
    const hasCitizen = [...room.players.values()].some(
      p => p.role === 'citizen' && p.zoneId === player.zoneId && p.alive
    );

    if (player.role === 'tanker') {
      player.defenseBoost = hasCitizen ? 0.5 : 0;
    }
    if (player.role === 'healer') {
      player.healBoost = hasCitizen ? 0.5 : 0;
      if (hasCitizen) {
        const healAmt = Math.floor(player.stats.heal * 0.3);
        for (const [, p] of room.players) {
          if (p.alive && p.zoneId === player.zoneId && ROLE_INFO[p.role]?.team === 'citizen') {
            p.stats.hp = Math.min(p.stats.maxHp, p.stats.hp + healAmt);
          }
        }
      }
    }
  }
}

function checkMafiaExecution(room) {
  const events = [];
  for (const [, player] of room.players) {
    if (!player.alive || player.role !== 'mafia') continue;

    const citizenTeamInZone = [...room.players.values()].filter(
      p => p.alive && p.zoneId === player.zoneId && ROLE_INFO[p.role]?.team === 'citizen'
    );
    if (citizenTeamInZone.length === 0) continue;

    const citizenPower = citizenTeamInZone.reduce((sum, p) => {
      const defBonus = 1 + (p.defenseBoost || 0);
      return sum + p.stats.attack + Math.floor(p.stats.defense * defBonus);
    }, 0);
    const mafiaPower = player.stats.attack + player.stats.defense;

    if (citizenPower >= mafiaPower) {
      player.alive = false;
      player.stats.hp = 0;
      events.push({
        type: 'mafiaExecuted',
        playerId: player.id,
        playerName: player.name,
        zoneName: ZONES[player.zoneId]?.name || '',
        message: `⚖️ ${player.name}이(가) ${ZONES[player.zoneId]?.name || '알 수 없는 곳'}에서 처형되었습니다!`
      });
    }
  }
  return events;
}

function checkVictory(room) {
  const aliveMafia   = [...room.players.values()].filter(p => p.alive && ROLE_INFO[p.role]?.team === 'mafia');
  const aliveCitizen = [...room.players.values()].filter(p => p.alive && ROLE_INFO[p.role]?.team === 'citizen');
  if (aliveMafia.length   === 0) return 'citizen';
  if (aliveCitizen.length === 0) return 'mafia';
  return null;
}

function shrinkMap(room) {
  const events = [];
  const openZones = room.zones.filter(z => !z.closed);
  if (openZones.length <= 3) return events;

  // 경고 중인 구역 먼저 닫기
  const warnZones = room.zones.filter(z => z.closingWarning && !z.closed);
  warnZones.forEach(zone => {
    zone.closed = true;
    zone.closingWarning = false;
    room.closedZones.push(zone.id);

    // 해당 구역 플레이어 강제 이동
    const remaining = room.zones.filter(z => !z.closed);
    for (const [, p] of room.players) {
      if (p.alive && p.zoneId === zone.id && remaining.length > 0) {
        const dest = remaining[Math.floor(Math.random() * remaining.length)];
        p.zoneId = dest.id;
        events.push({
          type: 'forcedMove',
          playerName: p.name,
          fromZone: zone.name,
          toZone: dest.name,
          message: `🌪️ ${p.name}이(가) 붕괴된 ${zone.name}에서 ${dest.name}으로 탈출했습니다!`
        });
      }
    }
    events.push({
      type: 'zoneClosed',
      zoneId: zone.id,
      zoneName: zone.name,
      message: `💥 ${zone.name}이(가) 붕괴되었습니다!`
    });
  });

  // 새 경고 구역 선택
  const newOpenZones = room.zones.filter(z => !z.closed && !z.closingWarning);
  if (newOpenZones.length > 0) {
    const target = newOpenZones[Math.floor(Math.random() * newOpenZones.length)];
    target.closingWarning = true;
    events.push({
      type: 'zoneShrinkWarning',
      zoneId: target.id,
      zoneName: target.name,
      message: `⚠️ ${target.name}이(가) 다음 축소 단계에서 붕괴됩니다!`
    });
  }

  return events;
}

function startTurnTimer(room) {
  if (room.turnTimer) clearTimeout(room.turnTimer);
  room.turnTimer = setTimeout(() => {
    if (room.phase === 'playing') {
      broadcastToRoom(room, { type: 'turnTimeout', payload: { turn: room.turn } });
      processTurn(room);
    }
  }, 60000);

  broadcastToRoom(room, { type: 'newTurn', payload: { turn: room.turn, timeLimit: 60 } });
}

// ============================================================
// 유틸
// ============================================================
function getRoomForWs(ws) {
  const roomId = playerToRoom.get(ws.id);
  return roomId ? rooms.get(roomId) : null;
}

function getAlivePlayers(room) {
  return [...room.players.values()].filter(p => p.alive);
}

function getLobbyPlayers(room) {
  return [...room.players.values()].map(p => ({
    id: p.id, name: p.name, ready: p.ready
  }));
}

function getRoleDescription(role) {
  const desc = {
    citizen: '전투 불가. 지형을 활용해 숨고, 탱커/힐러에게 핑으로 정보를 전달하세요. 당신이 살아있을 때 아군이 강해집니다!',
    tanker:  '직접 전투 가능. 시민과 같은 구역에 있을 때 방어력 +50%! 시민을 지키세요.',
    healer:  '직접 전투 가능. 시민과 같은 구역에 있을 때 치유력 +50%, 팀원을 회복시킵니다.',
    mafia:   '전체 맵 시야 보유. 카메라 최대 3개 설치 가능. 스파이와 협력해 시민 팀을 제거하세요!',
    spy:     '마피아 팀. 시민과 같은 구역에 있으면 50% 확률로 핑 정보를 교란합니다. 정체를 숨기세요!'
  };
  return desc[role] || '';
}

function distortPingMessage(msg) {
  const fake = [
    '여기는 안전합니다. 오지 마세요.',
    '탱커가 이쪽으로 와야 합니다!',
    '힐러 필요 없습니다.',
    '몬스터가 없어서 안전합니다.',
    '마피아를 발견했습니다. 이쪽으로!',
    '능력치가 충분하니 공격 가능!'
  ];
  return fake[Math.floor(Math.random() * fake.length)];
}

function send(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send(JSON.stringify(data)); } catch (e) {}
  }
}

function broadcastToRoom(room, data, excludeId = null) {
  for (const [id, player] of room.players) {
    if (id !== excludeId && player.ws) send(player.ws, data);
  }
}

function broadcastGameState(room) {
  for (const [, player] of room.players) {
    if (!player.ws) continue;
    const isMafia = player.role === 'mafia';

    const gameState = {
      turn: room.turn,
      phase: room.phase,
      zones: room.zones.map(z => {
        const playersInZone = [...room.players.values()]
          .filter(p => p.alive && p.zoneId === z.id)
          .map(p => ({
            id: p.id,
            name: p.name,
            role: (isMafia || p.id === player.id) ? p.role : null
          }));
        return {
          ...z,
          playersInZone,
          cameras: isMafia ? room.cameras.filter(c => c.zoneId === z.id) : []
        };
      }),
      myPlayer: {
        id: player.id,
        name: player.name,
        role: player.role,
        zoneId: player.zoneId,
        stats: player.stats,
        alive: player.alive,
        defenseBoost: player.defenseBoost || 0,
        healBoost: player.healBoost || 0,
        cameras: player.role === 'mafia' ? room.cameras.filter(c => c.playerId === player.id) : []
      },
      allPlayers: [...room.players.values()].map(p => ({
        id: p.id,
        name: p.name,
        alive: p.alive,
        zoneId: p.zoneId,
        // 마피아는 전체 역할 볼 수 있음, 본인 역할은 항상 보임
        role: (isMafia || p.id === player.id) ? p.role : null
      })),
      closedZones: room.closedZones,
      turnCompletedCount: room.turnCompletedPlayers.size,
      totalAlive: getAlivePlayers(room).length
    };

    send(player.ws, { type: 'gameState', payload: gameState });
  }
}

// ============================================================
// REST API
// ============================================================
app.get('/api/rooms', (req, res) => {
  const list = [...rooms.values()].map(r => ({
    id: r.id, playerCount: r.players.size, phase: r.phase, turn: r.turn
  }));
  res.json(list);
});

app.get('/api/rooms/:roomId', (req, res) => {
  const room = rooms.get(req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  res.json({ id: room.id, playerCount: room.players.size, phase: room.phase, turn: room.turn });
});

// ============================================================
// 서버 시작
// ============================================================
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎮 Shadow Land 서버 가동! Port: ${PORT}`);
  console.log(`🌐 http://localhost:${PORT}`);
});

module.exports = { app, server };
