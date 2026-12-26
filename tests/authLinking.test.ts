import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  isRecoveryType,
  isRecoveryUrl,
  isLinkCancelled,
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
      code: null,
      tokenHash: null,
      type: null,
    });
  });

  test("reads a PKCE code from the query string", () => {
    const parsed = parseAuthLink("doplan://auth/callback?code=pkce-abc");
    assert.equal(parsed.code, "pkce-abc");
    assert.equal(parsed.accessToken, null);
    assert.equal(parsed.refreshToken, null);
  });

  test("reads a token_hash and type from the query string", () => {
    const parsed = parseAuthLink(
      "doplan://auth/callback?token_hash=th-abc&type=signup",
    );
    assert.equal(parsed.tokenHash, "th-abc");
    assert.equal(parsed.type, "signup");
  });

  test("reads a PKCE code from a hash fragment", () => {
    const parsed = parseAuthLink("doplan://auth/callback#code=pkce-def");
    assert.equal(parsed.code, "pkce-def");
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

test("knows when the person said no on the provider's page", () => {
  assert.equal(isLinkCancelled("doplan://auth/callback?error=access_denied&error_code=x"), true);
  assert.equal(isLinkCancelled("doplan://auth/callback#error=access_denied"), true);
  assert.equal(isLinkCancelled("doplan://auth/callback#error=server_error"), false);
  assert.equal(isLinkCancelled("doplan://auth/callback#access_token=a&refresh_token=b"), false);
});
