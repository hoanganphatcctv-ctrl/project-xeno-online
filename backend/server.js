import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: "64kb" }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  maxHttpBufferSize: 64 * 1024, // Chống payload bomb > 64KB
  pingInterval: 8000,
  pingTimeout: 5000,
  perMessageDeflate: false,
  httpCompression: false
});

// ============================================================================
// QUẢN LÝ PHÒNG ĐA NGƯỜI CHƠI (2P / 4P CO-OP, SOLO 1V1 PVP, BOMB DEFUSAL 1V1/2V2)
// + CỬA SỔ KẾT NỐI LẠI 25 GIÂY (RECONNECT GRACE WINDOW)
// + RATE LIMITING & DỌN PHÒNG MA ĐỊNH KỲ (STALE ROOM GC)
// ============================================================================
const rooms = new Map();
const MAX_ROOMS = 250;
const STALE_ROOM_MS = 20 * 60 * 1000; // 20 phút không hoạt động -> tự dọn
const RECONNECT_GRACE_MS = 25000; // 25 giây giữ slot khi rớt mạng 4G/Wi-Fi

function generateRoomCode() {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "XN";
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function generateReconnectToken() {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let out = "rc_";
  for (let i = 0; i < 18; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

function sanitizeRoomMode(rawMode) {
  const m = String(rawMode || "campaign").toLowerCase().trim();
  if (m === "pvp_gungame" || m === "bomb_defusal" || m === "endless" || m === "boss_rush") {
    return m;
  }
  return "campaign";
}

function getRoomPlayerList(room) {
  const arr = [];
  for (const [sid, p] of room.players.entries()) {
    arr.push({
      id: sid,
      name: p.name,
      isHost: sid === room.hostId,
      ready: !!p.ready,
      role: p.role || "attacker",
      disconnected: !!p.disconnected
    });
  }
  return arr;
}

// Dọn phòng ma định kỳ mỗi 60 giây
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms.entries()) {
    const activePlayers = Array.from(r.players.values()).filter(p => !p.disconnected).length;
    if (activePlayers === 0 || (r.state === "waiting" && now - (r.lastActivityAt || r.createdAt) > STALE_ROOM_MS)) {
      for (const p of r.players.values()) {
        if (p.reconnectTimer) clearTimeout(p.reconnectTimer);
      }
      rooms.delete(code);
      console.log(`[ROOM GC] Cleaned stale room ${code}`);
    }
  }
}, 60000);

// Endpoint kiểm tra sức khỏe server
app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "Project Xeno Co-Op & Tactical PvP Server v3.0",
    activeRooms: rooms.size,
    features: ["dual-channel-volatile", "reconnect-25s", "4p-coop", "bomb-defusal-online", "tactical-ping"],
    uptime: Math.floor(process.uptime()) + "s"
  });
});

app.get("/health", (req, res) => {
  res.status(200).send("OK");
});

io.on("connection", (socket) => {
  console.log(`[SOCKET CONNECT] User connected: ${socket.id}`);
  let currentRoomId = null;

  // Per-socket sliding-window rate limiter
  const rateState = {
    tickWindowStart: Date.now(),
    tickCount: 0,
    opWindowStart: Date.now(),
    opCount: 0
  };

  function allowTickPacket() {
    const now = Date.now();
    if (now - rateState.tickWindowStart >= 1000) {
      rateState.tickWindowStart = now;
      rateState.tickCount = 0;
    }
    rateState.tickCount++;
    return rateState.tickCount <= 180; // Hỗ trợ 90Hz + sự kiện combat burst
  }

  function allowRoomOp() {
    const now = Date.now();
    if (now - rateState.opWindowStart >= 60000) {
      rateState.opWindowStart = now;
      rateState.opCount = 0;
    }
    rateState.opCount++;
    return rateState.opCount <= 30;
  }

  // 1. TẠO PHÒNG MỚI (HOST)
  socket.on("create_room", (data, callback) => {
    if (!allowRoomOp()) {
      if (typeof callback === "function") callback({ success: false, message: "Thao tác quá nhanh, vui lòng thử lại sau." });
      return;
    }
    if (rooms.size >= MAX_ROOMS) {
      if (typeof callback === "function") callback({ success: false, message: "Máy chủ tạm đầy phòng, vui lòng thử lại!" });
      return;
    }

    let requestedCode = (data?.roomCode || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 12);
    let roomCode = requestedCode && !rooms.has(requestedCode) ? requestedCode : generateRoomCode();
    while (rooms.has(roomCode)) {
      roomCode = generateRoomCode();
    }

    const gameMode = sanitizeRoomMode(data?.gameMode);
    const reqMax = Number(data?.maxPlayers);
    const maxPlayers = (gameMode === "pvp_gungame") ? 2 : (reqMax === 4 ? 4 : 2);
    const reconnectToken = generateReconnectToken();

    const playersMap = new Map();
    playersMap.set(socket.id, {
      name: String(data?.hostName || "CHỈ HUY P1").slice(0, 28),
      ready: true,
      role: "attacker",
      reconnectToken,
      disconnected: false,
      reconnectTimer: null
    });

    const roomData = {
      code: roomCode,
      slot: Number(data?.slot) || 0,
      hostId: socket.id,
      hostName: String(data?.hostName || "CHỈ HUY P1").slice(0, 28),
      clientId: null, // Tương thích ngược 2P
      players: playersMap,
      maxPlayers,
      peerReady: false,
      state: "waiting",
      mapId: Math.max(1, Math.min(10, Number(data?.mapId) || 1)),
      difficulty: String(data?.difficulty || "normal").slice(0, 16),
      gameMode,
      hz: 60,
      createdAt: Date.now(),
      lastActivityAt: Date.now()
    };

    rooms.set(roomCode, roomData);
    currentRoomId = roomCode;
    socket.join(roomCode);

    console.log(`[ROOM CREATED] Room ${roomCode} by Host ${socket.id} (mode: ${roomData.gameMode}, max: ${maxPlayers})`);

    if (typeof callback === "function") {
      callback({
        success: true,
        roomCode,
        gameMode: roomData.gameMode,
        maxPlayers,
        reconnectToken
      });
    }
  });

  // 1B. LẤY DANH SÁCH PHÒNG ĐANG HOẠT ĐỘNG
  socket.on("list_rooms", (callback) => {
    const list = [];
    for (const [code, r] of rooms.entries()) {
      list.push({
        roomCode: code,
        slot: r.slot || 0,
        hostName: r.hostName || "CHỈ HUY P1",
        mapId: r.mapId || 1,
        difficulty: r.difficulty || "normal",
        gameMode: r.gameMode || "campaign",
        players: r.players.size,
        maxPlayers: r.maxPlayers || 2,
        state: r.state === "in_game" ? "playing" : "waiting",
        peerReady: !!r.peerReady
      });
    }
    if (typeof callback === "function") {
      callback({ success: true, rooms: list });
    }
  });

  // 2. THAM GIA PHÒNG (CLIENT)
  socket.on("join_room", (data, callback) => {
    if (!allowRoomOp()) {
      if (typeof callback === "function") callback({ success: false, message: "Thao tác quá nhanh!" });
      return;
    }
    const targetCode = (data?.roomCode || "").trim().toUpperCase();
    const room = rooms.get(targetCode);

    if (!room) {
      if (typeof callback === "function") {
        callback({ success: false, message: "Phòng không tồn tại hoặc đã đóng." });
      }
      return;
    }

    if ((room.players.size >= (room.maxPlayers || 2) && !room.players.has(socket.id)) || room.state === "in_game") {
      if (typeof callback === "function") {
        callback({ success: false, message: `Phòng đã đủ ${room.players.size}/${room.maxPlayers || 2} người hoặc đang trong trận đấu.` });
      }
      return;
    }

    const reconnectToken = generateReconnectToken();
    const playerIdx = room.players.size;
    const assignedRole = (playerIdx % 2 === 0) ? "attacker" : "defender";
    room.players.set(socket.id, {
      name: String(data?.playerName || `CHIẾN BINH P${playerIdx + 1}`).slice(0, 28),
      ready: false,
      role: assignedRole,
      reconnectToken,
      disconnected: false,
      reconnectTimer: null
    });

    if (!room.clientId) room.clientId = socket.id;
    room.peerReady = false;
    room.lastActivityAt = Date.now();
    currentRoomId = targetCode;
    socket.join(targetCode);

    console.log(`[ROOM JOINED] Player ${socket.id} joined Room ${targetCode} (${room.players.size}/${room.maxPlayers}, mode: ${room.gameMode})`);

    // Báo cho Host & toàn phòng biết có đồng đội mới vào
    io.to(room.hostId).emit("peer_connected", {
      peerId: socket.id,
      roomCode: targetCode,
      gameMode: room.gameMode || "campaign",
      players: getRoomPlayerList(room)
    });
    socket.to(targetCode).emit("room_players_updated", {
      players: getRoomPlayerList(room),
      maxPlayers: room.maxPlayers
    });

    if (typeof callback === "function") {
      callback({
        success: true,
        roomCode: targetCode,
        isHost: false,
        mapId: room.mapId || 1,
        difficulty: room.difficulty || "normal",
        gameMode: room.gameMode || "campaign",
        maxPlayers: room.maxPlayers || 2,
        role: assignedRole,
        reconnectToken,
        players: getRoomPlayerList(room)
      });
    }
  });

  // 2A. KẾT NỐI LẠI VÀO PHÒNG TRONG CỬA SỔ 25 GIÂY (RECONNECT RECOVERY)
  socket.on("reconnect_room", (data, callback) => {
    const targetCode = (data?.roomCode || "").trim().toUpperCase();
    const token = String(data?.reconnectToken || "");
    const room = rooms.get(targetCode);
    if (!room || !token) {
      if (typeof callback === "function") callback({ success: false, message: "Phiên phòng không còn tồn tại." });
      return;
    }

    let matchedOldId = null;
    let matchedPlayer = null;
    for (const [sid, p] of room.players.entries()) {
      if (p.reconnectToken === token) {
        matchedOldId = sid;
        matchedPlayer = p;
        break;
      }
    }

    if (!matchedPlayer) {
      if (typeof callback === "function") callback({ success: false, message: "Mã khôi phục kết nối không hợp lệ." });
      return;
    }

    if (matchedPlayer.reconnectTimer) {
      clearTimeout(matchedPlayer.reconnectTimer);
      matchedPlayer.reconnectTimer = null;
    }

    room.players.delete(matchedOldId);
    matchedPlayer.disconnected = false;
    room.players.set(socket.id, matchedPlayer);
    if (room.hostId === matchedOldId) room.hostId = socket.id;
    if (room.clientId === matchedOldId) room.clientId = socket.id;

    currentRoomId = targetCode;
    room.lastActivityAt = Date.now();
    socket.join(targetCode);

    socket.to(targetCode).emit("peer_reconnected", {
      peerId: socket.id,
      oldPeerId: matchedOldId,
      name: matchedPlayer.name,
      players: getRoomPlayerList(room)
    });

    console.log(`[RECONNECT OK] Player ${matchedPlayer.name} reconnected to Room ${targetCode}`);
    if (typeof callback === "function") {
      callback({
        success: true,
        roomCode: targetCode,
        isHost: room.hostId === socket.id,
        mapId: room.mapId,
        difficulty: room.difficulty,
        gameMode: room.gameMode,
        state: room.state,
        players: getRoomPlayerList(room)
      });
    }
  });

  // 2B. ĐỒNG ĐỘI XÁC NHẬN SẴN SÀNG
  socket.on("peer_ready", (data) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;
    const p = room.players.get(socket.id);
    if (p) p.ready = !!(data && data.ready);
    const nonHostPlayers = Array.from(room.players.entries()).filter(([sid]) => sid !== room.hostId);
    room.peerReady = nonHostPlayers.length > 0 && nonHostPlayers.every(([, pl]) => pl.ready);
    room.lastActivityAt = Date.now();
    socket.to(currentRoomId).emit("peer_ready", {
      ready: room.peerReady,
      peerId: socket.id,
      players: getRoomPlayerList(room)
    });
  });

  // 2C. HOST CẬP NHẬT BẢN ĐỒ / ĐỘ KHÓ / TẦN SỐ / CHẾ ĐỘ / SỐ NGƯỜI TỐI ĐA
  socket.on("update_room_meta", (data) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostId !== socket.id) return;
    if (data?.mapId) room.mapId = Math.max(1, Math.min(10, Number(data.mapId) || 1));
    if (data?.difficulty) room.difficulty = String(data.difficulty).slice(0, 16);
    if (data?.hz) {
      const h = Number(data.hz);
      room.hz = (h === 90 || h === 30) ? h : 60;
    }
    if (data?.gameMode) room.gameMode = sanitizeRoomMode(data.gameMode);
    if (data?.maxPlayers) {
      const mp = Number(data.maxPlayers);
      room.maxPlayers = (room.gameMode === "pvp_gungame") ? 2 : (mp === 4 ? 4 : 2);
    }
    room.lastActivityAt = Date.now();
    socket.to(currentRoomId).emit("room_meta_updated", {
      mapId: room.mapId,
      difficulty: room.difficulty,
      hz: room.hz,
      gameMode: room.gameMode,
      maxPlayers: room.maxPlayers
    });
  });

  // 3. HOST BẮT ĐẦU XUẤT TRẬN
  socket.on("start_mission", (data) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostId !== socket.id) return;

    room.state = "in_game";
    room.mapId = Math.max(1, Math.min(10, Number(data?.mapId) || room.mapId || 1));
    room.difficulty = String(data?.difficulty || room.difficulty || "normal").slice(0, 16);
    const reqHz = Number(data?.hz);
    room.hz = (reqHz === 90 || reqHz === 30) ? reqHz : (room.hz || 60);
    room.gameMode = sanitizeRoomMode(data?.gameMode || room.gameMode);
    room.lastActivityAt = Date.now();

    console.log(`[MISSION START] Room ${currentRoomId} starting Map ${room.mapId} (${room.difficulty}, ${room.hz}Hz, ${room.gameMode}, ${room.players.size}P)`);

    io.to(currentRoomId).emit("mission_started", {
      mapId: room.mapId,
      difficulty: room.difficulty,
      hz: room.hz,
      gameMode: room.gameMode,
      playerCount: room.players.size,
      players: getRoomPlayerList(room),
      startTime: Date.now()
    });
  });

  // 3B. HOST CHUYỂN MAP TIẾP THEO
  socket.on("switch_map", (data) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostId !== socket.id) return;

    const nextMap = Math.max(1, Math.min(10, Number(data?.mapId) || (room.mapId < 10 ? room.mapId + 1 : 1)));
    room.mapId = nextMap;
    room.state = "in_game";
    room.lastActivityAt = Date.now();

    io.to(currentRoomId).emit("map_switched", {
      mapId: nextMap,
      timestamp: Date.now()
    });
  });

  // 4A. KÊNH UNRELIABLE VOLATILE (60Hz/90Hz POSITION TICKS - CHỐNG HEAD-OF-LINE BLOCKING)
  socket.on("sync_pos", (packet) => {
    if (!currentRoomId || !allowTickPacket()) return;
    if (packet && typeof packet === "object") packet._from = socket.id;
    socket.volatile.to(currentRoomId).emit("remote_pos", packet);
  });

  // 4B. KÊNH RELIABLE (SỰ KIỆN TRẠNG THÁI & TƯƠNG THÍCH NGƯỢC)
  socket.on("sync_tick", (packet) => {
    if (!currentRoomId || !allowTickPacket()) return;
    if (packet && typeof packet === "object") {
      packet._from = socket.id;
      // Nếu là gói thuần tọa độ (không có cờ sinh tử / sự kiện quan trọng), dùng volatile để giảm lag spike
      const isPurePos = (packet.t === "pos_only");
      if (isPurePos) {
        socket.volatile.to(currentRoomId).emit("remote_tick", packet);
        return;
      }
    }
    socket.to(currentRoomId).emit("remote_tick", packet);
  });

  socket.on("SPAWN_ENEMY", (payload) => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit("SPAWN_ENEMY", payload);
  });

  socket.on("SYNC_ENEMIES", (payload) => {
    if (!currentRoomId || !allowTickPacket()) return;
    socket.volatile.to(currentRoomId).emit("SYNC_ENEMIES", payload);
  });

  socket.on("ENEMY_HIT", (payload) => {
    if (!currentRoomId || !allowTickPacket()) return;
    if (payload && typeof payload === "object") payload._from = socket.id;
    socket.to(currentRoomId).emit("ENEMY_HIT", payload);
  });

  socket.on("ENEMY_DIE", (payload) => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit("ENEMY_DIE", payload);
  });

  // 4C. TACTICAL PING & BOMB DEFUSAL ONLINE RELAY
  socket.on("tactical_ping", (payload) => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit("tactical_ping", {
      ...payload,
      senderId: socket.id,
      ts: Date.now()
    });
  });

  socket.on("bomb_event", (payload) => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit("bomb_event", {
      ...payload,
      senderId: socket.id,
      ts: Date.now()
    });
  });

  // 5. TRẠNG THÁI GỤC NGÃ (CHỈ DÙNG CHO CO-OP / ENDLESS)
  socket.on("player_down", () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (room && (room.gameMode === "pvp_gungame" || room.gameMode === "bomb_defusal")) return;
    socket.to(currentRoomId).emit("teammate_down", { peerId: socket.id });
  });

  // 6. CỨU HỒI SINH ĐỒNG ĐỘI
  socket.on("revive_success", (data) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (room && (room.gameMode === "pvp_gungame" || room.gameMode === "bomb_defusal")) return;
    socket.to(currentRoomId).emit("teammate_revived", { ...(data || {}), reviverId: socket.id });
  });

  // 7. THẤT BẠI NHIỆM VỤ
  socket.on("game_over", () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (room && (room.gameMode === "pvp_gungame" || room.gameMode === "bomb_defusal")) return;
    io.to(currentRoomId).emit("mission_failed");
  });

  // 7B. KIỂM TRA ĐỘ TRỄ PING
  socket.on("ping_check", (callback) => {
    if (typeof callback === "function") callback();
  });

  // 8. NGẮT KẾT NỐI VỚI CỬA SỔ CHỜ KẾT NỐI LẠI 25 GIÂY (GRACEFUL RECONNECT)
  socket.on("disconnect", () => {
    console.log(`[SOCKET DISCONNECT] User disconnected: ${socket.id}`);
    if (!currentRoomId || !rooms.has(currentRoomId)) return;

    const room = rooms.get(currentRoomId);
    const p = room.players.get(socket.id);
    if (!p) return;

    const roomCodeSnap = currentRoomId;
    const isHostLeaving = (room.hostId === socket.id);

    // Nếu đang trong trận đấu: mở cửa sổ 25s chờ người chơi kết nối lại (chống đứt mạng 4G thoáng qua)
    if (room.state === "in_game") {
      p.disconnected = true;
      socket.to(roomCodeSnap).emit("peer_connection_unstable", {
        peerId: socket.id,
        name: p.name,
        graceSec: Math.round(RECONNECT_GRACE_MS / 1000)
      });

      p.reconnectTimer = setTimeout(() => {
        const liveRoom = rooms.get(roomCodeSnap);
        if (!liveRoom) return;
        const stillMissing = liveRoom.players.get(socket.id);
        if (!stillMissing || !stillMissing.disconnected) return;

        liveRoom.players.delete(socket.id);
        if (isHostLeaving) {
          io.to(roomCodeSnap).emit("peer_disconnected", { reason: "Host đã mất kết nối quá 25 giây!" });
          rooms.delete(roomCodeSnap);
          console.log(`[ROOM CLOSED] Room ${roomCodeSnap} closed after Host reconnect timeout`);
        } else {
          if (liveRoom.clientId === socket.id) {
            const nextClient = Array.from(liveRoom.players.keys()).find(id => id !== liveRoom.hostId) || null;
            liveRoom.clientId = nextClient;
          }
          if (liveRoom.players.size <= 1) liveRoom.state = "waiting";
          io.to(roomCodeSnap).emit("peer_disconnected", {
            peerId: socket.id,
            reason: `${stillMissing.name} đã rời trận đấu!`,
            players: getRoomPlayerList(liveRoom)
          });
          console.log(`[CLIENT TIMEOUT] Player ${socket.id} removed from Room ${roomCodeSnap}`);
        }
      }, RECONNECT_GRACE_MS);
      return;
    }

    // Nếu đang ở sảnh chờ (waiting): xử lý rời phòng ngay
    room.players.delete(socket.id);
    if (isHostLeaving) {
      socket.to(roomCodeSnap).emit("peer_disconnected", { reason: "Host đã rời phòng!" });
      rooms.delete(roomCodeSnap);
      console.log(`[ROOM CLOSED] Room ${roomCodeSnap} closed because Host left lobby`);
    } else {
      if (room.clientId === socket.id) {
        room.clientId = Array.from(room.players.keys()).find(id => id !== room.hostId) || null;
      }
      room.peerReady = false;
      socket.to(roomCodeSnap).emit("peer_disconnected", {
        peerId: socket.id,
        reason: "Đồng đội đã rời phòng!",
        players: getRoomPlayerList(room)
      });
    }
  });
});

server.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`[SERVER] XENO MULTIPLAYER SERVER v3.0 ON PORT ${PORT}`);
  console.log(`[NETWORK] Dual-Channel Volatile/Reliable • Reconnect 25s • 4P Co-Op`);
  console.log(`[SYSTEM] Ready for 30Hz / 60Hz / 90Hz Network Ticks & Matchmaking`);
  console.log(`====================================================`);
});
