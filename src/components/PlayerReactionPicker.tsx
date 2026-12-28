import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';
import { Player } from '../types/game';
import { PLAYER_REACTIONS, ReactionId } from '../engine/reactions';
import { PlayerAvatar } from './PlayerAvatar';

interface PlayerReactionPickerProps {
  targetPlayer: Player | null;
  onClose: () => void;
  onSendReaction: (targetPlayer: Player, reactionId: ReactionId) => void;
}

export const PlayerReactionPicker: React.FC<PlayerReactionPickerProps> = ({
  targetPlayer,
  onClose,
  onSendReaction,
}) => {
  return (
    <AnimatePresence>
      {targetPlayer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.82, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.84, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[300px] rounded-2xl bg-gradient-to-b from-[#0f3d28] via-slate-900 to-slate-950 border-2 border-amber-400/50 p-3.5 shadow-[0_18px_45px_rgba(0,0,0,0.85)]"
          >
            {/* Header with Target Portrait */}
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-full overflow-hidden ring-2 ring-amber-400/80 bg-slate-800 shrink-0 flex items-center justify-center text-xl">
                  <PlayerAvatar avatar={targetPlayer.avatar} name={targetPlayer.name} />
                </div>
                <div className="min-w-0 text-left">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300 leading-none">
                    Send Reaction To
                  </p>
                  <p className="text-sm font-black text-white truncate mt-0.5">
                    {targetPlayer.name}
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-full bg-white/5 hover:bg-white/15 text-slate-300 active:scale-95 transition"
                aria-label="Close reaction picker"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 8 Targeted Reactions Grid */}
            <div className="grid grid-cols-4 gap-2">
              {PLAYER_REACTIONS.map((item) => (
                <motion.button
                  key={item.id}
                  whileTap={{ scale: 0.88 }}
                  whileHover={{ scale: 1.06, y: -2 }}
                  onClick={() => {
                    onSendReaction(targetPlayer, item.id);
                    onClose();
                  }}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-gradient-to-b border shadow-md transition ${item.accentClass}`}
                >
                  <span className="text-2xl leading-none drop-shadow-sm">{item.emoji}</span>
                  <span className="text-[9px] font-bold mt-1 leading-tight whitespace-nowrap">
                    {item.label}
                  </span>
                </motion.button>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
