import assert from "node:assert/strict";
import test from "node:test";
import { emailAllowed, signInDomainError } from "./config";

function withDomains(value: string | undefined, run: () => void) {
  const previous = process.env.ALLOWED_EMAIL_DOMAIN;
  if (value === undefined) delete process.env.ALLOWED_EMAIL_DOMAIN;
  else process.env.ALLOWED_EMAIL_DOMAIN = value;
  try {
    run();
  } finally {
    if (previous === undefined) delete process.env.ALLOWED_EMAIL_DOMAIN;
    else process.env.ALLOWED_EMAIL_DOMAIN = previous;
  }
}

test("a comma-separated ALLOWED_EMAIL_DOMAIN allows each listed domain", () => {
  withDomains(undefined, () => {
    assert.equal(emailAllowed("ada@gmail.com"), true);
    assert.equal(emailAllowed(null), true);
  });
  withDomains("  ,  ", () => {
    assert.equal(emailAllowed("ada@gmail.com"), true);
  });
  withDomains("amperelasvegas.com, ampereelectricnv.com", () => {
    assert.equal(emailAllowed("ada@amperelasvegas.com"), true);
    assert.equal(emailAllowed("Ada@AmpereElectricNV.com"), true);
    assert.equal(emailAllowed("ada@gmail.com"), false);
    assert.equal(emailAllowed("not-an-email"), false);
    assert.equal(emailAllowed(undefined), false);
    assert.equal(
      signInDomainError(["amperelasvegas.com", "ampereelectricnv.com"]),
      "Use an email at amperelasvegas.com or ampereelectricnv.com to sign in.",
    );
  });
  withDomains(" AMPERELASVEGAS.COM ", () => {
    assert.equal(emailAllowed("ada@amperelasvegas.com"), true);
    assert.equal(emailAllowed("ada@ampereelectricnv.com"), false);
  });
});
