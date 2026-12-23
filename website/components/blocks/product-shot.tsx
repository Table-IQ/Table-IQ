import { pub } from "@/lib/site";

// Interface previews. Dark/light variants follow the site theme (theme script flips the source).
// Each capture ships at three widths; static export has no image optimizer. Variants: 800w, 1200w, original.
export function ProductShot({
  name,
  alt,
  width,
  height,
  priority = false,
  sizes = "(min-width: 1024px) 60vw, 100vw",
  framed = true,
  className = "",
}: {
  name: string;
  alt: string;
  width: number;
  height: number;
  priority?: boolean;
  sizes?: string;
  framed?: boolean;
  className?: string;
}) {
  const set = (theme: string, ext: "webp" | "jpg") =>
    `${pub(`/img/${name}-${theme}-800.${ext}`)} 800w, ${pub(`/img/${name}-${theme}-1200.${ext}`)} 1200w, ${pub(`/img/${name}-${theme}.${ext}`)} ${width}w`;
  const frameClass = framed ? "rounded-card border border-rule" : "rounded-[6px]";
  return (
    <picture>
      <source type="image/webp" srcSet={set("dark", "webp")} sizes={sizes} data-theme-source="dark" media="all" suppressHydrationWarning />
      <source type="image/jpeg" srcSet={set("dark", "jpg")} sizes={sizes} data-theme-source="dark" media="all" suppressHydrationWarning />
      <source type="image/webp" srcSet={set("light", "webp")} sizes={sizes} />
      <img
        src={pub(`/img/${name}-light.jpg`)}
        srcSet={set("light", "jpg")}
        sizes={sizes}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? undefined : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding={priority ? undefined : "async"}
        className={`block h-auto w-full ${frameClass} ${className}`}
      />
    </picture>
  );
}
