import React, { useState } from 'react';
import { Dices, ArrowRight } from 'lucide-react';
import { AVATAR_OPTIONS, pickRandomIdentity } from '../engine/avatars';
import { PlayerProfile, savePlayerProfile } from '../engine/storage';
import { sound } from '../engine/sound';

interface WelcomeNameModalProps {
  profile: PlayerProfile;
  onComplete: (updated: PlayerProfile) => void;
}

export const WelcomeNameModal: React.FC<WelcomeNameModalProps> = ({
  profile,
  onComplete,
}) => {
  const [name, setName] = useState<string>('');
  const [avatar, setAvatar] = useState<string>(profile.avatar);
  const [error, setError] = useState<string>('');

  const handleRandomName = () => {
    const next = pickRandomIdentity([avatar], [name]);
    setName(next.name);
    setAvatar(next.avatar);
    setError('');
    sound.playCardDeal();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError('Please enter a name (at least 2 letters).');
      sound.playInvalid();
      return;
    }

    const updated: PlayerProfile = {
      ...profile,
      name: trimmed.slice(0, 16),
      avatar,
      hasSetName: true,
    };
    savePlayerProfile(updated);
    sound.playBidPing();
    onComplete(updated);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#020d07]/95 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#0f3f29] via-slate-900 to-slate-950 border-2 border-amber-400/50 p-5 shadow-2xl text-center">
        {/* AceClub Emblem */}
        <div className="mx-auto mb-3 w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-600 via-amber-400 to-amber-200 p-0.5 shadow-lg">
          <div className="w-full h-full rounded-[14px] bg-slate-950 flex items-center justify-center">
            <span className="text-3xl text-amber-400 font-serif font-black">♠</span>
          </div>
        </div>

        <h1 className="text-2xl font-black tracking-tight uppercase text-transparent bg-clip-text bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600">
          Welcome to AceClub
        </h1>
        <p className="text-xs text-emerald-200/80 mt-1 mb-4">
          Enter your player name to join the table
        </p>

        <form onSubmit={handleSubmit} className="space-y-4 text-left">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="welcome-player-name"
                className="text-[11px] font-bold text-amber-300 uppercase tracking-wide"
              >
                Your Name
              </label>
              <button
                type="button"
                onClick={handleRandomName}
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-300 text-[10px] font-bold transition active:scale-95"
              >
                <Dices className="w-3 h-3" />
                <span>Random</span>
              </button>
            </div>
            <input
              id="welcome-player-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="Type your name..."
              maxLength={16}
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-amber-400/40 text-white font-semibold text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            {error && <p className="text-[11px] text-rose-400 mt-1 font-medium">{error}</p>}
          </div>

          <div>
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wide block mb-1.5">
              Pick Avatar
            </span>
            <div className="grid grid-cols-4 gap-2">
              {AVATAR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAvatar(opt.id);
                    sound.playCardDeal();
                  }}
                  className={`aspect-square rounded-xl overflow-hidden transition active:scale-95 ${
                    avatar === opt.id
                      ? 'ring-2 ring-amber-400 scale-105 shadow-[0_0_12px_rgba(251,191,36,0.5)]'
                      : 'ring-1 ring-white/10 opacity-75 hover:opacity-100'
                  }`}
                  title={opt.label}
                >
                  <img
                    src={opt.src}
                    alt={opt.label}
                    className="w-full h-full object-cover object-top"
                  />
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-1.5 transition active:scale-98"
          >
            <span>Enter AceClub</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
