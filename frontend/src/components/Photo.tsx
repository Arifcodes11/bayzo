import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AreaArt } from './ui';

/**
 * Photorealistic image layered over the existing SVG art. If the photo
 * is missing/fails, the img hides itself and the SVG shows through —
 * the layout is identical either way. Parent must be position:relative
 * (or use className="photo-fill" inside a sized, overflow-hidden box).
 */
export function Photo({
  src,
  alt,
  area = 'MG Road',
  seed = 0,
  badge,
  eager = false,
  className = '',
}: {
  src: string;
  alt: string;
  area?: string;
  seed?: number;
  badge?: ReactNode;
  eager?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);

  return (
    <span className={`photo ${className}`} aria-hidden={alt ? undefined : true}>
      <span className="photo-art" aria-hidden="true">
        <AreaArt area={area} seed={seed} />
      </span>
      {!failed && (
        <img
          className={`photo-img${loaded ? ' is-loaded' : ''}`}
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      <span className="photo-shade" aria-hidden="true" />
      {badge}
    </span>
  );
}
