import { describe, expect, it } from "vitest";
import { isDuplicateConn, parseEnvConnections } from "./envImport";

describe("envImport", () => {
  it("extracts database URLs from .env while separating passwords from config", () => {
    const env = [
      "# comment",
      "NODE_ENV=development",
      'DATABASE_URL="postgres://admin:supersecret@db.local:5432/app"',
      "export REDIS_URL=redis://127.0.0.1:6379/2",
      "PROD_MONGO_URI='mongodb://u:p@mongo.example:27017/shop'",
      "API_BASE=https://api.example.com/v1",
    ].join("\n");

    const found = parseEnvConnections(env);
    expect(found).toHaveLength(3);
    expect(found[0].sourceKey).toBe("DATABASE_URL");
    expect(found[0].config.name).toBe("Database");
    expect(found[0].config.engine).toBe("postgres");
    expect(found[0].password).toBe("supersecret");
    expect(JSON.stringify(found[0].config)).not.toContain("supersecret");

    expect(found[1].config.engine).toBe("redis");
    expect(found[1].config.database).toBe("2");

    expect(found[2].config.engine).toBe("mongodb");
    expect(found[2].config.env).toBe("production");
  });

  it("detects duplicates by engine, host, port, and database", () => {
    const [first] = parseEnvConnections("DATABASE_URL=postgres://u:p@LocalHost:5432/app");
    expect(
      isDuplicateConn(first.config, [
        { ...first.config, id: "other", host: "localhost" },
      ]),
    ).toBe(true);
    expect(
      isDuplicateConn(first.config, [
        { ...first.config, id: "other", database: "otherdb" },
      ]),
    ).toBe(false);
  });
});
