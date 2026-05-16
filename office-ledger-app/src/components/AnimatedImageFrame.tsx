'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';

interface AnimatedImageFrameProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  src: string;
  alt: string;
  imageName?: string;
}

export function AnimatedImageFrame({
  src,
  alt,
  imageName = 'image',
  ...motionProps
}: AnimatedImageFrameProps) {
  const [isHovered, setIsHovered] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setTimeout(() => {
              entry.target.classList.add('anim-fade-left');
            }, 150);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15 }
    );

    observer.observe(containerRef.current);

    return () => observer.disconnect();
  }, []);

  const transforms = {
    stack: isHovered
      ? 'rotateY(-6deg) rotateX(1.2deg) translateZ(0)'
      : 'rotateY(-8deg) rotateX(3.8deg) translateZ(0)',
    background: isHovered
      ? 'translate3d(0px, 0px, -64px) rotateY(0deg) rotateX(0deg) scale(1)'
      : 'translate3d(30px, 0px, -150px) rotateY(-17deg) rotateX(8deg) scale(0.93)',
    frame: isHovered
      ? 'translate3d(0px, 0px, 0px) rotateY(0deg) rotateX(0deg) scale(1)'
      : 'translate3d(-14px, 0px, 0px) rotateY(-11deg) rotateX(5deg) scale(1)',
    image: isHovered
      ? 'translate3d(0, 0, 34px) scale(1) rotateY(0deg)'
      : 'translate3d(0, 0, 10px) scale(1) rotateY(0deg)',
  };

  return (
    <motion.div
      {...motionProps}
      ref={containerRef}
      data-image-name={imageName}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="anim-fade-left relative flex justify-center"
      style={{
        transformStyle: 'preserve-3d',
        perspective: '1200px',
      }}
    >
      <div
        className="relative mt-4 w-[220px] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform sm:w-[280px] md:w-[360px] lg:w-[468px]"
        style={{
          transform: transforms.stack,
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Background Card */}
        <div
          className="pointer-events-none absolute inset-0 rounded-xl bg-teal-700 opacity-95 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          style={{
            transform: transforms.background,
          }}
        ></div>

        {/* Dashed Border Frame */}
        <div
          className={`relative z-10 w-full overflow-hidden rounded-2xl border-2 border-dashed transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
            isHovered
              ? 'border-[#10c6a8]/60 shadow-2xl shadow-[#10c6a8]/35'
              : 'border-slate-300/30 shadow-lg shadow-slate-400/20'
          }`}
          style={{
            transform: transforms.frame,
            transformStyle: 'preserve-3d',
          }}
        >
          {/* Inner Border */}
          <div
            className={`pointer-events-none absolute inset-2 rounded-xl border border-dashed transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isHovered
                ? 'border-[#10c6a8]/40 opacity-100'
                : 'border-transparent opacity-0'
            }`}
            style={{
              transform: isHovered ? 'translateZ(28px)' : 'translateZ(6px)',
            }}
          ></div>

          {/* Gradient Overlay */}
          <div
            className={`pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-tr from-[#10c6a8]/20 via-transparent to-transparent transition-opacity duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isHovered ? 'opacity-80' : 'opacity-0'
            }`}
          ></div>

          {/* Image */}
          <img
            src={src}
            alt={alt}
            className="block h-auto w-full rounded-2xl object-contain object-center transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
            style={{
              transform: transforms.image,
            }}
          />
        </div>
      </div>
    </motion.div>
  );
}
