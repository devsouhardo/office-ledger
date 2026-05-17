interface HeroImageProps {
  src: string;
  alt: string;
}

export function HeroImage({ src, alt }: HeroImageProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-hidden">
      <img src={src} alt={alt} className="h-full w-full object-cover opacity-95" />
    </div>
  );
}
