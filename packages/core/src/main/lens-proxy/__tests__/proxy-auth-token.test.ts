/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { isValidProxyAuthToken } from "../proxy-auth-token";

describe("isValidProxyAuthToken", () => {
  const expected = "ffGUUQOIc/F2CYB+KMt+NgUAiwsfBWN5mUSfAd1pFTQ=";

  it("accepts the correct token", () => {
    expect(isValidProxyAuthToken(expected, expected)).toBe(true);
  });

  it("accepts the token after query-parameter percent-decoding", () => {
    // terminal-api.ts sends the token as an "auth" query parameter, where
    // URL-encoding produces "%2F", "%2B" and "%3D" for "/", "+" and "=".
    // The verify injectable decodes it via URL.searchParams before comparing.
    const encoded = encodeURIComponent(expected);

    expect(encoded).toBe("ffGUUQOIc%2FF2CYB%2BKMt%2BNgUAiwsfBWN5mUSfAd1pFTQ%3D");
    expect(isValidProxyAuthToken(expected, decodeURIComponent(encoded))).toBe(true);
  });

  it("rejects a wrong token of the same length", () => {
    expect(isValidProxyAuthToken(expected, expected.slice(0, -1) + "A")).toBe(false);
  });

  it("rejects missing or wrongly sized tokens", () => {
    expect(isValidProxyAuthToken(expected, undefined)).toBe(false);
    expect(isValidProxyAuthToken(expected, null)).toBe(false);
    expect(isValidProxyAuthToken(expected, "")).toBe(false);
    expect(isValidProxyAuthToken(expected, "short")).toBe(false);
  });

  it("rejects when the expected token is empty", () => {
    expect(isValidProxyAuthToken("", "")).toBe(false);
  });
});
