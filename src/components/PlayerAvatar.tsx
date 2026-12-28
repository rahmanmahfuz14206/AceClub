import React from 'react';
import { resolveAvatarSrc } from '../engine/avatars';

interface PlayerAvatarProps {
  avatar?: string;
  name?: string;
  className?: string;
  imgClassName?: string;
  fallbackEmoji?: string;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  avatar,
  name = 'Player',
  className = '',
  imgClassName = '',
  fallbackEmoji = '👤',
}) => {
  const src = resolveAvatarSrc(avatar);

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        draggable={false}
        className={`w-full h-full object-cover object-top select-none pointer-events-none ${imgClassName} ${className}`}
      />
    );
  }

  return (
    <span className={`inline-flex items-center justify-center leading-none select-none ${className}`}>
      {avatar || fallbackEmoji}
    </span>
  );
};
