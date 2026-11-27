import { describe, expect, it } from "vitest";
import { normalizeJobUpdates } from "./utils";

describe("normalizeJobUpdates", () => {
  it("maps type to employment_type and removes unknown fields", () => {
    const result = normalizeJobUpdates({
      type: "contract",
      title: "Engineer",
      extra: "should be removed",
    });
    expect(result).toEqual({ employment_type: "contract", title: "Engineer" });
  });
});
