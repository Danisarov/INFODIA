import React, { useEffect, useState } from 'react';

const ROTATING_IMAGES = [
  'https://danisarov.github.io/fondo-rotativo/img/fondo1.JPG',
  'https://danisarov.github.io/fondo-rotativo/img/fondo2.JPG',
  'https://danisarov.github.io/fondo-rotativo/img/fondo3.JPG',
  'https://danisarov.github.io/fondo-rotativo/img/fondo4.JPG',
  'https://danisarov.github.io/fondo-rotativo/img/fondo5.JPG',
];

const INTERVAL_MS = 10000;

interface RotatingBackgroundProps {
  variant?: 'hero' | 'ambient';
}

export const RotatingBackground: React.FC<RotatingBackgroundProps> = ({
  variant = 'hero',
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (ROTATING_IMAGES.length <= 1) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % ROTATING_IMAGES.length);
    }, INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, []);

  const overlayClass =
    variant === 'hero'
      ? 'bg-gradient-to-b from-[#071426]/65 via-[#071426]/50 to-[#071426]/80'
      : 'bg-[#071426]/85';

  return (
    <div
      className="no-print fixed inset-0 z-0 overflow-hidden bg-[#071426] pointer-events-none select-none"
      aria-hidden="true"
    >
      {ROTATING_IMAGES.map((src, idx) => {
        if (failedIndices[idx]) return null;
        const isActive = idx === activeIndex;
        return (
          <img
            key={src}
            src={src}
            alt=""
            loading={idx === 0 ? 'eager' : 'lazy'}
            decoding="async"
            onError={() => {
              setFailedIndices((prev) => ({ ...prev, [idx]: true }));
            }}
            className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-1000 ease-in-out motion-reduce:transition-none ${
              isActive ? 'opacity-100' : 'opacity-0'
            }`}
          />
        );
      })}
      <div className={`absolute inset-0 ${overlayClass}`} />
    </div>
  );
};
