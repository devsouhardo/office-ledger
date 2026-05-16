'use client';

import Image from 'next/image';
import { useState, useEffect } from 'react';

interface HeroImageProps {
  src: string;
  alt: string;
}

export function HeroImage({ src, alt }: HeroImageProps) {
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      setScrollY(window.scrollY);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Parallax effect: image moves slower than scroll
  const parallaxTransform = `translateY(${scrollY * 0.5}px)`;

  return (
    <div className="absolute inset-0 w-full h-full overflow-hidden" style={{ zIndex: -1 }}>
      <div
        style={{
          transform: parallaxTransform,
          transition: 'transform 0.1s ease-out',
          width: '100%',
          height: '100%',
        }}
      >
        <img
          src={src}
          alt={alt}
          className="w-full h-full object-cover"
        />
      </div>
    </div>
  );
}
