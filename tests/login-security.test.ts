import { beforeEach, describe, expect, it } from "vitest";
import {
  LoginThrottledError,
  assertLoginAllowed,
  loginAttemptKeys,
  recordFailedLogin,
  resetLoginFailures,
} from "@/lib/login-security";

const options = { maxAttempts: 3, windowMs: 1000, lockoutMs: 5000 };
const keys = loginAttemptKeys(" Registrar ", "203.0.113.10");

describe("login abuse controls", () => {
  beforeEach(() => resetLoginFailures());

  it("allows attempts below the configured ceiling", () => {
    recordFailedLogin(keys, 0, options);
    recordFailedLogin(keys, 10, options);
    expect(() => assertLoginAllowed(keys, 20, options)).not.toThrow();
  });

  it("locks the account and IP after repeated failures", () => {
    recordFailedLogin(keys, 0, options);
    recordFailedLogin(keys, 10, options);
    recordFailedLogin(keys, 20, options);

    expect(() => assertLoginAllowed(keys, 30, options)).toThrow(LoginThrottledError);
    try {
      assertLoginAllowed(keys, 30, options);
    } catch (error) {
      expect((error as LoginThrottledError).publicMessage).toMatch(/try again in/i);
    }
  });

  it("reopens the limit after the window and lockout have elapsed", () => {
    recordFailedLogin(keys, 0, options);
    recordFailedLogin(keys, 10, options);
    recordFailedLogin(keys, 20, options);

    expect(() => assertLoginAllowed(keys, 7000, options)).not.toThrow();
  });

  it("does not apply one identity's failures to an unrelated username and IP", () => {
    const otherKeys = loginAttemptKeys("different-user", "203.0.113.11");
    recordFailedLogin(keys, 0, options);
    recordFailedLogin(keys, 10, options);
    recordFailedLogin(keys, 20, options);

    expect(() => assertLoginAllowed(otherKeys, 30, options)).not.toThrow();
  });

  it("shares the username bucket across normalized usernames and source IPs", () => {
    const sameUserKeys = loginAttemptKeys("Registrar", "203.0.113.11");
    recordFailedLogin(keys, 0, options);
    recordFailedLogin(keys, 10, options);
    recordFailedLogin(keys, 20, options);

    expect(() => assertLoginAllowed(sameUserKeys, 30, options)).toThrow(LoginThrottledError);
  });
});
