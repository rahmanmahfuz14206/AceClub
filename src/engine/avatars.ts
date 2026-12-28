import rahatImg from '../assets/images/avatar_rahat_1798468885924.jpg';
import ayeshaImg from '../assets/images/avatar_ayesha_1798468899969.jpg';
import tanvirImg from '../assets/images/avatar_tanvir_1798468889627.jpg';
import nusratImg from '../assets/images/avatar_nusrat_1798468887396.jpg';
import rafiqImg from '../assets/images/avatar_rafiq_1798468911977.jpg';
import sadiaImg from '../assets/images/avatar_sadia_1798468889711.jpg';
import kabirImg from '../assets/images/avatar_kabir_1798468945600.jpg';
import farhanaImg from '../assets/images/avatar_farhana_1798468962453.jpg';

export interface AvatarOption {
  id: string;
  label: string;
  src: string;
  defaultNames: string[];
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'avatar:rahat',
    label: 'Ace Fox',
    src: rahatImg,
    defaultNames: ['AceKing', 'SpadeFox', 'CardHawk', 'Lucky7', 'MintAce', 'BluffPro'],
  },
  {
    id: 'avatar:ayesha',
    label: 'Star Queen',
    src: ayeshaImg,
    defaultNames: ['StarQueen', 'RubyAce', 'VelvetQ', 'MoonChip', 'GoldNova', 'SilkSpade'],
  },
  {
    id: 'avatar:tanvir',
    label: 'Wild Jack',
    src: tanvirImg,
    defaultNames: ['WildJack', 'NeonDash', 'TurboAce', 'VoltPlay', 'JetSpark', 'FrostyJ'],
  },
  {
    id: 'avatar:nusrat',
    label: 'Lucky Charm',
    src: nusratImg,
    defaultNames: ['PearlAce', 'SkySpark', 'CoralQ', 'EchoStar', 'Clover7', 'BloomAce'],
  },
  {
    id: 'avatar:rafiq',
    label: 'Royal Club',
    src: rafiqImg,
    defaultNames: ['IronClub', 'GrandAce', 'TitanK', 'BoltCard', 'CrownPro', 'ApexDeck'],
  },
  {
    id: 'avatar:sadia',
    label: 'Diamond Ace',
    src: sadiaImg,
    defaultNames: ['GemSpark', 'AuraAce', 'NovaMist', 'FizzCard', 'VibeQueen', 'Pixie7'],
  },
  {
    id: 'avatar:kabir',
    label: 'Trump Hero',
    src: kabirImg,
    defaultNames: ['ShadowAce', 'BlitzK', 'DriftPro', 'ZestCard', 'SonicQ', 'Flash7'],
  },
  {
    id: 'avatar:farhana',
    label: 'Velvet Star',
    src: farhanaImg,
    defaultNames: ['AmberStar', 'MysticQ', 'GlowAce', 'Cloud7', 'TwistPro', 'ZephyrK'],
  },
];

export const AVATAR_MAP: Record<string, string> = AVATAR_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.src;
    return acc;
  },
  {} as Record<string, string>
);

export function resolveAvatarSrc(avatar?: string): string | null {
  if (!avatar) return null;
  if (AVATAR_MAP[avatar]) return AVATAR_MAP[avatar];
  if (avatar.startsWith('http://') || avatar.startsWith('https://') || avatar.startsWith('data:image/')) {
    return avatar;
  }
  return null;
}

export function isPortraitAvatarId(avatar?: string): boolean {
  return !!avatar && !!AVATAR_MAP[avatar];
}

export function pickRandomIdentity(excludeAvatarIds: string[] = [], excludeNames: string[] = []): {
  name: string;
  avatar: string;
} {
  const availableAvatars = AVATAR_OPTIONS.filter((a) => !excludeAvatarIds.includes(a.id));
  const pool = availableAvatars.length > 0 ? availableAvatars : AVATAR_OPTIONS;
  const pickedAvatar = pool[Math.floor(Math.random() * pool.length)];

  const availableNames = pickedAvatar.defaultNames.filter((n) => !excludeNames.includes(n));
  const namePool = availableNames.length > 0 ? availableNames : pickedAvatar.defaultNames;
  const pickedName = namePool[Math.floor(Math.random() * namePool.length)];

  return {
    name: pickedName,
    avatar: pickedAvatar.id,
  };
}

export function pickRandomOpponents(
  count: number,
  excludeAvatarId?: string,
  excludeName?: string
): { name: string; avatar: string }[] {
  const usedAvatars = excludeAvatarId ? [excludeAvatarId] : [];
  const usedNames = excludeName ? [excludeName] : [];
  const result: { name: string; avatar: string }[] = [];

  for (let i = 0; i < count; i++) {
    const identity = pickRandomIdentity(usedAvatars, usedNames);
    usedAvatars.push(identity.avatar);
    usedNames.push(identity.name);
    result.push(identity);
  }

  return result;
}
