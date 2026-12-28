import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Mic, MicOff } from 'lucide-react';
import { Player, PlayerPosition } from '../types/game';
import { PlayerAvatar } from './PlayerAvatar';
import { ReactionId } from '../engine/reactions';

interface PlayerSeatProps {
  player?: Player | null;
  position: PlayerPosition; // 0: South (You), 1: West, 2: North, 3: East
  isTurn: boolean;
  bid?: number;
  tricksWon?: number;
  score?: number;
  cardCount?: number;
  isDealer?: boolean;
  isBiddingPhase?: boolean;
  voiceStatus?: 'off' | 'active' | 'muted';
  isSpeaking?: boolean;
  chatBubble?: string | null;
  impactEffect?: ReactionId | null;
  onTapSeat?: (player: Player) => void;
  className?: string;
}

export const PlayerSeat: React.FC<PlayerSeatProps> = ({
  player,
  position,
  isTurn,
  bid,
  tricksWon = 0,
  score,
  cardCount = 13,
  isDealer = false,
  isBiddingPhase = false,
  voiceStatus = 'off',
  isSpeaking = false,
  chatBubble = null,
  impactEffect = null,
  onTapSeat,
  className = '',
}) => {
  if (!player) {
    return (
      <div className={`flex flex-col items-center justify-center p-2 rounded-xl bg-black/20 border border-white/5 text-emerald-300/40 ${className}`}>
        <div className="w-10 h-10 rounded-full border border-dashed border-emerald-500/30 flex items-center justify-center text-xs">
          Open
        </div>
        <span className="text-[11px] mt-1 font-medium">Waiting...</span>
      </div>
    );
  }

  const isSouth = position === 0;

  // Tailored avatar physics when receiving a targeted reaction
  const isHarshHit =
    impactEffect === 'bomb' ||
    impactEffect === 'shoe' ||
    impactEffect === 'hammer' ||
    impactEffect === 'slap';
  const isHappyHit =
    impactEffect === 'medal' ||
    impactEffect === 'congrats' ||
    impactEffect === 'rose' ||
    impactEffect === 'tea';

  const bubblePlacement =
    position === 1
      ? 'left-full ml-1.5 top-0'
      : position === 3
      ? 'right-full mr-1.5 top-0'
      : position === 0
      ? 'bottom-full mb-1.5 right-0'
      : 'top-full mt-1 left-1/2 -translate-x-1/2';

  return (
    <div className={`relative flex flex-col items-center select-none ${className}`}>
      {/* Ludo-style Floating Speech Bubble */}
      <AnimatePresence>
        {chatBubble && (
          <motion.div
            key={`bubble-${chatBubble}`}
            initial={{ opacity: 0, scale: 0.65, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.7, y: -4 }}
            transition={{ type: 'spring', stiffness: 460, damping: 24 }}
            className={`absolute z-40 px-2.5 py-1 rounded-2xl bg-white text-slate-950 font-bold text-[11px] leading-tight shadow-[0_6px_18px_rgba(0,0,0,0.45)] border-2 border-amber-400/80 whitespace-nowrap max-w-[140px] truncate pointer-events-none ${bubblePlacement}`}
          >
            {chatBubble}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Avatar Button (Tap to send targeted reaction!) */}
      <motion.button
        type="button"
        onClick={() => onTapSeat?.(player)}
        animate={
          isHarshHit
            ? {
                x: [0, -8, 8, -6, 6, -3, 0],
                y: impactEffect === 'hammer' ? [0, 7, 0] : [0, -3, 0],
                scale: impactEffect === 'hammer' ? [1, 0.84, 1.05, 1] : [1, 1.08, 0.94, 1],
                rotate: impactEffect === 'slap' ? [0, -14, 10, 0] : [0, -6, 6, 0],
              }
            : isHappyHit
            ? { scale: [1, 1.15, 0.98, 1.05, 1], y: [0, -5, 0] }
            : { x: 0, y: 0, scale: 1, rotate: 0 }
        }
        transition={{ duration: 0.55, ease: 'easeOut' }}
        whileTap={{ scale: 0.92 }}
        title={`Tap to send a reaction to ${player.name}`}
        className={`relative rounded-full p-0.5 transition-shadow duration-200 focus:outline-none ${
          onTapSeat ? 'cursor-pointer' : 'cursor-default'
        } ${
          isSpeaking
            ? 'ring-4 ring-emerald-400 shadow-[0_0_22px_rgba(52,211,153,0.9)]'
            : isTurn
            ? 'ring-4 ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.7)]'
            : 'ring-2 ring-amber-300/30 hover:ring-amber-400/80'
        }`}
      >
        <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-tr from-slate-900 via-emerald-950 to-slate-800 flex items-center justify-center text-2xl sm:text-3xl shadow-inner border border-amber-400/40 overflow-hidden">
          <PlayerAvatar avatar={player.avatar} name={player.name} />

          {/* Compact Bid Badge (Corner pill so portrait face stays clearly visible!) */}
          <AnimatePresence>
            {typeof bid === 'number' && (
              <motion.div
                key={`bid-${bid}`}
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.5 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                className="absolute inset-0 bg-black/45 flex items-center justify-center"
              >
                <span className="font-mono font-black text-xl sm:text-2xl text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  {bid}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Animated Turn Pulse Halo */}
        {isTurn && !isSpeaking && (
          <motion.div
            animate={{ scale: [1, 1.14, 1], opacity: [0.55, 0.15, 0.55] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute -inset-1 rounded-full border-2 border-amber-400"
          />
        )}

        {/* Animated Speaking Voice Halo */}
        {isSpeaking && (
          <motion.div
            animate={{ scale: [1, 1.24, 1], opacity: [0.8, 0.1, 0.8] }}
            transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute -inset-1 rounded-full border-2 border-emerald-400"
          />
        )}

        {/* Distributor (Dealer) badge */}
        {isDealer && (
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 22 }}
            className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-amber-400 text-slate-950 font-black text-[10px] flex items-center justify-center shadow-md border border-white"
            title="Card Distributor (Dealer)"
          >
            D
          </motion.div>
        )}

        {/* Live Voice Mic Badge */}
        {voiceStatus !== 'off' && (
          <div
            className={`absolute -top-1 -left-1 w-5 h-5 rounded-full flex items-center justify-center shadow-md border border-slate-900 ${
              isSpeaking
                ? 'bg-emerald-400 text-slate-950'
                : voiceStatus === 'muted'
                ? 'bg-rose-500/95 text-white'
                : 'bg-emerald-600/95 text-white'
            }`}
            title={
              isSpeaking
                ? 'Speaking'
                : voiceStatus === 'muted'
                ? 'Mic Muted'
                : 'Voice Connected'
            }
          >
            {voiceStatus === 'muted' ? (
              <MicOff className="w-2.5 h-2.5" />
            ) : isSpeaking ? (
              <div className="flex items-end gap-[1.5px] h-2.5">
                <span className="w-[2px] h-full rounded-full bg-slate-950 animate-voice-bar" />
                <span
                  className="w-[2px] h-full rounded-full bg-slate-950 animate-voice-bar"
                  style={{ animationDelay: '0.18s' }}
                />
                <span
                  className="w-[2px] h-full rounded-full bg-slate-950 animate-voice-bar"
                  style={{ animationDelay: '0.35s' }}
                />
              </div>
            ) : (
              <Mic className="w-2.5 h-2.5" />
            )}
          </div>
        )}

        {/* Turn "Thinking" banner */}
        {isTurn && player.isAi && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold text-[9px] shadow"
          >
            Thinking...
          </motion.div>
        )}
      </motion.button>

      {/* Name and Position */}
      <div className="mt-1 flex items-center gap-1">
        <span className="text-xs font-semibold text-slate-100 max-w-[85px] truncate drop-shadow-sm">
          {player.name}
        </span>
        {isSouth && (
          <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/30 text-emerald-300 border border-emerald-400/30 font-medium">
            YOU
          </span>
        )}
      </div>

      {/* Game Stats Pill (Call & Tricks Won) */}
      <div className="mt-0.5 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/40 border border-white/10 backdrop-blur-sm text-[11px] font-medium text-emerald-200">
        <span className="flex items-center gap-0.5">
          <span className="text-amber-400 font-bold">Call:</span>{' '}
          {typeof bid === 'number' ? bid : isBiddingPhase ? '...' : '-'}
        </span>
        <span className="text-white/30">•</span>
        <span className="flex items-center gap-0.5">
          <span className="text-emerald-300 font-bold">Won:</span> {tricksWon}
        </span>
        {typeof score === 'number' && (
          <>
            <span className="text-white/30">•</span>
            <span className={`font-semibold ${score >= 0 ? 'text-amber-300' : 'text-red-400'}`}>
              {score > 0 ? `+${score}` : score}
            </span>
          </>
        )}
      </div>

      {/* Opponent Card Count Badge (Only for West, North, East) */}
      {!isSouth && cardCount > 0 && (
        <div className="mt-1 flex items-center gap-1">
          <div className="flex -space-x-4">
            <AnimatePresence initial={false}>
              {Array.from({ length: Math.min(3, cardCount) }).map((_, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6, y: 4 }}
                  transition={{ duration: 0.18 }}
                  className="w-4 h-6 rounded-xs bg-gradient-to-br from-blue-900 to-indigo-950 border border-amber-300/40 shadow-xs"
                />
              ))}
            </AnimatePresence>
          </div>
          <span className="text-[10px] text-white/70 font-mono">x{cardCount}</span>
        </div>
      )}
    </div>
  );
};

