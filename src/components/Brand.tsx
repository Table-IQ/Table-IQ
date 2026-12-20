import markLight from "../assets/brand/sqlward-mark-ink.svg";
import markDark from "../assets/brand/sqlward-mark-white.svg";
import wordmarkLight from "../assets/brand/sqlward-logo-horizontal-light.svg";
import wordmarkDark from "../assets/brand/sqlward-logo-horizontal-dark.svg";

/** Keyed Ward brand mark; the app theme selects the light or dark variant. */
export function BrandMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`sqlward-brand ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <img className="brand-on-light" src={markLight} alt="" />
      <img className="brand-on-dark" src={markDark} alt="" />
    </span>
  );
}

/** Sqlward horizontal lockup (Keyed Ward mark + monochrome wordmark). */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`sqlward-brand sqlward-wordmark ${className}`}>
      <img className="brand-on-light" src={wordmarkLight} alt="Sqlward" />
      <img className="brand-on-dark" src={wordmarkDark} alt="Sqlward" />
    </span>
  );
}
