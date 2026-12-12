import type { CSSProperties } from 'react';

interface AvatarProps {
  name: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  dim?: boolean;
  title?: string;
}

/** 角色头像：中性底色 + 角色色描边与字色，避免整屏彩色块。 */
export function Avatar({ name, color, size = 'md', dim = false, title }: AvatarProps) {
  const initial = name.trim().charAt(0) || '?';
  const style = {
    '--avatar-color': color || '#8a867d',
    ...(dim ? { opacity: 0.45 } : {}),
  } as CSSProperties;
  return (
    <span className={`avatar avatar-${size}`} style={style} title={title ?? name} aria-hidden="true">
      {initial}
    </span>
  );
}
