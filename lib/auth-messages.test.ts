import assert from "node:assert/strict";
import test from "node:test";
import { AUTH_MESSAGES, friendlyAuthError, newPasswordError } from "./auth-messages";

test("password sign-in errors stay friendly", () => {
  assert.equal(friendlyAuthError({ code: "invalid_credentials", message: "Invalid login credentials" }), AUTH_MESSAGES.wrongPassword);
  assert.equal(friendlyAuthError({ message: "Invalid email or password" }), AUTH_MESSAGES.wrongPassword);
  assert.equal(friendlyAuthError({ code: "email_not_confirmed", message: "Email not confirmed" }), AUTH_MESSAGES.unconfirmed);
  assert.equal(friendlyAuthError({ status: 429, message: "Request rate limit reached" }), AUTH_MESSAGES.rateLimited);
  assert.equal(
    friendlyAuthError({ message: "For security purposes, you can only request this after 60 seconds." }),
    AUTH_MESSAGES.rateLimited,
  );
  assert.equal(friendlyAuthError({ message: "User already registered" }), AUTH_MESSAGES.alreadyRegistered);
  assert.equal(friendlyAuthError({ message: "something unexpected" }), AUTH_MESSAGES.generic);
});

test("new passwords must be at least 8 characters", () => {
  assert.equal(newPasswordError("short"), AUTH_MESSAGES.shortPassword);
  assert.equal(newPasswordError("1234567"), AUTH_MESSAGES.shortPassword);
  assert.equal(newPasswordError("12345678"), null);
});
