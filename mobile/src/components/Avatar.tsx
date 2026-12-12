import { initials } from '../utils';

interface AvatarProps {
  name: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
  present?: boolean;
  muted?: boolean;
}

export function Avatar({ name, color, size = 'md', present, muted }: AvatarProps) {
  return (
    <span className={`avatar avatar-${size}${muted ? ' avatar-muted' : ''}`} aria-hidden="true">
      <span className="avatar-face" style={{ background: color }}>
        {initials(name)}
      </span>
      {typeof present === 'boolean' ? (
        <span className={`avatar-dot${present ? '' : ' avatar-dot-off'}`} />
      ) : null}
    </span>
  );
}
