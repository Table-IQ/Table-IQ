export function BrandLogo() {
  return (
    <picture>
      <source srcSet="/img/brand/sqlward-logo-horizontal-dark.svg" data-theme-source="dark" media="all" suppressHydrationWarning />
      <img src="/img/brand/sqlward-logo-horizontal-light.svg" alt="Sqlward" width={148} height={30} />
    </picture>
  );
}
