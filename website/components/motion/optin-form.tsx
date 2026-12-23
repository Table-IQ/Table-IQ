"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { GITHUB, OPTIN } from "@/lib/site";

export function OptinForm() {
  const [status, setStatus] = useState<"idle" | "busy" | "ok" | "error">("idle");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    if (String(data.get("company_website") || "").trim() !== "") {
      setStatus("ok");
      form.reset();
      return;
    }

    setStatus("busy");
    try {
      if (OPTIN.provider === "buttondown") {
        await fetch(OPTIN.endpoint, { method: "POST", body: data, mode: "no-cors" });
      } else if (OPTIN.provider === "supabase" || OPTIN.provider === "cloudflare") {
        const res = await fetch(OPTIN.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            email: String(data.get("email") || "").trim(),
            tags: data.getAll("tag").map(String),
            company_website: String(data.get("company_website") || ""),
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else {
        const res = await fetch(OPTIN.endpoint, {
          method: "POST",
          body: data,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }
      setStatus("ok");
      form.reset();
    } catch {
      setStatus("error");
    }
  }

  return (
    <form
      method="post"
      action={OPTIN.endpoint}
      onSubmit={onSubmit}
      className="rounded-card border border-rule bg-paper p-6 lg:col-span-7"
    >
      <label htmlFor="optin-email" className="text-sm font-medium text-ink">
        Work email
      </label>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <input
          id="optin-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="you@company.com"
          className="min-h-11 w-full rounded-md border border-rule bg-paper-2 px-3 text-base text-ink placeholder:text-muted user-invalid:border-danger focus-visible:outline-2 focus-visible:outline-signal max-sm:min-h-12"
        />
        <button
          type="submit"
          disabled={status === "busy"}
          aria-busy={status === "busy"}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md bg-ink px-5 text-base font-semibold text-paper transition-colors hover:bg-accent hover:text-accent-ink disabled:opacity-60 max-sm:min-h-12"
        >
          {status === "busy" ? "Subscribing…" : "Subscribe"}
        </button>
      </div>
      <label className="mt-4 flex items-start gap-3 text-sm text-ink-2">
        <input
          type="checkbox"
          name="tag"
          value="team-mcp-governance"
          className="mt-0.5 size-4 shrink-0 accent-[var(--signal)]"
        />
        <span>
          <strong className="font-medium text-ink">Also request Team MCP Governance early access</strong>: shared allowlists, approval policies, and audit export for teams.
        </span>
      </label>
      <input
        type="text"
        name="company_website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="sr-only"
      />
      <p aria-live="polite" className="mt-4 min-h-5 text-sm">
        {status === "ok" ? (
          <span className="text-ok">
            {OPTIN.provider === "buttondown"
              ? "Check your inbox to confirm your address."
              : "Subscribed. You'll hear from us on the next release."}
          </span>
        ) : status === "error" ? (
          <span className="text-danger">
            That did not go through. Try again, or{" "}
            <a href={`${GITHUB}/subscription`} className="underline underline-offset-4">
              watch releases on GitHub
            </a>.
          </span>
        ) : null}
      </p>
      <p className="mt-2 text-xs text-muted">
        Unsubscribe in one click. We never sell or share addresses.{" "}
        <Link href="/privacy" className="underline decoration-rule underline-offset-4 hover:text-ink">
          Privacy
        </Link>
      </p>
    </form>
  );
}
