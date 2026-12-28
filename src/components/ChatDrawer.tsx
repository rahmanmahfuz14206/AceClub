import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChatMessage, Player } from '../types/game';
import { LUDO_QUICK_EMOJIS, LUDO_QUICK_PHRASES, PLAYER_REACTIONS, ReactionId } from '../engine/reactions';
import { MessageSquare, Send, X, Sparkles } from 'lucide-react';
import { PlayerAvatar } from './PlayerAvatar';

interface ChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  onSendMessage: (text: string, isQuickMsg?: boolean) => void;
  currentUserId: string;
  players?: Player[];
  onSendReaction?: (targetPlayer: Player, reactionId: ReactionId) => void;
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  isOpen,
  onClose,
  messages,
  onSendMessage,
  currentUserId,
  players = [],
  onSendReaction,
}) => {
  const [inputText, setInputText] = useState('');
  const [tab, setTab] = useState<'chat' | 'quick' | 'throw'>('quick');
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);

  const otherPlayers = players.filter((p) => p.id !== currentUserId);
  const activeTarget =
    otherPlayers.find((p) => p.id === selectedTargetId) || otherPlayers[0] || players[0] || null;

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim()) return;
    onSendMessage(inputText.trim(), false);
    setInputText('');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs h-full bg-gradient-to-b from-slate-900 via-emerald-950 to-slate-950 border-l border-amber-400/30 flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="p-3 bg-black/40 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-amber-300">Chat & Reactions</h3>
              </div>
              <button
                onClick={onClose}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ludo-style Mode Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1.5 bg-black/30 border-b border-white/10 text-[11px] font-bold">
              <button
                onClick={() => setTab('quick')}
                className={`py-1.5 rounded-lg transition ${
                  tab === 'quick'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                Quick Chat
              </button>
              <button
                onClick={() => setTab('chat')}
                className={`py-1.5 rounded-lg transition ${
                  tab === 'chat'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                Messages ({messages.length})
              </button>
              {onSendReaction && players.length > 0 && (
                <button
                  onClick={() => setTab('throw')}
                  className={`py-1.5 rounded-lg transition flex items-center justify-center gap-1 ${
                    tab === 'throw'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  React
                </button>
              )}
            </div>

            {/* Quick Emoji Strip (Always visible) */}
            <div className="p-2 border-b border-white/10 bg-black/20">
              <div className="flex items-center justify-between gap-1 overflow-x-auto pb-0.5">
                {LUDO_QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => {
                      onSendMessage(emoji, true);
                      onClose();
                    }}
                    className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 flex items-center justify-center text-lg active:scale-90 transition shrink-0"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Body based on active tab */}
            {tab === 'quick' && (
              <div className="flex-1 p-3 overflow-y-auto space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80 mb-1">
                  Tap to pop a bubble on your avatar
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {LUDO_QUICK_PHRASES.map((phrase) => (
                    <button
                      key={phrase}
                      onClick={() => {
                        onSendMessage(phrase, true);
                        onClose();
                      }}
                      className="px-3 py-2 rounded-xl bg-emerald-900/45 hover:bg-emerald-800/70 border border-emerald-400/25 text-xs font-semibold text-emerald-100 text-left active:scale-95 transition shadow-xs"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tab === 'throw' && onSendReaction && players.length > 0 && (
              <div className="flex-1 p-3 overflow-y-auto space-y-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                    1. Pick a Player
                  </p>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {players.map((p) => {
                      const selected = activeTarget?.id === p.id;
                      return (
                        <button
                          key={p.id}
                          onClick={() => setSelectedTargetId(p.id)}
                          className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border min-w-[60px] transition active:scale-95 ${
                            selected
                              ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                              : 'bg-white/5 border-white/10 text-slate-300'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-full overflow-hidden ring-1 ring-white/20 flex items-center justify-center text-lg bg-slate-800">
                            <PlayerAvatar avatar={p.avatar} name={p.name} />
                          </div>
                          <span className="text-[10px] font-bold max-w-[54px] truncate">
                            {p.name.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                    2. Send Reaction
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {PLAYER_REACTIONS.map((item) => (
                      <button
                        key={item.id}
                        disabled={!activeTarget}
                        onClick={() => {
                          if (!activeTarget) return;
                          onSendReaction(activeTarget, item.id);
                          onClose();
                        }}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl bg-gradient-to-r border text-left transition active:scale-95 ${item.accentClass}`}
                      >
                        <span className="text-2xl leading-none">{item.emoji}</span>
                        <span className="text-xs font-bold">{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'chat' && (
              <div className="flex-1 p-3 overflow-y-auto space-y-2">
                {messages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-center text-slate-500 text-xs italic">
                    No messages yet. Send a quick chat or message!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMe = msg.senderId === currentUserId;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <span className="text-[10px] text-slate-400 mb-0.5 px-1">
                          {msg.senderName}
                        </span>
                        <div
                          className={`max-w-[85%] px-3 py-1.5 rounded-xl text-xs break-words shadow-sm ${
                            isMe
                              ? 'bg-amber-500 text-slate-950 font-medium rounded-br-none'
                              : 'bg-white/10 text-slate-100 rounded-bl-none border border-white/5'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Input Form */}
            <form
              onSubmit={handleSend}
              className="p-2.5 bg-black/40 border-t border-white/10 flex gap-1.5"
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Type message..."
                maxLength={80}
                className="flex-1 bg-white/10 border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
              />
              <button
                type="submit"
                className="p-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition active:scale-95"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
