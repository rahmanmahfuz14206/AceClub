import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Card, PlayedCard, Player, PlayerPosition } from '../types/game';
import { PlayingCard } from './PlayingCard';
import { PlayerSeat } from './PlayerSeat';
import { isMoveValid, TRUMP_SUIT } from '../engine/rules';
import { sound } from '../engine/sound';
import {
  BarChart3,
  HelpCircle,
  Volume2,
  VolumeX,
  ArrowLeft,
  MessageSquare,
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  PhoneOff,
  Crown,
} from 'lucide-react';
import type { VoiceParticipant } from '../hooks/useVoiceChat';
import { ReactionOverlay } from './ReactionOverlay';
import { PlayerReactionPicker } from './PlayerReactionPicker';
import { ActiveReactionEvent, ReactionId } from '../engine/reactions';

export interface VoiceChatControls {
  isInVoice: boolean;
  isConnecting: boolean;
  isMuted: boolean;
  isDeafened: boolean;
  voiceError: string | null;
  participants: Record<string, VoiceParticipant>;
  speakingPlayerIds: Record<string, boolean>;
  onJoinVoice: () => void;
  onLeaveVoice: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
}

interface GameTableProps {
  players: Player[];
  userPosition: PlayerPosition; // usually 0 (South)
  userHand: Card[];
  currentTurn: PlayerPosition;
  currentTrick: {
    trickNumber: number;
    leadPlayer: PlayerPosition;
    cards: PlayedCard[];
    winnerPlayer?: PlayerPosition;
    winningCard?: Card;
  };
  bids: Record<string, number>;
  tricksWon: Record<string, number>;
  cumulativeScores: Record<string, number>;
  currentRound: number;
  totalRounds: number;
  isBiddingPhase: boolean;
  dealerPosition: PlayerPosition;
  statusMessage?: string;
  onPlayCard: (card: Card) => void;
  onOpenScoreSheet: () => void;
  onOpenRules: () => void;
  onOpenChat?: () => void;
  onExitGame: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  fastAnimations?: boolean;
  roomCode?: string;
  voiceChat?: VoiceChatControls;
  activeReactions?: ActiveReactionEvent[];
  chatBubbles?: Record<string, string>;
  impactEffects?: Record<string, ReactionId>;
  onSendReaction?: (targetPlayer: Player, reactionId: ReactionId) => void;
}

// Compute entry origin for a played card so it visibly flies out from the player's seat
function getTrickEntryForPosition(pos: PlayerPosition) {
  switch (pos) {
    case 0: // South
      return { x: 0, y: 155, rotate: -6, scale: 0.78, opacity: 0.3 };
    case 1: // West
      return { x: -155, y: 0, rotate: -26, scale: 0.78, opacity: 0.3 };
    case 2: // North
      return { x: 0, y: -155, rotate: 14, scale: 0.78, opacity: 0.3 };
    case 3: // East
      return { x: 155, y: 0, rotate: 26, scale: 0.78, opacity: 0.3 };
    default:
      return { x: 0, y: 0, rotate: 0, scale: 0.7, opacity: 0 };
  }
}

// Final resting position on the felt center
function getTrickRestForPosition(pos: PlayerPosition) {
  switch (pos) {
    case 0: // South
      return { x: 0, y: 20, rotate: 0, scale: 1, opacity: 1 };
    case 1: // West
      return { x: -32, y: 0, rotate: -11, scale: 1, opacity: 1 };
    case 2: // North
      return { x: 0, y: -20, rotate: 5, scale: 1, opacity: 1 };
    case 3: // East
      return { x: 32, y: 0, rotate: 11, scale: 1, opacity: 1 };
    default:
      return { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 };
  }
}

// Sweep exit vector flying all 4 trick cards straight into the winning player's avatar
function getTrickSweepTarget(winnerPos: PlayerPosition) {
  switch (winnerPos) {
    case 0: // South (bottom-right avatar above hand)
      return { x: 82, y: 175, rotate: 8, scale: 0.3, opacity: 0 };
    case 1: // West (left middle avatar)
      return { x: -165, y: 0, rotate: -18, scale: 0.3, opacity: 0 };
    case 2: // North (top center avatar)
      return { x: 0, y: -190, rotate: 8, scale: 0.3, opacity: 0 };
    case 3: // East (right middle avatar)
      return { x: 165, y: 0, rotate: 18, scale: 0.3, opacity: 0 };
    default:
      return { x: 0, y: -150, rotate: 0, scale: 0.3, opacity: 0 };
  }
}

interface TrickExitConfig {
  x: number;
  y: number;
  rotate: number;
  scale: number;
  duration: number;
}

const trickExitVariants = {
  exit: (cfg: TrickExitConfig) => ({
    x: cfg.x,
    y: cfg.y,
    rotate: cfg.rotate,
    scale: cfg.scale,
    opacity: 0,
    transition: {
      duration: cfg.duration,
      ease: [0.4, 0, 0.2, 1] as const,
    },
  }),
};

export const GameTable: React.FC<GameTableProps> = ({
  players,
  userPosition,
  userHand,
  currentTurn,
  currentTrick,
  bids,
  tricksWon,
  cumulativeScores,
  currentRound,
  totalRounds,
  isBiddingPhase,
  dealerPosition,
  statusMessage,
  onPlayCard,
  onOpenScoreSheet,
  onOpenRules,
  onOpenChat,
  onExitGame,
  soundEnabled,
  onToggleSound,
  fastAnimations = false,
  roomCode,
  voiceChat,
  activeReactions = [],
  chatBubbles = {},
  impactEffects = {},
  onSendReaction,
}) => {
  const [shakeCardId, setShakeCardId] = useState<string | null>(null);
  const [illegalWarning, setIllegalWarning] = useState<string | null>(null);
  const [reactionTarget, setReactionTarget] = useState<Player | null>(null);
  const lastWinnerPosRef = useRef<PlayerPosition>(0);

  // Sync winner position immediately during render so AnimatePresence exit always captures the true winner
  if (currentTrick.winnerPlayer !== undefined) {
    lastWinnerPosRef.current = currentTrick.winnerPlayer;
  }

  // Track which round was just dealt so cards cascade smoothly when a fresh 13-card hand arrives
  const [dealingRound, setDealingRound] = useState<number>(currentRound);
  const [hasSettledDeal, setHasSettledDeal] = useState<boolean>(false);

  useEffect(() => {
    setDealingRound(currentRound);
    setHasSettledDeal(false);
    const t = setTimeout(() => setHasSettledDeal(true), fastAnimations ? 320 : 650);
    return () => clearTimeout(t);
  }, [currentRound, fastAnimations]);

  const isUserTurn = currentTurn === userPosition && !isBiddingPhase;
  const ledSuit = currentTrick.cards.length > 0 ? currentTrick.cards[0].card.suit : null;

  const getPlayerAt = (pos: PlayerPosition) => players.find((p) => p.position === pos);

  const southPlayer = getPlayerAt(0);
  const westPlayer = getPlayerAt(1);
  const northPlayer = getPlayerAt(2);
  const eastPlayer = getPlayerAt(3);

  const getVoiceProps = (player?: Player) => {
    if (!player || !voiceChat) {
      return { voiceStatus: 'off' as const, isSpeaking: false };
    }
    const vp = voiceChat.participants[player.id];
    if (!vp) {
      return { voiceStatus: 'off' as const, isSpeaking: false };
    }
    return {
      voiceStatus: vp.isMuted ? ('muted' as const) : ('active' as const),
      isSpeaking: !!voiceChat.speakingPlayerIds[player.id] && !vp.isMuted,
    };
  };

  const handleCardClick = (card: Card) => {
    if (!isUserTurn) return;

    const valid = isMoveValid(card, userHand, ledSuit);
    if (!valid) {
      sound.playInvalid();
      setShakeCardId(card.id);
      setTimeout(() => setShakeCardId((prev) => (prev === card.id ? null : prev)), 420);

      const hasLedSuit = userHand.some((c) => c.suit === ledSuit);
      if (hasLedSuit) {
        setIllegalWarning(`You must follow the led suit (${ledSuit?.toUpperCase()})!`);
      } else {
        setIllegalWarning('You must play a Trump (♠ Spades) card!');
      }
      setTimeout(() => setIllegalWarning(null), 2500);
      return;
    }

    setIllegalWarning(null);

    // Single-tap immediate card throw
    if (card.suit === TRUMP_SUIT) {
      sound.playTrumpPlay();
    } else {
      sound.playCardPlay();
    }
    onPlayCard(card);
  };

  // Suit distribution counts
  const trumpCount = userHand.filter((c) => c.suit === TRUMP_SUIT).length;
  const heartsCount = userHand.filter((c) => c.suit === 'hearts').length;
  const clubsCount = userHand.filter((c) => c.suit === 'clubs').length;
  const diamondsCount = userHand.filter((c) => c.suit === 'diamonds').length;

  const voiceCount = voiceChat ? Object.keys(voiceChat.participants).length : 0;

  const trickSpring = fastAnimations
    ? { type: 'spring' as const, stiffness: 520, damping: 34, mass: 0.6 }
    : { type: 'spring' as const, stiffness: 320, damping: 26, mass: 0.78 };

  const handSpring = fastAnimations
    ? { type: 'spring' as const, stiffness: 560, damping: 36, mass: 0.6 }
    : { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.75 };

  const sweepTarget = getTrickSweepTarget(lastWinnerPosRef.current);
  const trickExitConfig: TrickExitConfig = {
    x: sweepTarget.x,
    y: sweepTarget.y,
    rotate: sweepTarget.rotate,
    scale: sweepTarget.scale,
    duration: fastAnimations ? 0.28 : 0.48,
  };

  const getTrickCardZIndex = (pos: PlayerPosition, idx: number, isWinner: boolean) => {
    if (isWinner) return 40;
    if (pos === 0) return 25 + idx;
    return 10 + idx;
  };

  return (
    <div className="relative w-full h-[100dvh] max-w-md mx-auto bg-slate-950 flex flex-col justify-between overflow-hidden select-none">
      {/* Background Felt Texture & Table Border */}
      <div className="absolute inset-2 sm:inset-3 rounded-[32px] sm:rounded-[40px] bg-gradient-to-b from-[#0e432c] via-[#093522] to-[#041e13] border-4 sm:border-8 border-[#3b2d18] shadow-[inset_0_0_50px_rgba(0,0,0,0.8),0_10px_30px_rgba(0,0,0,0.9)] overflow-hidden pointer-events-none">
        {/* Subtle Felt Fabric Pattern Overlay */}
        <div className="w-full h-full opacity-10 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:12px_12px]" />
        {/* Inner Gold Table Accent Ring */}
        <div className="absolute inset-2 rounded-[28px] sm:rounded-[36px] border border-amber-400/20" />
      </div>

      {/* TOP FLOATING NAVIGATION & STATS BAR */}
      <header className="relative z-30 px-3 pt-3 flex items-center justify-between text-xs text-white gap-1">
        <div className="flex items-center gap-1">
          <button
            onClick={onExitGame}
            className="p-1.5 rounded-full bg-black/40 hover:bg-black/60 border border-white/10 active:scale-95 transition"
            title="Leave Game"
          >
            <ArrowLeft className="w-4 h-4 text-slate-300" />
          </button>

          <button
            onClick={onToggleSound}
            className="p-1.5 rounded-full bg-black/40 hover:bg-black/60 border border-white/10 active:scale-95 transition"
            title="Sound"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-300" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
          </button>

          <button
            onClick={onOpenRules}
            className="p-1.5 rounded-full bg-black/40 hover:bg-black/60 border border-white/10 active:scale-95 transition"
            title="How to Play"
          >
            <HelpCircle className="w-4 h-4 text-amber-300" />
          </button>
        </div>

        {/* Center Round & Trump Badge */}
        <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-black/50 border border-amber-400/30 shadow backdrop-blur-xs">
          <span className="text-[10px] sm:text-[11px] font-bold text-amber-300 whitespace-nowrap">
            R{currentRound}/{totalRounds}
          </span>
          <span className="text-white/30">•</span>
          <span className="text-[10px] sm:text-[11px] font-bold text-emerald-300 flex items-center gap-0.5">
            <span className="text-amber-400 text-xs">♠</span>
          </span>
          {roomCode && (
            <>
              <span className="text-white/30">•</span>
              <span className="text-[10px] font-mono text-cyan-300 font-bold">
                {roomCode}
              </span>
            </>
          )}
        </div>

        {/* Top-Right: Chat & Score Sheet */}
        <div className="flex items-center gap-1">
          {onOpenChat && (
            <button
              onClick={onOpenChat}
              className="p-1.5 rounded-full bg-black/40 hover:bg-black/60 border border-white/10 active:scale-95 transition"
              title="Chat"
            >
              <MessageSquare className="w-4 h-4 text-cyan-300" />
            </button>
          )}

          {/* Floating Score Table Popup Button */}
          <button
            onClick={onOpenScoreSheet}
            className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 font-bold text-xs shadow-md active:scale-95 transition"
            title="View Score Table Popup"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span className="text-[10px] sm:text-[11px]">Score</span>
          </button>
        </div>
      </header>

      {/* COMPACT FLOATING VOICE CHAT CONTROL STRIP (Multiplayer Private Rooms only) */}
      {voiceChat && (
        <div className="relative z-30 px-3 pt-1.5 flex items-center justify-center">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 border border-white/10 backdrop-blur-sm shadow-md">
            {!voiceChat.isInVoice ? (
              <button
                onClick={voiceChat.onJoinVoice}
                disabled={voiceChat.isConnecting}
                className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 hover:text-emerald-200 transition active:scale-95 disabled:opacity-60"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>
                  {voiceChat.isConnecting
                    ? 'Connecting mic...'
                    : voiceCount > 0
                    ? `Join Voice (${voiceCount} live)`
                    : 'Join Voice Chat'}
                </span>
              </button>
            ) : (
              <>
                <button
                  onClick={voiceChat.onToggleMute}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition active:scale-95 ${
                    voiceChat.isMuted
                      ? 'bg-rose-500/25 border border-rose-400/50 text-rose-300'
                      : 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-300'
                  }`}
                  title={voiceChat.isMuted ? 'Unmute Mic' : 'Mute Mic'}
                >
                  {voiceChat.isMuted ? (
                    <MicOff className="w-3 h-3" />
                  ) : (
                    <Mic className="w-3 h-3" />
                  )}
                  <span>{voiceChat.isMuted ? 'Muted' : 'Mic On'}</span>
                </button>

                <button
                  onClick={voiceChat.onToggleDeafen}
                  className={`p-1 rounded-full border transition active:scale-95 ${
                    voiceChat.isDeafened
                      ? 'bg-amber-500/25 border-amber-400/50 text-amber-300'
                      : 'bg-white/5 border-white/15 text-slate-300 hover:text-white'
                  }`}
                  title={voiceChat.isDeafened ? 'Unmute Players' : 'Deafen Audio'}
                >
                  {voiceChat.isDeafened ? (
                    <HeadphoneOff className="w-3 h-3" />
                  ) : (
                    <Headphones className="w-3 h-3" />
                  )}
                </button>

                <button
                  onClick={voiceChat.onLeaveVoice}
                  className="p-1 rounded-full bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-300 transition active:scale-95"
                  title="Leave Voice Chat"
                >
                  <PhoneOff className="w-3 h-3" />
                </button>

                <span className="text-[10px] text-emerald-300/80 font-mono pl-0.5">
                  {voiceCount} live
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Voice Permission / Error Toast */}
      <AnimatePresence>
        {voiceChat?.voiceError && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute top-22 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-xl bg-rose-950/95 border border-rose-400/50 text-rose-200 text-[11px] font-medium shadow-xl whitespace-nowrap max-w-[90%] text-center"
          >
            {voiceChat.voiceError}
          </motion.div>
        )}
      </AnimatePresence>

      {/* NORTH SEAT (Opponent 1 - Top) */}
      <div className="relative z-20 flex justify-center pt-1">
        {northPlayer && (
          <PlayerSeat
            player={northPlayer}
            position={2}
            isTurn={currentTurn === 2}
            bid={bids[northPlayer.id]}
            tricksWon={tricksWon[northPlayer.id]}
            score={cumulativeScores[northPlayer.id]}
            cardCount={
              northPlayer.cardCount ??
              13 - (currentTrick.trickNumber - 1) - (currentTrick.cards.some((c) => c.position === 2) ? 1 : 0)
            }
            isDealer={dealerPosition === 2}
            isBiddingPhase={isBiddingPhase}
            chatBubble={chatBubbles[northPlayer.id]}
            impactEffect={impactEffects[northPlayer.id]}
            onTapSeat={onSendReaction ? setReactionTarget : undefined}
            {...getVoiceProps(northPlayer)}
          />
        )}
      </div>

      {/* MIDDLE FELT AREA: WEST, CENTER TRICK PILE, EAST */}
      <div className="relative z-30 flex-1 flex items-center justify-between px-3 sm:px-4">
        {/* WEST SEAT (Opponent 2 - Left) */}
        <div className="w-20 sm:w-24 shrink-0 flex justify-start">
          {westPlayer && (
            <PlayerSeat
              player={westPlayer}
              position={1}
              isTurn={currentTurn === 1}
              bid={bids[westPlayer.id]}
              tricksWon={tricksWon[westPlayer.id]}
              score={cumulativeScores[westPlayer.id]}
              cardCount={
                westPlayer.cardCount ??
                13 - (currentTrick.trickNumber - 1) - (currentTrick.cards.some((c) => c.position === 1) ? 1 : 0)
              }
              isDealer={dealerPosition === 1}
              isBiddingPhase={isBiddingPhase}
              chatBubble={chatBubbles[westPlayer.id]}
              impactEffect={impactEffects[westPlayer.id]}
              onTapSeat={onSendReaction ? setReactionTarget : undefined}
              {...getVoiceProps(westPlayer)}
            />
          )}
        </div>

        {/* CENTER TABLE FELT: TRICK PILE & TURN STATUS */}
        <div className="relative flex-1 h-44 sm:h-52 flex flex-col items-center justify-center">
          {/* Subtle felt center emblem */}
          <div className="absolute w-28 h-28 rounded-full border border-amber-400/10 flex items-center justify-center pointer-events-none">
            <span className="text-4xl text-amber-400/10 font-bold">♠</span>
          </div>

          {/* Animated trick cards flying from seats and sweeping toward the exact trick winner */}
          <div className="relative w-32 h-36 flex items-center justify-center overflow-visible pointer-events-none">
            <AnimatePresence mode="popLayout" custom={trickExitConfig}>
              {currentTrick.cards.map((play, idx) => {
                const isWinner =
                  currentTrick.winnerPlayer !== undefined &&
                  currentTrick.winnerPlayer === play.position;
                const entry = getTrickEntryForPosition(play.position);
                const rest = getTrickRestForPosition(play.position);

                return (
                  <motion.div
                    key={play.card.id}
                    variants={trickExitVariants}
                    initial={entry}
                    animate={{
                      x: rest.x,
                      y: isWinner ? rest.y - 6 : rest.y,
                      rotate: rest.rotate,
                      scale: isWinner ? 1.09 : rest.scale,
                      opacity: currentTrick.winnerPlayer !== undefined && !isWinner ? 0.65 : 1,
                    }}
                    exit="exit"
                    transition={trickSpring}
                    style={{
                      position: 'absolute',
                      zIndex: getTrickCardZIndex(play.position, idx, isWinner),
                      willChange: 'transform, opacity',
                    }}
                  >
                    <PlayingCard
                      card={play.card}
                      size="md"
                      isWinning={isWinner}
                      managedTransform
                      className="shadow-2xl"
                    />
                    {/* Winner Crown Chip */}
                    {isWinner && (
                      <motion.div
                        initial={{ scale: 0, y: 6 }}
                        animate={{ scale: 1, y: 0 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                        className="absolute -top-3 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg border border-white"
                      >
                        <Crown className="w-3 h-3" />
                      </motion.div>
                    )}
                    {/* Miniature Player Pill on Played Card */}
                    <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded-full bg-black/80 border border-white/10 text-[9px] text-white whitespace-nowrap shadow font-medium">
                      {players.find((p) => p.position === play.position)?.name.split(' ')[0]}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {/* Prompt status / Banner */}
          <motion.div
            key={illegalWarning ? 'warn' : isUserTurn ? 'turn' : `info-${statusMessage || currentTrick.trickNumber}`}
            initial={{ opacity: 0.7, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-4 px-3 py-1 rounded-full bg-black/60 border border-white/10 backdrop-blur-xs text-[11px] text-slate-200 text-center font-medium shadow-md"
          >
            {illegalWarning ? (
              <span className="text-red-400 font-bold">{illegalWarning}</span>
            ) : statusMessage ? (
              <span>{statusMessage}</span>
            ) : isUserTurn ? (
              <span className="text-amber-300 font-bold animate-pulse">
                Your Turn! Tap a card to play
              </span>
            ) : (
              <span className="text-slate-300">
                Trick {currentTrick.trickNumber} of 13
              </span>
            )}
          </motion.div>
        </div>

        {/* EAST SEAT (Opponent 3 - Right) */}
        <div className="w-20 sm:w-24 shrink-0 flex justify-end">
          {eastPlayer && (
            <PlayerSeat
              player={eastPlayer}
              position={3}
              isTurn={currentTurn === 3}
              bid={bids[eastPlayer.id]}
              tricksWon={tricksWon[eastPlayer.id]}
              score={cumulativeScores[eastPlayer.id]}
              cardCount={
                eastPlayer.cardCount ??
                13 - (currentTrick.trickNumber - 1) - (currentTrick.cards.some((c) => c.position === 3) ? 1 : 0)
              }
              isDealer={dealerPosition === 3}
              isBiddingPhase={isBiddingPhase}
              chatBubble={chatBubbles[eastPlayer.id]}
              impactEffect={impactEffects[eastPlayer.id]}
              onTapSeat={onSendReaction ? setReactionTarget : undefined}
              {...getVoiceProps(eastPlayer)}
            />
          )}
        </div>
      </div>

      {/* BOTTOM SECTION: SOUTH SEAT (HUMAN) & CARDS HAND */}
      <div className="relative z-20 pb-3 flex flex-col items-center">
        {/* South Player Header stats & Hand Inspector Toolbar */}
        <div className="w-full px-3 mb-1 flex items-center justify-between">
          {/* Suit count pills for quick hand evaluation */}
          <div className="flex items-center gap-1">
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border flex items-center gap-0.5 ${
                trumpCount > 0
                  ? 'bg-amber-400/20 border-amber-400/40 text-amber-300 shadow-xs'
                  : 'bg-black/30 border-white/5 text-slate-500'
              }`}
              title="Trump Spades"
            >
              ♠ {trumpCount}
            </span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-black/30 border border-white/5 text-red-400">
              ♥ {heartsCount}
            </span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-black/30 border border-white/5 text-slate-300">
              ♣ {clubsCount}
            </span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-black/30 border border-white/5 text-red-400">
              ♦ {diamondsCount}
            </span>
          </div>

          {/* South Avatar & Bid Pill */}
          {southPlayer && (
            <div className="flex items-center gap-1.5">
              <PlayerSeat
                player={southPlayer}
                position={0}
                isTurn={isUserTurn}
                bid={bids[southPlayer.id]}
                tricksWon={tricksWon[southPlayer.id]}
                score={cumulativeScores[southPlayer.id]}
                cardCount={userHand.length}
                isDealer={dealerPosition === 0}
                isBiddingPhase={isBiddingPhase}
                chatBubble={chatBubbles[southPlayer.id]}
                impactEffect={impactEffects[southPlayer.id]}
                onTapSeat={onSendReaction ? setReactionTarget : undefined}
                {...getVoiceProps(southPlayer)}
              />
            </div>
          )}
        </div>

        {/* HAND VIEW: SMOOTH SPRING HORIZONTAL SPREAD (Pinned top-left index 100% visible!) */}
        <div className="relative w-full px-2 max-w-md mx-auto h-24 sm:h-26 overflow-visible">
          <div className="relative w-full h-full">
            <AnimatePresence initial={false}>
              {userHand.map((card, index) => {
                const totalCards = userHand.length;
                const isPlayable = isUserTurn ? isMoveValid(card, userHand, ledSuit) : true;
                const isShaking = shakeCardId === card.id;

                // Subtle curved fan geometry while keeping all top-left indices cleanly readable
                const normalized = totalCards > 1 ? index / (totalCards - 1) - 0.5 : 0;
                const percent = totalCards > 1 ? (index / (totalCards - 1)) * 100 : 50;
                const leftExpr =
                  totalCards > 1
                    ? `calc(${percent}% - ${(percent / 100) * 54}px)`
                    : 'calc(50% - 27px)';
                const arcY = Math.abs(normalized) * Math.abs(normalized) * 14;
                const fanRotate = normalized * (totalCards > 6 ? 7 : 4);

                return (
                  <motion.div
                    key={`${dealingRound}-${card.id}`}
                    initial={
                      hasSettledDeal
                        ? { opacity: 0, scale: 0.85, y: 24 }
                        : { opacity: 0, left: 'calc(50% - 27px)', y: -110, rotate: 0, scale: 0.72 }
                    }
                    animate={{
                      opacity: 1,
                      left: leftExpr,
                      y: arcY,
                      x: isShaking ? [0, -7, 7, -5, 5, 0] : 0,
                      rotate: fanRotate,
                      scale: 1,
                    }}
                    exit={{
                      y: -115,
                      scale: 0.88,
                      opacity: 0,
                      transition: { duration: fastAnimations ? 0.14 : 0.22, ease: 'easeOut' },
                    }}
                    transition={
                      isShaking
                        ? { duration: 0.36, ease: 'easeInOut' }
                        : hasSettledDeal
                        ? handSpring
                        : {
                            ...handSpring,
                            delay: Math.min(index * (fastAnimations ? 0.015 : 0.032), 0.45),
                          }
                    }
                    whileHover={isUserTurn && isPlayable ? { y: arcY - 14, scale: 1.04 } : undefined}
                    whileTap={isUserTurn && isPlayable ? { scale: 0.95 } : undefined}
                    style={{
                      position: 'absolute',
                      bottom: 2,
                      zIndex: index + 5,
                      transformOrigin: 'center bottom',
                      willChange: 'transform, left',
                    }}
                  >
                    <PlayingCard
                      card={card}
                      size="md"
                      isPlayable={isUserTurn ? isPlayable : true}
                      managedTransform
                      onClick={() => handleCardClick(card)}
                    />
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Animated Projectile Reactions Layer (Ludo World style) */}
      <ReactionOverlay reactions={activeReactions} />

      {/* Tap-to-Target Player Reaction Picker */}
      <PlayerReactionPicker
        targetPlayer={reactionTarget}
        onClose={() => setReactionTarget(null)}
        onSendReaction={(target, reactionId) => {
          onSendReaction?.(target, reactionId);
        }}
      />
    </div>
  );
};
