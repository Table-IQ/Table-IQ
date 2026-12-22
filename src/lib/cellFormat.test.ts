import { describe, expect, it } from "vitest";
import { inspectTimestamp, inspectUuid, jsonPreviewMeta, looksLikeMarkdown, parseSafeMarkdown } from "./cellFormat";

describe("inspectUuid", () => {
  it("parses v4 and v7 UUIDs including embedded v7 timestamp", () => {
    expect(inspectUuid("550e8400-e29b-41d4-a716-446655440000")).toMatchObject({
      version: 4,
      label: "v4 random",
      variant: "RFC 4122",
      embeddedIso: null,
    });
    const v7 = inspectUuid("018f6b1c-8c80-7abc-8def-1234567890ab");
    expect(v7?.version).toBe(7);
    expect(v7?.label).toBe("v7 time-ordered");
    expect(v7?.variant).toBe("RFC 4122");
    expect(v7?.embeddedIso).toMatch(/^2024-/);
    expect(inspectUuid("not-a-uuid")).toBeNull();
  });
});

describe("inspectTimestamp", () => {
  it("formats relative past and future ISO timestamps", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(inspectTimestamp("2026-12-22T11:55:00Z", "timestamptz", now)?.relative).toBe("5m ago");
    expect(inspectTimestamp("2026-12-22T16:00:00Z", "timestamptz", now)?.relative).toBe("in 4h");
    expect(inspectTimestamp("2026-12-20 12:00:00", "timestamp", now)?.relative).toBe("2d ago");
    expect(inspectTimestamp("2026-12-20 12:00:00", "text", now)).toBeNull();
  });
});

describe("jsonPreviewMeta", () => {
  it("counts top-level keys and array items", () => {
    expect(jsonPreviewMeta('{\n  "a": 1,\n  "b": 2\n}')).toEqual({ lines: 4, summary: "{ 2 keys }" });
    expect(jsonPreviewMeta('[\n  1,\n  2,\n  3\n]')).toEqual({ lines: 5, summary: "[ 3 items ]" });
  });
});

describe("markdown helpers", () => {
  it("detects multi-line markdown and parses safe blocks without raw HTML", () => {
    const md = "# Notes\n- **First** item\n- `code` item\n\n```sql\nSELECT 1;\n```";
    expect(looksLikeMarkdown(md)).toBe(true);
    expect(looksLikeMarkdown("Plain single line")).toBe(false);
    const blocks = parseSafeMarkdown(md);
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "ul", "code"]);
    expect(blocks[0]).toMatchObject({ kind: "heading", level: 1 });
    expect(blocks[2]).toMatchObject({ kind: "code", text: "SELECT 1;" });
  });
});
