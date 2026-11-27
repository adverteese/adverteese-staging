export interface CreativeScoreInputs {
  hookStrength: number; // 0-1
  valueClarity: number; // 0-1
  visualContrast: number; // 0-1
  ctaVisibility: number; // 0-1
  claimRisk: number; // 0-1 (1 = high risk)
  policyRisk: number; // 0-1 (1 = high risk)
  readingEase: number; // 0-100
}

export interface CreativeScoreResult {
  score: number; // 0-100
  breakdown: Record<string, number>; // contribution per factor (0-100)
}

const WEIGHTS = {
  hookStrength: 0.2,
  valueClarity: 0.2,
  visualContrast: 0.15,
  ctaVisibility: 0.15,
  readingEase: 0.15,
  claimRisk: 0.075,
  policyRisk: 0.075,
} as const;

function clamp(value: number, min = 0, max = 1) {
  return Math.min(Math.max(value, min), max);
}

export function computeCreativeScore(inputs: CreativeScoreInputs): CreativeScoreResult {
  const normalized = {
    hookStrength: clamp(inputs.hookStrength),
    valueClarity: clamp(inputs.valueClarity),
    visualContrast: clamp(inputs.visualContrast),
    ctaVisibility: clamp(inputs.ctaVisibility),
    claimRisk: clamp(inputs.claimRisk),
    policyRisk: clamp(inputs.policyRisk),
    readingEase: clamp(inputs.readingEase / 100),
  };

  const breakdown: Record<string, number> = {};
  let total = 0;

  (Object.keys(WEIGHTS) as Array<keyof typeof WEIGHTS>).forEach((key) => {
    let contribution: number;
    if (key === 'claimRisk' || key === 'policyRisk') {
      contribution = WEIGHTS[key] * (1 - normalized[key]);
    } else {
      contribution = WEIGHTS[key] * normalized[key];
    }
    breakdown[key] = contribution * 100;
    total += contribution;
  });

  return {
    score: Math.round(clamp(total) * 100),
    breakdown,
  };
}

/**
 * Calculate a basic Flesch reading-ease score (0-100)
 * This is an approximation suitable for short ad copy.
 */
export function calculateReadingEase(text: string): number {
  const sentences = text.split(/[.!?]+/).filter(Boolean).length || 1;
  const words = text.trim().split(/\s+/).filter(Boolean).length || 1;
  const syllables = text.toLowerCase().match(/[aeiouy]+/g)?.length || 1;

  const score = 206.835 - 1.015 * (words / sentences) - 84.6 * (syllables / words);
  return clamp(score, 0, 100);
}

export default computeCreativeScore;
