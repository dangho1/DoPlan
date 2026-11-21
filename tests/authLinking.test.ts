import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  isRecoveryType,
  isRecoveryUrl,
  parseAuthLink,
} from "../lib/authLinking";

describe("parseAuthLink", () => {
  test("reads tokens from a hash fragment", () => {
    const parsed = parseAuthLink(
      "doplan://auth/callback#access_token=abc&refresh_token=def&type=Recovery",
    );
    assert.equal(parsed.accessToken, "abc");
    assert.equal(parsed.refreshToken, "def");
    assert.equal(parsed.type, "recovery");
  });

  test("reads tokens from a query string", () => {
    const parsed = parseAuthLink(
      "doplan://auth/callback?access_token=abc&refresh_token=def&type=recovery",
    );
    assert.equal(parsed.accessToken, "abc");
    assert.equal(parsed.refreshToken, "def");
    assert.equal(parsed.type, "recovery");
  });

  test("returns nulls for an unrelated link", () => {
    const parsed = parseAuthLink("doplan://child/123");
    assert.deepEqual(parsed, {
      accessToken: null,
      refreshToken: null,
      type: null,
    });
  });
});

describe("recovery detection", () => {
  test("recognises both recovery spellings", () => {
    assert.equal(isRecoveryType("recovery"), true);
    assert.equal(isRecoveryType("password_recovery"), true);
    assert.equal(isRecoveryType("signup"), false);
  });

  test("detects recovery URLs regardless of case", () => {
    assert.equal(isRecoveryUrl("doplan://auth/callback?type=recovery"), true);
    assert.equal(isRecoveryUrl("DOPLAN://AUTH/CALLBACK?TYPE=RECOVERY"), true);
    assert.equal(isRecoveryUrl("doplan://auth/callback?type=signup"), false);
  });
});
