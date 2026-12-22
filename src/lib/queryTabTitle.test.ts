import { describe, expect, it } from "vitest";
import { isDefaultQueryTitle, titleFromPrompt, titleFromSql } from "./queryTabTitle";

describe("isDefaultQueryTitle", () => {
  it("matches generated Query N titles only", () => {
    expect(isDefaultQueryTitle("Query 1")).toBe(true);
    expect(isDefaultQueryTitle("Query 42")).toBe(true);
    expect(isDefaultQueryTitle("Recent orders")).toBe(false);
    expect(isDefaultQueryTitle("Query draft")).toBe(false);
  });
});

describe("titleFromPrompt", () => {
  it("strips filler and clamps cleanly to 28 chars", () => {
    expect(titleFromPrompt("show me top 10 orders")).toBe("Top 10 orders");
    expect(titleFromPrompt("Please write a SQL query to find unpaid invoices?")).toBe("Find unpaid invoices");
    const long = titleFromPrompt("list every customer who placed an international order last quarter");
    expect(long).not.toBeNull();
    expect(long!.length).toBeLessThanOrEqual(28);
    expect(long!.endsWith("…")).toBe(true);
  });

  it("returns null for empty prompts", () => {
    expect(titleFromPrompt("   ")).toBeNull();
  });
});

describe("titleFromSql", () => {
  it("ignores blank and starter SELECT 1;", () => {
    expect(titleFromSql("")).toBeNull();
    expect(titleFromSql("SELECT 1;")).toBeNull();
    expect(titleFromSql("-- comment\nSELECT 1;")).toBeNull();
  });

  it("extracts verb and leaf object name", () => {
    expect(titleFromSql("SELECT * FROM public.orders LIMIT 10;")).toBe("SELECT orders");
    expect(titleFromSql("SELECT count(*) FROM \"public\".\"customers\";")).toBe("COUNT customers");
    expect(titleFromSql("INSERT INTO users (name) VALUES ('a');")).toBe("INSERT users");
    expect(titleFromSql("UPDATE `shop`.`orders` SET status = 'paid';")).toBe("UPDATE orders");
    expect(titleFromSql("DELETE FROM sessions WHERE expired = true;")).toBe("DELETE sessions");
    expect(titleFromSql("CREATE TEMP TABLE temp_sales AS SELECT 1;")).toBe("CREATE temp_sales");
    expect(titleFromSql("EXPLAIN SELECT * FROM orders;")).toBe("EXPLAIN orders");
  });
});
