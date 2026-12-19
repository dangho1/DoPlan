import assert from "node:assert/strict";
import { test } from "node:test";
import { authErrorKey } from "../lib/authErrors";

test("maps the sign-in server's English messages to our own texts", () => {
  assert.equal(authErrorKey("Invalid login credentials"), "auth.wrongLogin");
  assert.equal(authErrorKey("User already registered"), "auth.emailRegistered");
  assert.equal(
    authErrorKey("For security purposes, you can only request this after 42 seconds."),
    "auth.tooManyTries",
  );
  assert.equal(
    authErrorKey("New password should be different from the old password."),
    "auth.samePassword",
  );
  assert.equal(authErrorKey("Password should be at least 6 characters."), "auth.minCharacters");
  assert.equal(authErrorKey("Network request failed"), "common.checkConnection");
  assert.equal(authErrorKey("Database error saving new user"), "auth.somethingWrong");
});
