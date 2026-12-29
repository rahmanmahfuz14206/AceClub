import express from 'express';
import http from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import { Card, PlayedCard, Player, PlayerPosition, RoomState, RoundScore, Trick } from './src/types/game';
import { createDeck, dealHands, sortHand } from './src/engine/deck';
import { evaluateTrickWinner, isMoveValid, getNextAntiClockwisePlayer } from './src/engine/rules';
import { calculateRoundScore } from './src/engine/scoring';
import { chooseAiCard, evaluateAiBid } from './src/engine/ai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(express.json());

// API health endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// ICE / TURN server configuration endpoint for cross-network WebRTC voice chat
const DEFAULT_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

let cachedIceServers: { expiresAt: number; iceServers: any[] } | null = null;

app.get('/api/ice-servers', async (req, res) => {
  try {
    const now = Date.now();
    if (cachedIceServers && cachedIceServers.expiresAt > now) {
      return res.json({
        iceServers: cachedIceServers.iceServers,
        hasTurn: cachedIceServers.iceServers.some((s: any) =>
          String(s?.urls || '').toLowerCase().includes('turn:') ||
          String(s?.urls || '').toLowerCase().includes('turns:')
        ),
      });
    }

    const iceServers: any[] = [...DEFAULT_STUN_SERVERS];

    // Option 1: Direct TURN credentials via environment variables (Twilio, Cloudflare, Xirsys, coturn, etc.)
    const turnUrlsRaw = process.env.TURN_URLS || process.env.TURN_URL || '';
    const turnUsername = process.env.TURN_USERNAME || '';
    const turnCredential = process.env.TURN_CREDENTIAL || '';
    if (turnUrlsRaw && turnUsername && turnCredential) {
      const urls = turnUrlsRaw
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean);
      if (urls.length > 0) {
        iceServers.push({
          urls,
          username: turnUsername,
          credential: turnCredential,
        });
      }
    }

    // Option 2: Metered.ca dynamic TURN API credentials
    const meteredDomain = (process.env.METERED_DOMAIN || '').trim();
    const meteredApiKey = (process.env.METERED_API_KEY || '').trim();
    if (meteredDomain && meteredApiKey) {
      const resp = await fetch(
        `https://${meteredDomain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredApiKey)}`
      );
      if (resp.ok) {
        const dynamicServers = await resp.json();
        if (Array.isArray(dynamicServers)) {
          iceServers.push(...dynamicServers);
        }
      }
    }

    cachedIceServers = {
      expiresAt: now + 5 * 60 * 1000,
      iceServers,
    };

    const hasTurn = iceServers.some((s: any) => {
      const u = Array.isArray(s?.urls) ? s.urls.join(',') : String(s?.urls || '');
      return u.toLowerCase().includes('turn:') || u.toLowerCase().includes('turns:');
    });

    res.json({ iceServers, hasTurn });
  } catch {
    res.json({ iceServers: DEFAULT_STUN_SERVERS, hasTurn: false });
  }
});

// Multiplayer Room State Interface
interface ServerRoom {
  code: string;
  hostSocketId: string;
  roundsCount: number;
  currentRound: number;
  status: 'waiting' | 'bidding' | 'playing' | 'round_end' | 'match_end';
  players: (Player & { socketId: string; hand: Card[] })[];
  bids: Record<string, number>;
  tricksWon: Record<string, number>;
  currentTurn: PlayerPosition;
  currentTrick: Trick;
  completedTricks: Trick[];
  roundScores: RoundScore[];
  cumulativeScores: Record<string, number>;
  distributor: PlayerPosition;
  roundStarter: PlayerPosition;
  voiceParticipants: Record<string, { playerId: string; socketId: string; isMuted: boolean }>;
}

const rooms: Map<string, ServerRoom> = new Map();

const BOT_POOL: { name: string; avatar: string }[] = [
  { name: 'AceKing', avatar: 'avatar:rahat' },
  { name: 'StarQueen', avatar: 'avatar:ayesha' },
  { name: 'WildJack', avatar: 'avatar:tanvir' },
  { name: 'PearlAce', avatar: 'avatar:nusrat' },
  { name: 'IronClub', avatar: 'avatar:rafiq' },
  { name: 'GemSpark', avatar: 'avatar:sadia' },
  { name: 'ShadowAce', avatar: 'avatar:kabir' },
  { name: 'AmberStar', avatar: 'avatar:farhana' },
  { name: 'SpadeFox', avatar: 'avatar:rahat' },
  { name: 'RubyAce', avatar: 'avatar:ayesha' },
  { name: 'NeonDash', avatar: 'avatar:tanvir' },
  { name: 'SkySpark', avatar: 'avatar:nusrat' },
  { name: 'TitanK', avatar: 'avatar:rafiq' },
  { name: 'NovaMist', avatar: 'avatar:sadia' },
  { name: 'BlitzK', avatar: 'avatar:kabir' },
  { name: 'MysticQ', avatar: 'avatar:farhana' },
];

const ALLOWED_REACTIONS = new Set([
  'bomb',
  'shoe',
  'medal',
  'congrats',
  'rose',
  'tea',
  'hammer',
  'slap',
]);

function pickRandomBot(existingPlayers: { name: string; avatar: string }[]) {
  const usedAvatars = new Set(existingPlayers.map((p) => p.avatar));
  const usedNames = new Set(existingPlayers.map((p) => p.name));
  const freshAvatarAndName = BOT_POOL.filter(
    (b) => !usedAvatars.has(b.avatar) && !usedNames.has(b.name)
  );
  const pool =
    freshAvatarAndName.length > 0
      ? freshAvatarAndName
      : BOT_POOL.filter((b) => !usedNames.has(b.name));
  const finalPool = pool.length > 0 ? pool : BOT_POOL;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sanitizeRoomForClient(room: ServerRoom, requestingSocketId?: string) {
  return {
    code: room.code,
    hostId: room.hostSocketId,
    roundsCount: room.roundsCount,
    currentRound: room.currentRound,
    status: room.status,
    distributor: room.distributor,
    currentTurn: room.currentTurn,
    currentTrick: room.currentTrick,
    bids: room.bids,
    tricksWon: room.tricksWon,
    roundScores: room.roundScores,
    cumulativeScores: room.cumulativeScores,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isAi: p.isAi,
      position: p.position,
      isHost: p.socketId === room.hostSocketId,
      isReady: p.isReady,
      cardCount: p.hand.length,
      // Only include actual hand for the requesting player
      hand: requestingSocketId === p.socketId ? p.hand : undefined,
    })),
  };
}

function broadcastRoomState(room: ServerRoom) {
  room.players.forEach((p) => {
    if (!p.isAi && p.socketId) {
      io.to(p.socketId).emit('room_updated', sanitizeRoomForClient(room, p.socketId));
    }
  });
}

function broadcastVoiceState(room: ServerRoom) {
  const participants = Object.values(room.voiceParticipants);
  io.to(room.code).emit('voice:state', { participants });
}

function startRoundInRoom(room: ServerRoom) {
  room.currentRound += 1;
  room.status = 'bidding';
  room.bids = {};
  room.tricksWon = {};
  room.completedTricks = [];
  
  // Dealing hands
  const hands = dealHands();
  room.players.forEach((p, idx) => {
    p.hand = hands[idx];
    room.tricksWon[p.id] = 0;
  });

  // Next player anti-clockwise after distributor bids and leads Trick 1
  room.roundStarter = getNextAntiClockwisePlayer(room.distributor);
  room.currentTurn = room.roundStarter;
  room.currentTrick = {
    trickNumber: 1,
    leadPlayer: room.roundStarter,
    cards: [],
  };

  broadcastRoomState(room);

  // Check if current bidder is AI
  checkAndTriggerAiBid(room);
}

function checkAndTriggerAiBid(room: ServerRoom) {
  if (room.status !== 'bidding') return;
  const currentBiddingPlayer = room.players[room.currentTurn];
  if (!currentBiddingPlayer || !currentBiddingPlayer.isAi) return;

  setTimeout(() => {
    if (room.status !== 'bidding' || room.currentTurn !== currentBiddingPlayer.position) return;
    const aiBid = evaluateAiBid(currentBiddingPlayer.hand, currentBiddingPlayer.aiDifficulty || 'medium');
    handleRoomBid(room, currentBiddingPlayer.id, aiBid);
  }, 1000);
}

function handleRoomBid(room: ServerRoom, playerId: string, bid: number) {
  room.bids[playerId] = bid;
  
  // Advance turn to next player anti-clockwise
  room.currentTurn = getNextAntiClockwisePlayer(room.currentTurn);

  // Check if all 4 players placed bids
  const allBidsPlaced = room.players.every((p) => typeof room.bids[p.id] === 'number');

  if (allBidsPlaced) {
    room.status = 'playing';
    room.currentTurn = room.roundStarter; // First trick led by round starter
    broadcastRoomState(room);
    checkAndTriggerAiPlay(room);
  } else {
    broadcastRoomState(room);
    checkAndTriggerAiBid(room);
  }
}

function checkAndTriggerAiPlay(room: ServerRoom) {
  if (room.status !== 'playing') return;
  const currentPlayer = room.players[room.currentTurn];
  if (!currentPlayer || !currentPlayer.isAi) return;

  setTimeout(() => {
    if (room.status !== 'playing' || room.currentTurn !== currentPlayer.position) return;

    const cardsPlayedSoFar = room.completedTricks.flatMap((t) => t.cards.map((c) => c.card));
    const aiCard = chooseAiCard(
      currentPlayer.hand,
      room.currentTrick.cards,
      currentPlayer,
      room.bids[currentPlayer.id] || 2,
      room.tricksWon[currentPlayer.id] || 0,
      cardsPlayedSoFar
    );

    handleRoomCardPlay(room, currentPlayer.id, aiCard.id);
  }, 800 + Math.floor(Math.random() * 400));
}

function handleRoomCardPlay(room: ServerRoom, playerId: string, cardId: string) {
  const player = room.players.find((p) => p.id === playerId);
  if (!player || player.position !== room.currentTurn) return;

  const cardIndex = player.hand.findIndex((c) => c.id === cardId);
  if (cardIndex === -1) return;

  const card = player.hand[cardIndex];
  const ledSuit = room.currentTrick.cards.length > 0 ? room.currentTrick.cards[0].card.suit : null;

  if (!isMoveValid(card, player.hand, ledSuit)) {
    return;
  }

  // Remove card from player hand
  player.hand.splice(cardIndex, 1);

  // Add to trick
  const playedCard: PlayedCard = {
    playerId: player.id,
    position: player.position,
    card,
  };
  room.currentTrick.cards.push(playedCard);

  // If trick is complete (4 cards)
  if (room.currentTrick.cards.length === 4) {
    const winningPlay = evaluateTrickWinner(room.currentTrick.cards);
    const winningPlayer = room.players.find((p) => p.id === winningPlay.playerId)!;

    room.currentTrick.winnerPlayer = winningPlay.position;
    room.currentTrick.winningCard = winningPlay.card;
    room.tricksWon[winningPlayer.id] = (room.tricksWon[winningPlayer.id] || 0) + 1;

    broadcastRoomState(room);

    // Short pause so all players can see the trick winner
    setTimeout(() => {
      room.completedTricks.push({ ...room.currentTrick });
      const completedCount = room.completedTricks.length;

      if (completedCount === 13) {
        // Round Finished! Calculate round scores
        const roundScores: Record<string, number> = {};
        room.players.forEach((p) => {
          const b = room.bids[p.id] || 1;
          const w = room.tricksWon[p.id] || 0;
          const s = calculateRoundScore(b, w);
          roundScores[p.id] = s;
          room.cumulativeScores[p.id] = (room.cumulativeScores[p.id] || 0) + s;
        });

        const roundScoreRecord: RoundScore = {
          roundNumber: room.currentRound,
          bids: { ...room.bids },
          tricksWon: { ...room.tricksWon },
          scores: { ...roundScores },
          cumulativeScores: { ...room.cumulativeScores },
        };
        room.roundScores.push(roundScoreRecord);

        if (room.currentRound >= room.roundsCount) {
          room.status = 'match_end';
        } else {
          room.status = 'round_end';
          // Distributor rotates anti-clockwise after each round
          room.distributor = getNextAntiClockwisePlayer(room.distributor);
        }

        broadcastRoomState(room);
      } else {
        // Next Trick! Winner leads
        room.currentTurn = winningPlay.position;
        room.currentTrick = {
          trickNumber: completedCount + 1,
          leadPlayer: winningPlay.position,
          cards: [],
        };
        broadcastRoomState(room);
        checkAndTriggerAiPlay(room);
      }
    }, 1200);
  } else {
    // Next player's turn in current trick (anti-clockwise)
    room.currentTurn = getNextAntiClockwisePlayer(room.currentTurn);
    broadcastRoomState(room);
    checkAndTriggerAiPlay(room);
  }
}

// Socket.io Connection Logic
io.on('connection', (socket: Socket) => {
  socket.on('create_room', ({ playerId, playerName, avatar, roundsCount }) => {
    const code = generateRoomCode();
    const uid = playerId || socket.id;
    const player: Player & { socketId: string; hand: Card[] } = {
      id: uid,
      name: playerName || 'Player 1',
      avatar: avatar || 'avatar:rahat',
      isAi: false,
      position: 0,
      isHost: true,
      isReady: true,
      socketId: socket.id,
      hand: [],
    };

    const room: ServerRoom = {
      code,
      hostSocketId: socket.id,
      roundsCount: Math.min(10, Math.max(3, Number(roundsCount) || 5)),
      currentRound: 0,
      status: 'waiting',
      players: [player],
      bids: {},
      tricksWon: {},
      currentTurn: getNextAntiClockwisePlayer(0),
      currentTrick: { trickNumber: 1, leadPlayer: getNextAntiClockwisePlayer(0), cards: [] },
      completedTricks: [],
      roundScores: [],
      cumulativeScores: { [player.id]: 0 },
      distributor: 0,
      roundStarter: getNextAntiClockwisePlayer(0),
      voiceParticipants: {},
    };

    rooms.set(code, room);
    socket.join(code);
    socket.emit('room_created', { roomCode: code });
    broadcastRoomState(room);
  });

  socket.on('join_room', ({ roomCode, playerId, playerName, avatar }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);

    if (!room) {
      socket.emit('error_message', 'Room not found. Check the code and try again.');
      return;
    }

    const uid = playerId || socket.id;

    // Check if this player is already seated in the room (e.g., host or reconnecting player)
    const existingPlayer = room.players.find((p) => p.id === uid || p.socketId === socket.id);
    if (existingPlayer) {
      existingPlayer.socketId = socket.id;
      existingPlayer.isAi = false;
      existingPlayer.name = playerName || existingPlayer.name;
      existingPlayer.avatar = avatar || existingPlayer.avatar;
      if (existingPlayer.isHost) {
        room.hostSocketId = socket.id;
      }
      if (room.voiceParticipants[existingPlayer.id]) {
        room.voiceParticipants[existingPlayer.id].socketId = socket.id;
      }
      socket.join(upperCode);
      socket.emit('room_joined', { roomCode: upperCode });
      broadcastRoomState(room);
      broadcastVoiceState(room);
      return;
    }

    if (room.status !== 'waiting') {
      socket.emit('error_message', 'Game in this room is already in progress.');
      return;
    }

    if (room.players.length >= 4) {
      socket.emit('error_message', 'Room is already full (4 players maximum).');
      return;
    }

    const pos = room.players.length as PlayerPosition;
    const newPlayer: Player & { socketId: string; hand: Card[] } = {
      id: uid,
      name: playerName || `Player ${pos + 1}`,
      avatar: avatar || 'avatar:ayesha',
      isAi: false,
      position: pos,
      isHost: false,
      isReady: false,
      socketId: socket.id,
      hand: [],
    };

    room.players.push(newPlayer);
    room.cumulativeScores[newPlayer.id] = 0;
    socket.join(upperCode);

    socket.emit('room_joined', { roomCode: upperCode });
    broadcastRoomState(room);
    broadcastVoiceState(room);
  });

  socket.on('toggle_ready', ({ roomCode }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room) return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (player && !player.isHost) {
      player.isReady = !player.isReady;
      broadcastRoomState(room);
    }
  });

  socket.on('fill_ai', ({ roomCode }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room || room.hostSocketId !== socket.id || room.status !== 'waiting') return;

    while (room.players.length < 4) {
      const pos = room.players.length as PlayerPosition;
      const botIdentity = pickRandomBot(room.players);
      const aiPlayer: Player & { socketId: string; hand: Card[] } = {
        id: `bot_${pos}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        name: botIdentity.name,
        avatar: botIdentity.avatar,
        isAi: true,
        aiDifficulty: 'medium',
        position: pos,
        isReady: true,
        socketId: '',
        hand: [],
      };
      room.players.push(aiPlayer);
      room.cumulativeScores[aiPlayer.id] = 0;
    }

    broadcastRoomState(room);
  });

  socket.on('start_game', ({ roomCode }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room || room.hostSocketId !== socket.id) return;

    if (room.players.length !== 4) {
      socket.emit('error_message', 'Exactly 4 players required to start. Fill with bots or invite friends.');
      return;
    }

    // Check ready states
    const unreadyHumans = room.players.filter((p) => !p.isAi && !p.isHost && !p.isReady);
    if (unreadyHumans.length > 0) {
      socket.emit('error_message', 'All human players must be ready before starting.');
      return;
    }

    startRoundInRoom(room);
  });

  socket.on('place_bid', ({ roomCode, bid }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room || room.status !== 'bidding') return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player || player.position !== room.currentTurn) return;

    const numBid = Math.max(1, Math.min(13, Number(bid)));
    handleRoomBid(room, player.id, numBid);
  });

  socket.on('play_card', ({ roomCode, cardId }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room || room.status !== 'playing') return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player || player.position !== room.currentTurn) return;

    handleRoomCardPlay(room, player.id, cardId);
  });

  socket.on('next_round', ({ roomCode }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room || room.hostSocketId !== socket.id) return;

    if (room.status === 'match_end') {
      // Reset match for a fresh game in the same room
      room.currentRound = 0;
      room.roundScores = [];
      room.distributor = 0;
      room.players.forEach((p) => {
        room.cumulativeScores[p.id] = 0;
      });
      startRoundInRoom(room);
    } else if (room.status === 'round_end') {
      startRoundInRoom(room);
    }
  });

  socket.on('send_chat', ({ roomCode, text, isQuickMsg }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room) return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player) return;

    io.to(room.code).emit('chat_received', {
      id: 'msg_' + Date.now() + Math.random(),
      senderId: player.id,
      senderName: player.name,
      text: String(text).slice(0, 100),
      timestamp: Date.now(),
      isQuickMsg: !!isQuickMsg,
    });
  });

  socket.on('send_reaction', ({ roomCode, targetPlayerId, reactionId }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room) return;
    if (typeof reactionId !== 'string' || !ALLOWED_REACTIONS.has(reactionId)) return;

    const sender = room.players.find((p) => p.socketId === socket.id);
    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!sender || !target) return;

    io.to(room.code).emit('reaction_received', {
      id: 'rx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      senderId: sender.id,
      senderName: sender.name,
      targetId: target.id,
      reactionId,
      timestamp: Date.now(),
    });
  });

  // Voice Chat WebRTC Signaling & Presence (Room-isolated)
  socket.on('voice:join', ({ roomCode, isMuted }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room) return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player) return;

    const existingPeers = Object.values(room.voiceParticipants).filter(
      (vp) => vp.socketId !== socket.id
    );

    room.voiceParticipants[player.id] = {
      playerId: player.id,
      socketId: socket.id,
      isMuted: !!isMuted,
    };

    broadcastVoiceState(room);

    existingPeers.forEach((peer) => {
      io.to(peer.socketId).emit('voice:peer-joined', {
        playerId: player.id,
        socketId: socket.id,
      });
    });
  });

  socket.on('voice:leave', ({ roomCode }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room) return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player) return;

    if (room.voiceParticipants[player.id]) {
      delete room.voiceParticipants[player.id];
      io.to(room.code).emit('voice:peer-left', {
        playerId: player.id,
        socketId: socket.id,
      });
      broadcastVoiceState(room);
    }
  });

  socket.on('voice:mute', ({ roomCode, isMuted }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room) return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player || !room.voiceParticipants[player.id]) return;

    room.voiceParticipants[player.id].isMuted = !!isMuted;
    broadcastVoiceState(room);
  });

  socket.on('voice:speaking', ({ roomCode, isSpeaking }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room) return;
    const player = room.players.find((p) => p.socketId === socket.id);
    if (!player || !room.voiceParticipants[player.id]) return;

    socket.to(room.code).emit('voice:speaking', {
      playerId: player.id,
      isSpeaking: !!isSpeaking,
    });
  });

  socket.on('voice:signal', ({ roomCode, targetSocketId, signal }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room || !targetSocketId || !signal) return;

    const sender = room.players.find((p) => p.socketId === socket.id);
    const target = room.players.find((p) => p.socketId === targetSocketId);
    if (!sender || !target) return;

    io.to(targetSocketId).emit('voice:signal', {
      fromSocketId: socket.id,
      fromPlayerId: sender.id,
      signal,
    });
  });

  // Notify peer when switching to/from server audio relay fallback (prevents echo / double audio)
  socket.on('voice:relay-mode', ({ roomCode, targetSocketId, enabled }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room || !targetSocketId) return;

    const sender = room.players.find((p) => p.socketId === socket.id);
    const target = room.players.find((p) => p.socketId === targetSocketId);
    if (!sender || !target) return;

    io.to(targetSocketId).emit('voice:relay-mode', {
      fromSocketId: socket.id,
      fromPlayerId: sender.id,
      enabled: !!enabled,
    });
  });

  // Lightweight room-isolated speech audio relay fallback (works across 4G/5G & any firewall via HTTPS/WSS)
  socket.on('voice:audio-chunk', ({ roomCode, targetSocketIds, data }) => {
    const upperCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(upperCode);
    if (!room || !data) return;

    const sender = room.players.find((p) => p.socketId === socket.id);
    if (!sender) return;
    const senderVoice = room.voiceParticipants[sender.id];
    if (!senderVoice || senderVoice.isMuted) return;

    const byteLength =
      typeof data.byteLength === 'number'
        ? data.byteLength
        : typeof data.length === 'number'
        ? data.length
        : 0;
    if (byteLength <= 0 || byteLength > 8192) return;

    const allowedTargets = new Set(
      Object.values(room.voiceParticipants)
        .filter((vp) => vp.socketId !== socket.id)
        .map((vp) => vp.socketId)
    );

    const recipients = Array.isArray(targetSocketIds)
      ? targetSocketIds.filter((sid: unknown) => typeof sid === 'string' && allowedTargets.has(sid))
      : Array.from(allowedTargets);

    recipients.forEach((targetSid: string) => {
      io.to(targetSid).emit('voice:audio-chunk', {
        fromSocketId: socket.id,
        fromPlayerId: sender.id,
        data,
      });
    });
  });

  socket.on('disconnect', () => {
    rooms.forEach((room, code) => {
      const idx = room.players.findIndex((p) => p.socketId === socket.id);
      if (idx !== -1) {
        const departingPlayer = room.players[idx];
        if (room.voiceParticipants[departingPlayer.id]) {
          delete room.voiceParticipants[departingPlayer.id];
          io.to(room.code).emit('voice:peer-left', {
            playerId: departingPlayer.id,
            socketId: socket.id,
          });
          broadcastVoiceState(room);
        }

        if (room.status === 'waiting') {
          // If in lobby, remove player
          room.players.splice(idx, 1);
          // Reassign positions
          room.players.forEach((p, i) => {
            p.position = i as PlayerPosition;
          });
          const remainingHumans = room.players.filter((p) => !p.isAi);
          if (remainingHumans.length === 0) {
            rooms.delete(code);
          } else {
            // Reassign host if host left
            if (room.hostSocketId === socket.id) {
              const nextHuman = remainingHumans[0];
              if (nextHuman) {
                room.hostSocketId = nextHuman.socketId;
                nextHuman.isHost = true;
              }
            }
            broadcastRoomState(room);
          }
        } else {
          // In game: mark as Bot so game continues smoothly without stalling
          const leavingPlayer = room.players[idx];
          leavingPlayer.isAi = true;
          if (!leavingPlayer.name.endsWith('(Bot)')) {
            leavingPlayer.name += ' (Bot)';
          }
          leavingPlayer.aiDifficulty = 'medium';
          broadcastRoomState(room);

          if (room.status === 'bidding' && room.currentTurn === leavingPlayer.position) {
            checkAndTriggerAiBid(room);
          } else if (room.status === 'playing' && room.currentTurn === leavingPlayer.position) {
            checkAndTriggerAiPlay(room);
          }
        }
      }
    });
  });
});

// Vite middleware mounting in development or static serving in production
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    if (process.env.DISABLE_HMR === undefined) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // In Vite 8, middlewareMode still injects /@vite/client with port 24678 even when hmr/ws are false.
    // Serve a lightweight no-op shim for /@vite/client so the browser never opens a dead HMR WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
export class ErrorOverlay extends HTMLElement {}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export function updateStyle(id, content) {
  let style = document.querySelector('style[data-vite-dev-id="' + CSS.escape(id) + '"]');
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = document.querySelector('style[data-vite-dev-id="' + CSS.escape(id) + '"]');
  if (style) style.remove();
}
`);
    });

    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Call Bridge Game Server running on port ${PORT}`);
  });
}

startServer();
