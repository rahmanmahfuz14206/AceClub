/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useState } from 'react';
import { getPlayerProfile, PlayerProfile } from './engine/storage';
import { sound } from './engine/sound';
import { Lobby } from './components/Lobby';
import { RulesModal } from './components/RulesModal';
import { StatsModal } from './components/StatsModal';
import { SettingsModal } from './components/SettingsModal';
import { WelcomeNameModal } from './components/WelcomeNameModal';
import { OfflineIndicator } from './components/OfflineIndicator';

const SoloGameController = lazy(() =>
  import('./components/SoloGameController').then((m) => ({ default: m.SoloGameController }))
);
const MultiplayerGameController = lazy(() =>
  import('./components/MultiplayerGameController').then((m) => ({
    default: m.MultiplayerGameController,
  }))
);

const TableLoader = () => (
  <div className="w-full h-[100dvh] max-w-md mx-auto bg-slate-950 flex flex-col items-center justify-center gap-3 text-center">
    <div className="w-9 h-9 border-3 border-amber-400 border-t-transparent rounded-full animate-spin" />
    <span className="text-xs font-bold text-amber-300 tracking-wide">Loading AceClub...</span>
  </div>
);

type AppMode = 'lobby' | 'solo' | 'multiplayer';

export default function App() {
  const [mode, setMode] = useState<AppMode>('lobby');
  const [profile, setProfile] = useState<PlayerProfile>(getPlayerProfile());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(!sound.getMuted());
  const [fastAnimations, setFastAnimations] = useState<boolean>(false);

  // Solo mode configuration
  const [soloRounds, setSoloRounds] = useState<number>(5);
  const [soloDifficulty, setSoloDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');

  // Multiplayer configuration
  const [multiplayerRoomCode, setMultiplayerRoomCode] = useState<string>('');
  const [isMultiplayerHost, setIsMultiplayerHost] = useState<boolean>(false);
  const [multiplayerRounds, setMultiplayerRounds] = useState<number>(5);

  // Global modals
  const [showRules, setShowRules] = useState<boolean>(false);
  const [showStats, setShowStats] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);

  // Toggle sound
  const handleToggleSound = () => {
    const nextState = !soundEnabled;
    setSoundEnabled(nextState);
    sound.setMuted(!nextState);
  };

  // Toggle fast animations
  const handleToggleFastAnimations = () => {
    setFastAnimations((prev) => !prev);
  };

  // Start Solo Game
  const handleStartSolo = (rounds: number, difficulty: 'easy' | 'medium' | 'hard') => {
    setSoloRounds(rounds);
    setSoloDifficulty(difficulty);
    setMode('solo');
  };

  // Create Private Room
  const handleCreateRoom = (rounds: number) => {
    setMultiplayerRounds(rounds);
    setMultiplayerRoomCode('');
    setIsMultiplayerHost(true);
    setMode('multiplayer');
  };

  // Join Existing Private Room
  const handleJoinRoom = (code: string) => {
    setMultiplayerRoomCode(code.trim().toUpperCase());
    setIsMultiplayerHost(false);
    setMode('multiplayer');
  };

  return (
    <main className="w-full min-h-screen bg-[#020d07] text-white flex flex-col items-center justify-center overflow-x-hidden font-sans">
      <OfflineIndicator />

      {mode === 'lobby' && (
        <Lobby
          onStartSolo={handleStartSolo}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onOpenRules={() => setShowRules(true)}
          onOpenStats={() => setShowStats(true)}
          onOpenSettings={() => setShowSettings(true)}
          soundEnabled={soundEnabled}
          onToggleSound={handleToggleSound}
          profile={profile}
        />
      )}

      {mode === 'solo' && (
        <Suspense fallback={<TableLoader />}>
          <SoloGameController
            totalRounds={soloRounds}
            aiDifficulty={soloDifficulty}
            onExit={() => {
              setProfile(getPlayerProfile());
              setMode('lobby');
            }}
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            fastAnimations={fastAnimations}
            onToggleFastAnimations={handleToggleFastAnimations}
          />
        </Suspense>
      )}

      {mode === 'multiplayer' && (
        <Suspense fallback={<TableLoader />}>
          <MultiplayerGameController
            roomCode={multiplayerRoomCode}
            isHost={isMultiplayerHost}
            roundsCount={multiplayerRounds}
            onExit={() => {
              setProfile(getPlayerProfile());
              setMode('lobby');
            }}
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            fastAnimations={fastAnimations}
          />
        </Suspense>
      )}

      {/* First-time visitor Name prompt */}
      {!profile.hasSetName && (
        <WelcomeNameModal
          profile={profile}
          onComplete={(updated) => setProfile(updated)}
        />
      )}

      {/* Global Modals from Lobby */}
      <RulesModal isOpen={showRules} onClose={() => setShowRules(false)} />

      <StatsModal isOpen={showStats} onClose={() => setShowStats(false)} />

      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        aiDifficulty={soloDifficulty}
        onChangeDifficulty={setSoloDifficulty}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        fastAnimations={fastAnimations}
        onToggleFastAnimations={handleToggleFastAnimations}
        onProfileUpdated={(updated) => setProfile(updated)}
      />
    </main>
  );
}
