import { describe, expect, it } from "vitest";
import {
  clearSessionCookie,
  parseCookies,
  readSessionCookie,
  serializeSessionCookie,
  sessionCookieName,
} from "./cookies.js";

describe("session cookies", () => {
  it("reads the default and custom cookie names", () => {
    expect(parseCookies("a=1; vif_session=token-1; b=2")).toMatchObject({
      a: "1",
      vif_session: "token-1",
      b: "2",
    });
    expect(readSessionCookie("vif_session=abc")).toBe("abc");
    expect(readSessionCookie("vif_custom=xyz", "vif_custom")).toBe("xyz");
    expect(readSessionCookie("vif_session=abc", "vif_custom")).toBeUndefined();
    expect(readSessionCookie(undefined)).toBeUndefined();
  });

  it("serializes secure/domain attributes and clears the same cookie", () => {
    expect(sessionCookieName).toBe("vif_session");
    expect(serializeSessionCookie("tok", 3600, true)).toBe(
      "vif_session=tok; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600; Secure",
    );
    expect(
      serializeSessionCookie("tok", 3600, {
        name: "vif_custom",
        domain: ".example.test",
        secure: true,
      }),
    ).toBe(
      "vif_custom=tok; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600; Domain=.example.test; Secure",
    );
    expect(clearSessionCookie({ name: "vif_custom", domain: ".example.test", secure: true })).toBe(
      "vif_custom=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Domain=.example.test; Secure",
    );
  });
});
