import { describe, expect, it, vi } from "vitest";
import { confirmReviewedProposal } from "../../src/jarvis/proposalClient";

const reviewed = { id: "proposal-1", revision: 2, hash: "a".repeat(64), status: "awaiting_confirmation" as const };

describe("Jarvis proposal confirmation", () => {
  it("never applies a proposal whose revision changed after review", async () => {
    const request = vi.fn().mockResolvedValue({ ...reviewed, revision: 3 });
    const approve = vi.fn(() => true);
    await expect(confirmReviewedProposal(reviewed, approve, request)).rejects.toThrow("cambiata");
    expect(approve).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("uses the reviewed revision and hash only after explicit approval", async () => {
    const request = vi.fn().mockResolvedValueOnce(reviewed).mockResolvedValueOnce({});
    expect(await confirmReviewedProposal(reviewed, () => true, request)).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
    const [path, init] = request.mock.calls[1] as [string, RequestInit];
    expect(path).toBe("/ai/proposals/proposal-1/confirm");
    expect(JSON.parse(String(init.body))).toMatchObject({ revision: 2, hash: reviewed.hash });
  });

  it("leaves the proposal untouched when approval is cancelled", async () => {
    const request = vi.fn().mockResolvedValue(reviewed);
    expect(await confirmReviewedProposal(reviewed, () => false, request)).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("sends the partial selection of a strategic proposal only when given, and never without approval", async () => {
    const request = vi.fn().mockResolvedValueOnce(reviewed).mockResolvedValueOnce({});
    expect(await confirmReviewedProposal(reviewed, () => true, request, [0, 2])).toBe(true);
    const [, init] = request.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ revision: 2, hash: reviewed.hash, selected: [0, 2] });
    const full = vi.fn().mockResolvedValueOnce(reviewed).mockResolvedValueOnce({});
    await confirmReviewedProposal(reviewed, () => true, full);
    expect(JSON.parse(String((full.mock.calls[1] as [string, RequestInit])[1].body))).not.toHaveProperty("selected");
  });
});
