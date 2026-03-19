# 🌑 Shadow Land — 어둠의 땅

7인 다크 판타지 실시간 전략 멀티플레이어 게임

---

## 🐛 수정 이력 (최신)

### v1.1 — 버그 수정판
- **[CRITICAL]** `game.js` sessionStorage 키 불일치 수정
  - `shadowland_room/player/name/role` → `sl_room/player/name/role` (lobby.js와 통일)
  - 이로 인해 게임 화면 진입 시 "게임 정보 없음" 오류 + 로비 리다이렉트 발생했던 버그 해결
- **[CRITICAL]** `game.js` 재접속 로직 수정
  - `joinRoom` → `reconnect` 메시지 사용 (게임 중인 방에 joinRoom 불가)
- **[CRITICAL]** `reconnectSuccess` / `reconnectFailed` 핸들러 추가
- **[BUG]** `server.js` allPlayers 역할 공개 버그 수정 (마피아에게 전체 역할 공개)
- **[FEATURE]** 누락 이미지 추가: `terrain_graveyard.png`, `terrain_coast.png`, `terrain_mountain.png`
- **[CSS]** `disabled-action`, `hoverable` 스타일 추가

---

## 📁 프로젝트 구조

```
shadowland/
├─ server.js          # Node.js WebSocket 게임 서버
├─ package.json       # 의존성 설정
├─ .gitignore
├─ README.md
└─ public/
   ├─ index.html      # 로비 화면
   ├─ game.html       # 게임 화면
   ├─ css/
   │   ├─ lobby.css
   │   └─ game.css
   ├─ js/
   │   ├─ lobby.js    # 로비 로직 (WebSocket 연결, 준비, 역할 공개)
   │   ├─ game.js     # 게임 로직 (재접속, 행동, 턴 처리)
   │   ├─ map.js      # 맵 렌더링 시스템
   │   └─ ui.js       # UI 헬퍼 (토스트, 타이머, 패널)
   └─ images/
       ├─ char_citizen.png
       ├─ char_tanker.png
       ├─ char_healer.png
       ├─ char_mafia.png
       ├─ char_spy.png
       ├─ terrain_plains.png
       ├─ terrain_forest.png
       ├─ terrain_hills.png
       ├─ terrain_cave.png
       ├─ terrain_swamp.png
       ├─ terrain_village.png
       ├─ terrain_lava.png
       ├─ terrain_temple.png
       ├─ terrain_mine.png
       ├─ terrain_tundra.png
       ├─ terrain_desert.png
       ├─ terrain_fortress.png
       ├─ terrain_graveyard.png  ← NEW
       ├─ terrain_coast.png      ← NEW
       └─ terrain_mountain.png   ← NEW
```

---

## 🎮 게임 규칙

### 역할 (7명)
| 역할 | 팀 | 능력 |
|------|-----|------|
| 시민 ×3 | 시민 | 전투 불가, 핑 전송, 지형 활용, 탱커/힐러 버프 제공 |
| 탱커 ×1 | 시민 | 전투 가능, 시민 근처 시 방어력 +50% |
| 힐러 ×1 | 시민 | 전투 가능, 시민 근처 시 치유력 +50% |
| 마피아 ×1 | 마피아 | 전체 맵 시야, 카메라 3개 설치 |
| 스파이 ×1 | 마피아 | 시민과 동일 구역 시 핑 정보 50% 교란 |

### 승리 조건
- **시민 팀**: 마피아를 같은 구역에서 포위(시민 팀 총 전투력 ≥ 마피아)하면 처형 → 승리
- **마피아 팀**: 시민 팀 전원 사망 → 승리

### 턴 시스템
- 동시 진행, 60초 제한
- 모든 생존자가 "턴 완료" 클릭 시 즉시 결산
- 5턴마다 맵 구역 1개 붕괴 (3개 이상 남을 때)

---

## 🚀 실행 방법

### 로컬 개발

```bash
# shadowland/ 폴더 안에서 실행
cd shadowland
npm install
npm start
# 또는 개발 모드 (nodemon 자동 재시작):
npm run dev
```

브라우저에서 `http://localhost:3000` 접속

### 환경 변수
```env
PORT=3000   # 기본값, 선택사항
```

---

## ☁️ 배포 가이드

### ⚠️ GitHub 저장소 구조 주의사항

Railway / Render는 **저장소 루트**에서 `package.json`을 찾습니다.  
반드시 아래 두 가지 방법 중 하나를 선택하세요:

#### 방법 A — `shadowland/` 폴더 내용을 저장소 루트에 올리기 (권장)

```
내 저장소 루트/
├─ package.json      ← shadowland/package.json 내용
├─ server.js
├─ railway.json
├─ nixpacks.toml
├─ Procfile
├─ .gitignore
├─ README.md
└─ public/
    ├─ index.html
    ├─ game.html
    ├─ css/
    ├─ js/
    └─ images/
```

```bash
# 예시: shadowland 폴더를 새 저장소의 루트로 올리는 방법
git init my-shadowland
cp -r shadowland/. my-shadowland/
cd my-shadowland
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/YOUR_USERNAME/shadowland.git
git push -u origin main
```

#### 방법 B — Railway의 Root Directory 설정 사용

1. Railway 프로젝트 → Settings → Source → **Root Directory**
2. `shadowland` 입력 후 저장
3. 재배포

---

### Railway 배포 (권장)

1. GitHub에 저장소 생성 후 방법 A로 파일 올리기
2. [railway.app](https://railway.app) 접속 → **New Project**
3. **"Deploy from GitHub repo"** 선택
4. 저장소 선택 → 자동 빌드 시작
5. 빌드 완료 후 **Settings → Domains → Generate Domain**
6. 생성된 URL로 접속

**빌드 확인 사항**:
- `nixpacks.toml` 파일이 있으면 Node.js 20으로 자동 설치
- `railway.json` 파일로 시작 명령어 자동 설정
- 빌드 로그에 `npm install` → `node server.js` 순서로 진행되면 정상

### Render 배포

1. [render.com](https://render.com) 접속 → **New Web Service**
2. GitHub 저장소 연결
3. 설정 입력:
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
   - **Environment**: Node
4. **Deploy** 클릭

### Fly.io 배포

```bash
# flyctl 설치 후
cd shadowland   # 또는 저장소 루트
fly launch      # 자동 감지
fly deploy
```

---

## 🔧 WebSocket 메시지 프로토콜

### 클라이언트 → 서버
| type | payload | 설명 |
|------|---------|------|
| `joinRoom` | `{name, roomId}` | 로비 입장 (새 방 or 기존 로비) |
| `reconnect` | `{name, roomId}` | 게임 중 재접속 |
| `setReady` | `{ready}` | 준비 상태 토글 |
| `startGame` | `{}` | 게임 시작 (모두 준비 시) |
| `playerAction` | `{actionType, targetZoneId?, targetMonsterId?, targetGimmickId?}` | 행동 선택 |
| `turnComplete` | `{}` | 턴 완료 |
| `placeCamera` | `{zoneId}` | 카메라 설치 (마피아) |
| `sendPing` | `{targetZoneId, message}` | 핑 전송 (시민) |
| `chat` | `{message}` | 전체 채팅 |
| `teamChat` | `{message}` | 팀 채팅 |

### 서버 → 클라이언트
| type | 설명 |
|------|------|
| `connected` | 연결 확인 |
| `joinedRoom` | 방 입장 완료 |
| `lobbyUpdate` | 플레이어 목록 갱신 |
| `roleAssigned` | 역할 배정 |
| `gameStarted` | 게임 시작 |
| `gameState` | 전체 게임 상태 (맵, 플레이어, 몬스터) |
| `newTurn` | 새 턴 시작 |
| `turnStatus` | 턴 완료 현황 |
| `turnTimeout` | 시간 초과 |
| `turnEvents` | 턴 결산 이벤트 |
| `reconnectSuccess` | 재접속 성공 |
| `reconnectFailed` | 재접속 실패 |
| `pingReceived` | 핑 수신 |
| `cameraPlaced` | 카메라 설치 완료 |
| `playerDisconnected` | 플레이어 연결 끊김 |
| `gameOver` | 게임 종료 |
| `error` | 오류 메시지 |

---

## 🗺️ 맵 구역 (15개)

| ID | 이름 | 타입 |
|----|------|------|
| 0 | 황금 평원 | plains |
| 1 | 어둠의 숲 | forest |
| 2 | 바위 언덕 | hills |
| 3 | 수정 동굴 | cave |
| 4 | 독 늪지 | swamp |
| 5 | 폐허 마을 | village |
| 6 | 용암 지대 | lava |
| 7 | 고대 신전 | temple |
| 8 | 광산 갱도 | mine |
| 9 | 얼음 설원 | tundra |
| 10 | 사막 오아시스 | desert |
| 11 | 어둠의 요새 | fortress |
| 12 | 묘지 | graveyard |
| 13 | 절벽 해안 | coast |
| 14 | 산 정상 | mountain |

---

## 🐞 알려진 이슈 / 개선 예정

- [ ] 2명 이하 게임 밸런싱 개선
- [ ] 관전자 모드
- [ ] 게임 기록 저장
- [ ] 모바일 터치 최적화
- [ ] 애니메이션 전투 이펙트
