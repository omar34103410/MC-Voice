import { useState } from 'react';

interface AvatarImgProps {
  src?: string | null;
  alt: string;
  fallbackText?: string;
  className?: string;
  sizeClass?: string;
}

export function AvatarImg({
  src,
  alt,
  fallbackText,
  className = '',
  sizeClass = 'w-10 h-10',
}: AvatarImgProps) {
  const [failed, setFailed] = useState(false);
  const initial = (fallbackText || alt || 'U').trim().charAt(0).toUpperCase();

  if (!src || failed) {
    return (
      <div
        aria-label={alt}
        className={`${sizeClass} rounded-full bg-gradient-to-br from-blue-600 to-slate-700 text-white font-semibold flex items-center justify-center shrink-0 select-none ${className}`}
      >
        <span className="text-sm">{initial}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover bg-slate-200 dark:bg-[#1D232E] shrink-0 ${className}`}
    />
  );
}
