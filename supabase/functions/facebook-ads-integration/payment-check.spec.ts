import { describe, expect, it, vi } from "vitest";
import { checkFacebookPaymentMethod } from "./payment-check.ts";

describe("checkFacebookPaymentMethod", () => {
  const accessToken = "token";
  const adAccountId = "123";

  it("returns verified when funding source details exist", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ funding_source_details: { id: "abc" } }),
          { status: 200 },
        ),
      );

    const result = await checkFacebookPaymentMethod(accessToken, adAccountId, {
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({
      status: "verified",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns inconclusive when funding source details are empty", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ funding_source_details: {} }), {
        status: 200,
      }),
    );

    const result = await checkFacebookPaymentMethod(accessToken, adAccountId, {
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({
      status: "skipped",
      reason:
        "Facebook did not return billing details for this ad account. Continuing with campaign creation; verify payment setup in Business Manager.",
    });
  });

  it("confirms missing payment when explicit flags are false", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            funding_source_details: { has_payment_method: false },
          }),
          { status: 200 },
        ),
      );

    const result = await checkFacebookPaymentMethod(accessToken, adAccountId, {
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({
      status: "verified_missing_payment_method",
      reason:
        "Facebook ad account has no funding source configured. Campaign creation will be blocked until billing is added.",
    });
  });

  it("skips verification when permissions prevent access", async () => {
    const errorPayload = {
      error: {
        code: 100,
        error_subcode: 33,
        message: "Tried accessing nonexisting field (funding_source_details)",
      },
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(errorPayload), { status: 400 }),
      );

    const result = await checkFacebookPaymentMethod(accessToken, adAccountId, {
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({
      status: "skipped",
      reason:
        "Facebook payment method verification skipped because billing details are not accessible with the provided token.",
    });
  });

  it("throws on invalid access tokens", async () => {
    const errorPayload = {
      error: { code: 190, message: "Invalid OAuth access token." },
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(errorPayload), { status: 401 }),
      );

    await expect(
      checkFacebookPaymentMethod(accessToken, adAccountId, {
        fetchImpl: fetchMock,
      }),
    ).rejects.toThrow(
      "Payment method check failed (401): Invalid OAuth access token.",
    );
  });
});
