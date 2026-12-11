import type { CSSProperties } from 'react';

interface AvatarProps {
  name: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  dim?: boolean;
  title?: string;
}

/** 角色色块头像：底色取 character.color，显示名字首字。 */
export function Avatar({ name, color, size = 'md', dim = false, title }: AvatarProps) {
  const initial = name.trim().charAt(0) || '?';
  const style: CSSProperties = {
    background: color || '#7aa2ff',
    ...(dim ? { opacity: 0.45 } : {}),
  };
  return (
    <span className={`avatar avatar-${size}`} style={style} title={title ?? name} aria-hidden="true">
      {initial}
    </span>
  );
}
