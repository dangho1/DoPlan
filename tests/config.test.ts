import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFileSync(resolve(projectRoot, path), "utf8");

describe("configuration hygiene", () => {
  test("the Supabase client does not hard-code credentials", () => {
    const source = read("lib/supabase.ts");
    assert.doesNotMatch(source, /eyJhbGciOi/, "anon key must not be committed");
    assert.doesNotMatch(
      source,
      /https:\/\/[a-z0-9]+\.supabase\.co/,
      "project URL must not be committed",
    );
  });

  test(".env.example documents every EXPO_PUBLIC_ variable the app reads", () => {
    const example = read(".env.example");
    const envModule = read("lib/env.ts");
    const referenced = [
      ...envModule.matchAll(/process\.env\.(EXPO_PUBLIC_[A-Z0-9_]+)/g),
    ].map((match) => match[1]);

    assert.ok(referenced.length > 0);
    for (const name of referenced) {
      assert.match(example, new RegExp(`^${name}=`, "m"), `${name} is undocumented`);
    }
  });

  test("the app ships a test script alongside type-check and lint", () => {
    const pkg = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    for (const script of ["test", "type-check", "lint"]) {
      assert.ok(pkg.scripts[script], `missing npm script: ${script}`);
    }
  });
});
