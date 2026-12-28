import { AVATAR_OPTIONS, isPortraitAvatarId, pickRandomIdentity } from './avatars';

export interface PlayerProfile {
  id: string;
  name: string;
  avatar: string;
  hasSetName?: boolean;
  gamesPlayed: number;
  gamesWon: number;
  totalTricksWon: number;
  totalScoreAccumulated: number;
  highestRoundScore: number;
}

const DEFAULT_AVATARS = AVATAR_OPTIONS.map((a) => a.id);

export { DEFAULT_AVATARS };

const STORAGE_KEY = 'call_bridge_player_profile';

export function getPlayerProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: PlayerProfile = JSON.parse(raw);
      let changed = false;
      if (!isPortraitAvatarId(parsed.avatar)) {
        const picked = pickRandomIdentity();
        parsed.avatar = picked.avatar;
        if (!parsed.name || parsed.name === 'Champion') {
          parsed.name = picked.name;
          parsed.hasSetName = false;
        }
        changed = true;
      }
      if (parsed.hasSetName === undefined) {
        parsed.hasSetName = true;
        changed = true;
      }
      if (changed) {
        savePlayerProfile(parsed);
      }
      return parsed;
    }
  } catch {
    // Ignore fallback
  }

  // First-time visitor: assign a random portrait & default nickname, prompt for name on entry
  const identity = pickRandomIdentity();
  const defaultProfile: PlayerProfile = {
    id: 'user_' + Math.random().toString(36).substring(2, 9),
    name: identity.name,
    avatar: identity.avatar,
    hasSetName: false,
    gamesPlayed: 0,
    gamesWon: 0,
    totalTricksWon: 0,
    totalScoreAccumulated: 0,
    highestRoundScore: 0,
  };

  savePlayerProfile(defaultProfile);
  return defaultProfile;
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore
  }
}

export function recordGameStats(won: boolean, tricksWon: number, finalScore: number, roundScores: number[]): void {
  const profile = getPlayerProfile();
  profile.gamesPlayed += 1;
  if (won) profile.gamesWon += 1;
  profile.totalTricksWon += tricksWon;
  profile.totalScoreAccumulated += Math.round(finalScore * 10) / 10;

  if (roundScores.length > 0) {
    const maxRound = Math.max(...roundScores);
    if (maxRound > profile.highestRoundScore) {
      profile.highestRoundScore = maxRound;
    }
  }

  savePlayerProfile(profile);
}
