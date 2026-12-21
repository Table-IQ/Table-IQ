"use client";

import { m } from "motion/react";

const STAGES = [
  { step: "01", title: "Native Rust Drivers", sub: "sqlx · tiberius · duckdb · mongodb · redis", accent: "border-cyan-400/40" },
  { step: "02", title: "Apache Arrow Batch", sub: "Zero-JSON columnar RecordBatch", accent: "border-sky-400/40" },
  { step: "03", title: "Raw Tauri IPC Bytes", sub: "Response::new(bytes) stream", accent: "border-cyan-300/40" },
  { step: "04", title: "Canvas Data Grid", sub: "Keyset-paged · 60 FPS scroll", accent: "border-emerald-400/40" },
];

export function ArrowPipeline() {
  return (
    <div className="mt-10 rounded-card border border-rule bg-paper-2 p-5 md:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs uppercase tracking-widest text-signal">Data Pipeline Architecture</p>
        <p className="font-mono text-xs text-muted">No Electron · No JVM · No base64 JSON tax</p>
      </div>
      <div className="grid gap-4 md:grid-cols-4">
        {STAGES.map((stage, i) => (
          <m.div
            key={stage.step}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.4, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
            className={`relative rounded-lg border ${stage.accent} bg-paper p-4`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-signal">{stage.step}</span>
              <m.span
                aria-hidden="true"
                className="inline-block size-2 rounded-full bg-signal"
                animate={{ opacity: [0.35, 1, 0.35], scale: [0.9, 1.15, 0.9] }}
                transition={{ duration: 2.2, repeat: Infinity, delay: i * 0.35, ease: "easeInOut" }}
              />
            </div>
            <h3 className="mt-3 text-base font-semibold text-ink">{stage.title}</h3>
            <p className="mt-1 font-mono text-xs text-muted">{stage.sub}</p>
          </m.div>
        ))}
      </div>
    </div>
  );
}
