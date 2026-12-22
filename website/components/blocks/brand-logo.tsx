import { pub } from "@/lib/site";

export function BrandLogo() {
  return (
    <picture>
      <source srcSet={pub("/img/brand/gridbolt-logo-horizontal-dark.svg")} data-theme-source="dark" media="all" suppressHydrationWarning />
      <img src={pub("/img/brand/gridbolt-logo-horizontal-light.svg")} alt="Gridbolt" width={148} height={30} />
    </picture>
  );
}
