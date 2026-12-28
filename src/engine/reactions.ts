export type ReactionId =
  | 'bomb'
  | 'shoe'
  | 'medal'
  | 'congrats'
  | 'rose'
  | 'tea'
  | 'hammer'
  | 'slap';

export interface ReactionMeta {
  id: ReactionId;
  label: string;
  emoji: string;
  category: 'playful' | 'friendly';
  accentClass: string;
}

export const PLAYER_REACTIONS: ReactionMeta[] = [
  {
    id: 'bomb',
    label: 'Bomb',
    emoji: '💣',
    category: 'playful',
    accentClass: 'from-orange-500/30 to-red-600/30 border-orange-400/50 text-orange-200',
  },
  {
    id: 'shoe',
    label: 'Shoe',
    emoji: '👟',
    category: 'playful',
    accentClass: 'from-sky-500/30 to-blue-600/30 border-sky-400/50 text-sky-200',
  },
  {
    id: 'hammer',
    label: 'Hammer',
    emoji: '🔨',
    category: 'playful',
    accentClass: 'from-amber-500/30 to-yellow-600/30 border-amber-400/50 text-amber-200',
  },
  {
    id: 'slap',
    label: 'Slap',
    emoji: '👋',
    category: 'playful',
    accentClass: 'from-rose-500/30 to-pink-600/30 border-rose-400/50 text-rose-200',
  },
  {
    id: 'medal',
    label: 'Medal',
    emoji: '🏅',
    category: 'friendly',
    accentClass: 'from-yellow-400/30 to-amber-500/30 border-yellow-400/60 text-yellow-200',
  },
  {
    id: 'congrats',
    label: 'Congrats',
    emoji: '🎉',
    category: 'friendly',
    accentClass: 'from-purple-500/30 to-fuchsia-600/30 border-purple-400/50 text-purple-200',
  },
  {
    id: 'rose',
    label: 'Rose',
    emoji: '🌹',
    category: 'friendly',
    accentClass: 'from-pink-500/30 to-rose-600/30 border-pink-400/50 text-pink-200',
  },
  {
    id: 'tea',
    label: 'Pour Tea',
    emoji: '🫖',
    category: 'friendly',
    accentClass: 'from-emerald-500/30 to-amber-600/30 border-emerald-400/50 text-emerald-200',
  },
];

export const REACTION_MAP: Record<ReactionId, ReactionMeta> = PLAYER_REACTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ReactionId, ReactionMeta>
);

export const LUDO_QUICK_EMOJIS = ['😂', '🔥', '😎', '👏', '😱', '😭', '❤️', '🙏'];

export const LUDO_QUICK_PHRASES = [
  'Play fast!',
  'Nice move!',
  'Good luck!',
  'Oops!',
  'Haha 😂',
  'Well played!',
  'Trumped! ♠️',
  'Unlucky!',
  'Watch this!',
  'GG!',
  'No way!',
  'My trick!',
];

export interface ActiveReactionEvent {
  id: string;
  senderId: string;
  senderName: string;
  targetId: string;
  fromPosition: 0 | 1 | 2 | 3;
  toPosition: 0 | 1 | 2 | 3;
  reactionId: ReactionId;
  timestamp: number;
}
