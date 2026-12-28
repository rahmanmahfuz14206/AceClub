import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ActiveReactionEvent } from '../engine/reactions';

interface ReactionOverlayProps {
  reactions: ActiveReactionEvent[];
}

// Seat centers in % inside the GameTable container (0=South, 1=West, 2=North, 3=East)
function getSeatPoint(pos: 0 | 1 | 2 | 3): { x: number; y: number } {
  switch (pos) {
    case 0: // South (bottom-right area where South avatar sits)
      return { x: 74, y: 74 };
    case 1: // West (left middle)
      return { x: 14, y: 46 };
    case 2: // North (top center)
      return { x: 50, y: 18 };
    case 3: // East (right middle)
      return { x: 86, y: 46 };
    default:
      return { x: 50, y: 50 };
  }
}

const CONFETTI_COLORS = ['#fbbf24', '#34d399', '#f472b6', '#60a5fa', '#a78bfa', '#fb7185', '#facc15', '#4ade80'];

const SingleReactionEffect: React.FC<{ event: ActiveReactionEvent }> = ({ event }) => {
  const from = getSeatPoint(event.fromPosition);
  const to = getSeatPoint(event.toPosition);
  const midX = (from.x + to.x) / 2;
  const midY = Math.min(from.y, to.y) - 10;

  const id = event.reactionId;

  // BOMB: arc fly -> tick -> BOOM shockwave & smoke
  if (id === 'bomb') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          initial={{ left: `${from.x}%`, top: `${from.y}%`, scale: 0.5, rotate: 0, opacity: 1 }}
          animate={{
            left: [`${from.x}%`, `${midX}%`, `${to.x}%`],
            top: [`${from.y}%`, `${midY}%`, `${to.y}%`],
            scale: [0.6, 1.35, 1.25],
            rotate: [0, 360, 540],
            opacity: [1, 1, 0],
          }}
          transition={{ duration: 0.68, times: [0, 0.52, 1], ease: 'easeInOut' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-4xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
        >
          💣
        </motion.div>

        {/* Shockwave blast */}
        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0.2, opacity: 0 }}
          animate={{ scale: [0.2, 2.2, 2.8], opacity: [0, 0.95, 0] }}
          transition={{ delay: 0.6, duration: 0.55, ease: 'easeOut' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full border-4 border-orange-400 bg-orange-500/30"
        />

        {/* Explosion Burst */}
        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0.2, opacity: 0 }}
          animate={{ scale: [0.2, 1.75, 1.2], opacity: [0, 1, 0], rotate: [0, 18, -10] }}
          transition={{ delay: 0.58, duration: 0.85, ease: 'easeOut' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-5xl drop-shadow-[0_0_20px_rgba(251,146,60,0.9)]"
        >
          💥
        </motion.div>

        {/* Rising smoke puffs */}
        {[-22, 0, 22].map((dx, i) => (
          <motion.div
            key={i}
            initial={{ left: `${to.x}%`, top: `${to.y}%`, x: 0, y: 0, scale: 0.4, opacity: 0 }}
            animate={{ x: dx, y: -34 - i * 8, scale: [0.5, 1.3, 1.6], opacity: [0, 0.8, 0] }}
            transition={{ delay: 0.68 + i * 0.05, duration: 0.8 }}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-2xl"
          >
            💨
          </motion.div>
        ))}

        {/* Comic BOOM badge */}
        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0, y: -14, opacity: 0 }}
          animate={{ scale: [0, 1.2, 1], y: -38, opacity: [0, 1, 0] }}
          transition={{ delay: 0.62, duration: 1.0 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-gradient-to-r from-red-600 to-orange-500 text-white font-black text-[11px] tracking-wider shadow-lg border border-yellow-300"
        >
          BOOM!
        </motion.div>
      </div>
    );
  }

  // SHOE: spinning flying sneaker -> impact stars
  if (id === 'shoe') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          initial={{ left: `${from.x}%`, top: `${from.y}%`, scale: 0.6, rotate: 0, opacity: 1 }}
          animate={{
            left: [`${from.x}%`, `${midX}%`, `${to.x}%`, `${to.x + (to.x > 50 ? -6 : 6)}%`],
            top: [`${from.y}%`, `${midY}%`, `${to.y}%`, `${to.y + 10}%`],
            scale: [0.65, 1.35, 1.3, 0.85],
            rotate: [0, 420, 760, 820],
            opacity: [1, 1, 1, 0],
          }}
          transition={{ duration: 0.95, times: [0, 0.45, 0.68, 1], ease: 'easeInOut' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-4xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.8)]"
        >
          👟
        </motion.div>

        {[0, 120, 240].map((angle, i) => (
          <motion.div
            key={i}
            initial={{ left: `${to.x}%`, top: `${to.y}%`, x: 0, y: 0, scale: 0, opacity: 0 }}
            animate={{
              x: Math.cos((angle * Math.PI) / 180) * 32,
              y: Math.sin((angle * Math.PI) / 180) * 32,
              scale: [0, 1.2, 0],
              opacity: [0, 1, 0],
            }}
            transition={{ delay: 0.6, duration: 0.6 }}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-lg"
          >
            💫
          </motion.div>
        ))}

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0, y: -12, opacity: 0 }}
          animate={{ scale: [0, 1.15, 1], y: -36, opacity: [0, 1, 0] }}
          transition={{ delay: 0.6, duration: 0.9 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-sky-500 text-slate-950 font-black text-[10px] tracking-wider shadow-lg border border-white"
        >
          THWACK!
        </motion.div>
      </div>
    );
  }

  // HAMMER: flies in -> cocks back -> BONK down sharply
  if (id === 'hammer') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          initial={{ left: `${from.x}%`, top: `${from.y}%`, scale: 0.6, rotate: -35, opacity: 1 }}
          animate={{
            left: [`${from.x}%`, `${to.x + 8}%`, `${to.x + 6}%`, `${to.x}%`],
            top: [`${from.y}%`, `${to.y - 11}%`, `${to.y - 13}%`, `${to.y - 1}%`],
            scale: [0.65, 1.45, 1.55, 1.4],
            rotate: [-35, 38, 52, -55],
            opacity: [1, 1, 1, 0],
          }}
          transition={{ duration: 1.05, times: [0, 0.42, 0.58, 1], ease: 'easeInOut' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-5xl drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] origin-bottom-right"
        >
          🔨
        </motion.div>

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0.2, opacity: 0 }}
          animate={{ scale: [0.2, 1.8, 0.8], opacity: [0, 1, 0] }}
          transition={{ delay: 0.65, duration: 0.55 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-4xl"
        >
          💢
        </motion.div>

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0, y: -10, opacity: 0 }}
          animate={{ scale: [0, 1.25, 1], y: -38, opacity: [0, 1, 0] }}
          transition={{ delay: 0.68, duration: 0.9 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-[11px] tracking-wider shadow-lg border border-white"
        >
          BONK!
        </motion.div>
      </div>
    );
  }

  // SLAP: fast dash -> hand slap impact -> red flash
  if (id === 'slap') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          initial={{ left: `${from.x}%`, top: `${from.y}%`, scale: 0.6, rotate: -25, opacity: 1 }}
          animate={{
            left: [`${from.x}%`, `${to.x}%`, `${to.x}%`],
            top: [`${from.y}%`, `${to.y}%`, `${to.y}%`],
            scale: [0.6, 1.7, 1.2],
            rotate: [-25, 22, -15],
            opacity: [1, 1, 0],
          }}
          transition={{ duration: 0.85, times: [0, 0.5, 1], ease: [0.15, 0.9, 0.3, 1] }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-5xl drop-shadow-[0_4px_12px_rgba(244,63,94,0.8)]"
        >
          👋
        </motion.div>

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0.3, opacity: 0 }}
          animate={{ scale: [0.3, 1.9, 2.2], opacity: [0, 0.85, 0] }}
          transition={{ delay: 0.42, duration: 0.45 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-full bg-rose-500/40 border-2 border-rose-300"
        />

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0, y: -12, opacity: 0 }}
          animate={{ scale: [0, 1.3, 1], y: -36, opacity: [0, 1, 0] }}
          transition={{ delay: 0.44, duration: 0.9 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-rose-600 text-white font-black text-[11px] tracking-wider shadow-lg border border-white"
        >
          SLAP!
        </motion.div>
      </div>
    );
  }

  // POURING TEA: teapot hovers above target -> tilts to pour golden stream -> steam + cup!
  if (id === 'tea') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Teapot flies above target and tilts */}
        <motion.div
          initial={{ left: `${from.x}%`, top: `${from.y}%`, scale: 0.6, rotate: 0, opacity: 1 }}
          animate={{
            left: [`${from.x}%`, `${to.x + 8}%`, `${to.x + 8}%`, `${to.x + 8}%`],
            top: [`${from.y}%`, `${to.y - 10}%`, `${to.y - 10}%`, `${to.y - 14}%`],
            scale: [0.65, 1.35, 1.35, 0.9],
            rotate: [0, -10, -45, 0],
            opacity: [1, 1, 1, 0],
          }}
          transition={{ duration: 1.75, times: [0, 0.28, 0.62, 1], ease: 'easeInOut' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-4xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.8)]"
        >
          🫖
        </motion.div>

        {/* Pouring tea golden drops stream */}
        {[0, 1, 2, 3, 4].map((i) => (
          <motion.div
            key={i}
            initial={{ left: `${to.x + 1}%`, top: `${to.y - 8}%`, scale: 0.5, opacity: 0 }}
            animate={{
              top: [`${to.y - 8}%`, `${to.y + 1}%`],
              opacity: [0, 1, 0],
              scale: [0.8, 1.1, 0.5],
            }}
            transition={{ delay: 0.55 + i * 0.11, duration: 0.38, ease: 'easeIn' }}
            className="absolute -translate-x-1/2 w-2 h-3 rounded-full bg-gradient-to-b from-amber-300 to-amber-600 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
          />
        ))}

        {/* Hot steaming teacup appears on avatar */}
        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y + 2}%`, scale: 0, opacity: 0 }}
          animate={{ scale: [0, 1.25, 1.1, 0.8], opacity: [0, 1, 1, 0] }}
          transition={{ delay: 0.58, duration: 1.2 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-3xl drop-shadow-[0_0_12px_rgba(251,191,36,0.8)]"
        >
          ☕
        </motion.div>

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0, y: -12, opacity: 0 }}
          animate={{ scale: [0, 1.1, 1], y: -38, opacity: [0, 1, 0] }}
          transition={{ delay: 0.65, duration: 1.05 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-emerald-600 text-amber-100 font-black text-[10px] tracking-wider shadow-lg border border-amber-300"
        >
          CHAI TIME!
        </motion.div>
      </div>
    );
  }

  // ROSE: graceful floating glide + fluttering petals
  if (id === 'rose') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          initial={{ left: `${from.x}%`, top: `${from.y}%`, scale: 0.6, rotate: -15, opacity: 1 }}
          animate={{
            left: [`${from.x}%`, `${midX + 6}%`, `${to.x}%`, `${to.x}%`],
            top: [`${from.y}%`, `${midY}%`, `${to.y}%`, `${to.y - 4}%`],
            scale: [0.65, 1.4, 1.55, 1.2],
            rotate: [-15, 22, -8, 12],
            opacity: [1, 1, 1, 0],
          }}
          transition={{ duration: 1.55, times: [0, 0.35, 0.68, 1], ease: 'easeInOut' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-4xl drop-shadow-[0_0_16px_rgba(244,114,182,0.85)]"
        >
          🌹
        </motion.div>

        {[-28, -14, 0, 14, 28].map((dx, i) => (
          <motion.div
            key={i}
            initial={{ left: `${to.x}%`, top: `${to.y - 6}%`, x: 0, y: 0, scale: 0, opacity: 0 }}
            animate={{
              x: dx,
              y: 26 + (i % 2) * 14,
              rotate: dx * 4,
              scale: [0, 1, 0.7],
              opacity: [0, 1, 0],
            }}
            transition={{ delay: 0.6 + i * 0.08, duration: 1.0, ease: 'easeOut' }}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-lg"
          >
            {i % 2 === 0 ? '🌸' : '✨'}
          </motion.div>
        ))}

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0, y: -10, opacity: 0 }}
          animate={{ scale: [0, 1.15, 1], y: -36, opacity: [0, 1, 0] }}
          transition={{ delay: 0.68, duration: 0.95 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-pink-500 text-white font-black text-[10px] tracking-wider shadow-lg border border-pink-200"
        >
          RESPECT
        </motion.div>
      </div>
    );
  }

  // MEDAL: golden gleam glide -> halo & stars
  if (id === 'medal') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          initial={{ left: `${from.x}%`, top: `${from.y}%`, scale: 0.5, rotate: -20, opacity: 1 }}
          animate={{
            left: [`${from.x}%`, `${midX}%`, `${to.x}%`, `${to.x}%`],
            top: [`${from.y}%`, `${midY}%`, `${to.y}%`, `${to.y - 3}%`],
            scale: [0.6, 1.45, 1.6, 1.2],
            rotate: [-20, 15, 0, 0],
            opacity: [1, 1, 1, 0],
          }}
          transition={{ duration: 1.5, times: [0, 0.35, 0.68, 1], ease: 'easeInOut' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 text-5xl drop-shadow-[0_0_20px_rgba(251,191,36,0.95)]"
        >
          🏅
        </motion.div>

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0.2, opacity: 0 }}
          animate={{ scale: [0.2, 2.1, 2.5], opacity: [0, 0.9, 0] }}
          transition={{ delay: 0.58, duration: 0.75 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-full border-4 border-amber-300 bg-amber-400/20"
        />

        {[0, 90, 180, 270].map((angle, i) => (
          <motion.div
            key={i}
            initial={{ left: `${to.x}%`, top: `${to.y}%`, x: 0, y: 0, scale: 0, opacity: 0 }}
            animate={{
              x: Math.cos((angle * Math.PI) / 180) * 34,
              y: Math.sin((angle * Math.PI) / 180) * 34,
              scale: [0, 1.2, 0],
              opacity: [0, 1, 0],
            }}
            transition={{ delay: 0.62, duration: 0.75 }}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-lg"
          >
            ✨
          </motion.div>
        ))}

        <motion.div
          initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0, y: -12, opacity: 0 }}
          animate={{ scale: [0, 1.15, 1], y: -38, opacity: [0, 1, 0] }}
          transition={{ delay: 0.62, duration: 1.0 }}
          className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-[10px] tracking-wider shadow-lg border border-white"
        >
          CHAMP!
        </motion.div>
      </div>
    );
  }

  // CONGRATS: party popper + colorful confetti explosion around target
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <motion.div
        initial={{ left: `${from.x}%`, top: `${from.y}%`, scale: 0.6, opacity: 1 }}
        animate={{
          left: [`${from.x}%`, `${midX}%`, `${to.x}%`, `${to.x}%`],
          top: [`${from.y}%`, `${midY}%`, `${to.y}%`, `${to.y - 2}%`],
          scale: [0.65, 1.4, 1.55, 1.1],
          rotate: [0, -15, 15, 0],
          opacity: [1, 1, 1, 0],
        }}
        transition={{ duration: 1.4, times: [0, 0.35, 0.65, 1] }}
        className="absolute -translate-x-1/2 -translate-y-1/2 text-5xl drop-shadow-[0_0_18px_rgba(168,85,247,0.9)]"
      >
        🎉
      </motion.div>

      {CONFETTI_COLORS.map((color, i) => {
        const angle = (i / CONFETTI_COLORS.length) * Math.PI * 2;
        const dist = 36 + (i % 2) * 14;
        return (
          <motion.div
            key={i}
            initial={{ left: `${to.x}%`, top: `${to.y}%`, x: 0, y: 0, scale: 0, opacity: 0 }}
            animate={{
              x: Math.cos(angle) * dist,
              y: Math.sin(angle) * dist,
              rotate: i * 90,
              scale: [0, 1.2, 0.6],
              opacity: [0, 1, 0],
            }}
            transition={{ delay: 0.5, duration: 0.9, ease: 'easeOut' }}
            style={{ backgroundColor: color }}
            className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-xs shadow-sm"
          />
        );
      })}

      <motion.div
        initial={{ left: `${to.x}%`, top: `${to.y}%`, scale: 0, y: -12, opacity: 0 }}
        animate={{ scale: [0, 1.2, 1], y: -40, opacity: [0, 1, 0] }}
        transition={{ delay: 0.52, duration: 1.05 }}
        className="absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-purple-500 via-fuchsia-500 to-amber-400 text-white font-black text-[10px] tracking-wider shadow-lg border border-white"
      >
        CONGRATS!
      </motion.div>
    </div>
  );
};

export const ReactionOverlay: React.FC<ReactionOverlayProps> = ({ reactions }) => {
  return (
    <div className="pointer-events-none absolute inset-0 z-50 overflow-hidden">
      <AnimatePresence>
        {reactions.map((ev) => (
          <SingleReactionEffect key={ev.id} event={ev} />
        ))}
      </AnimatePresence>
    </div>
  );
};
