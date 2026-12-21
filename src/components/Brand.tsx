import markLight from "../assets/brand/gridbolt-mark-ink.svg";
import markDark from "../assets/brand/gridbolt-mark-white.svg";
import wordmarkLight from "../assets/brand/gridbolt-logo-horizontal-light.svg";
import wordmarkDark from "../assets/brand/gridbolt-logo-horizontal-dark.svg";

/** Gridbolt brand mark; the app theme selects the light or dark variant. */
export function BrandMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`gridbolt-brand ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <img className="brand-on-light" src={markLight} alt="" />
      <img className="brand-on-dark" src={markDark} alt="" />
    </span>
  );
}

/** Gridbolt horizontal lockup (interlocking grid-and-bolt mark + monochrome wordmark). */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`gridbolt-brand gridbolt-wordmark ${className}`}>
      <img className="brand-on-light" src={wordmarkLight} alt="Gridbolt" />
      <img className="brand-on-dark" src={wordmarkDark} alt="Gridbolt" />
    </span>
  );
}
