import { describe, expect, it } from "vitest";
import {
  analyzeInternalInvocation,
  ensureInternalCallHeaders,
  hasInternalCallHeader,
  INTERNAL_CALL_HEADER,
} from "./internal-call.ts";

describe("ensureInternalCallHeaders", () => {
  it("adds the internal call header when missing", () => {
    const headers = ensureInternalCallHeaders({
      Authorization: "Bearer token",
    });
    expect(headers).toEqual({
      Authorization: "Bearer token",
      [INTERNAL_CALL_HEADER]: "true",
    });
  });

  it("creates a new headers object when undefined is provided", () => {
    const headers = ensureInternalCallHeaders();
    expect(headers).toEqual({ [INTERNAL_CALL_HEADER]: "true" });
  });

  it("normalizes existing truthy header casing", () => {
    const headers = ensureInternalCallHeaders({
      [INTERNAL_CALL_HEADER]: "TRUE",
    });
    expect(headers).toEqual({ [INTERNAL_CALL_HEADER]: "true" });
  });

  it("overrides non-true values to enforce internal flag", () => {
    const headers = ensureInternalCallHeaders({
      [INTERNAL_CALL_HEADER]: "false",
    });
    expect(headers).toEqual({ [INTERNAL_CALL_HEADER]: "true" });
  });
});

describe("hasInternalCallHeader", () => {
  it("detects the header on plain records case-insensitively", () => {
    expect(hasInternalCallHeader({ "X-Internal-Call": "TRUE" })).toBe(true);
  });

  it("detects the header on Headers objects", () => {
    const headers = new Headers();
    headers.set(INTERNAL_CALL_HEADER, "true");
    expect(hasInternalCallHeader(headers)).toBe(true);
  });

  it("returns false when not present or falsy", () => {
    expect(hasInternalCallHeader(undefined)).toBe(false);
    expect(hasInternalCallHeader({})).toBe(false);
    expect(hasInternalCallHeader({ [INTERNAL_CALL_HEADER]: "false" })).toBe(
      false,
    );
  });
});

describe("analyzeInternalInvocation", () => {
  const serviceRoleKey = "service-role-key";

  it("flags trusted internal requests when header and token match", () => {
    const headers = new Headers();
    headers.set(INTERNAL_CALL_HEADER, "true");

    const result = analyzeInternalInvocation({
      headers,
      token: serviceRoleKey,
      serviceRoleKey,
    });

    expect(result).toEqual({
      isMarkedInternal: true,
      isServiceRoleToken: true,
      isTrustedInternal: true,
    });
  });

  it("marks service role tokens without the header as untrusted", () => {
    const result = analyzeInternalInvocation({
      headers: {},
      token: serviceRoleKey,
      serviceRoleKey,
    });

    expect(result).toEqual({
      isMarkedInternal: false,
      isServiceRoleToken: true,
      isTrustedInternal: false,
    });
  });

  it("marks header-only requests without service role as untrusted", () => {
    const headers = { [INTERNAL_CALL_HEADER]: "true" };
    const result = analyzeInternalInvocation({
      headers,
      token: "user-token",
      serviceRoleKey,
    });

    expect(result).toEqual({
      isMarkedInternal: true,
      isServiceRoleToken: false,
      isTrustedInternal: false,
    });
  });
});
