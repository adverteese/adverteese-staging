// Campaign Evidence Library: the documented advertising principles the
// Performance Strategist is allowed to draw on - and, just as importantly,
// the conditions under which each one does NOT apply.
//
// This mirrors the evidence library embedded in the n8n Performance
// Strategist. It is plain data, so adding a validated finding later (for
// example from real campaign results) is an edit to this list, not a change
// to any prompt. The strategist is told to use ONLY what is listed here.

export interface EvidencePrinciple {
  id: string;
  name: string;
  summary: string;
  doesNotApplyWhen: string;
}

export const ADVERTISING_EVIDENCE_LIBRARY: EvidencePrinciple[] = [
  {
    id: "pas",
    name: "Problem-Agitate-Solve (PAS)",
    summary:
      "Name a real customer problem, show its cost, then present the solution.",
    doesNotApplyWhen:
      "the business has no clearly statable customer problem (e.g. pure brand awareness with no pain point).",
  },
  {
    id: "specificity",
    name: "Specificity beats vagueness",
    summary:
      "A concrete number, named service, or named location outperforms a generic claim.",
    doesNotApplyWhen:
      "no specific fact is available in the evidence supplied. Never invent one to satisfy this principle.",
  },
  {
    id: "risk_reversal",
    name: "Risk reversal via a free first step",
    summary:
      "Offering a free consultation, survey, or trial lowers the barrier to first contact.",
    doesNotApplyWhen:
      "the client's brief does not already include such an offer. Never suggest inventing one.",
  },
  {
    id: "single_cta",
    name: "One clear call to action per ad",
    summary: "Mixing multiple asks reduces conversion.",
    doesNotApplyWhen: "never - this applies universally regardless of industry.",
  },
  {
    id: "trust_signal",
    name: "Genuine trust signal placement",
    summary:
      "A real, verifiable credential (certification, named review platform, years in business if stated) strengthens trust-led messaging.",
    doesNotApplyWhen:
      "no genuine trust signal exists for the specific service being advertised. Do not borrow a credential from an unrelated service line.",
  },
  {
    id: "truthful_urgency",
    name: "Urgency must be truthful",
    summary:
      "Scarcity or urgency only works when a real, time-bound reason exists (e.g. a stated promotion end date).",
    doesNotApplyWhen:
      "no actual date, deadline, or explicit time window is stated. A phrase like 'early registration discount' or 'limited time' with NO stated date does not meet this bar - treat it as a real, unquantified offer instead.",
  },
  {
    id: "local_relevance",
    name: "Local relevance",
    summary:
      "Naming the specific service area increases perceived relevance for location-based businesses.",
    doesNotApplyWhen:
      "the business has no physical or defined service area.",
  },
];

export function formatEvidenceLibraryForPrompt(): string {
  return ADVERTISING_EVIDENCE_LIBRARY.map((p, index) =>
    `${index + 1}. ${p.name}: ${p.summary} Does NOT apply when ${p.doesNotApplyWhen}`
  ).join("\n");
}

// Worked example from real testing of the n8n build: a certification from one
// service line was wrongly cited for a different service. Kept verbatim in
// spirit because a concrete counter-example works better than a rule alone.
export const TRUST_SIGNAL_MISAPPLICATION_EXAMPLE =
  `EXAMPLE - trust signal misapplication (this is exactly what NOT to do):
Website trust_signals: ["MCS Certified", "HIES Approved"] - these belong to a heat pump/renewable energy service line.
Campaign being advertised: cleaning services.
WRONG: citing "MCS Certified, HIES Approved" in applied_evidence for this cleaning campaign.
RIGHT: this goes in excluded_evidence, with reason: "No cleaning-specific trust signals found; existing certifications (MCS, HIES) belong to a different service line (heat pumps/renewables) and must not be cited here."`;
