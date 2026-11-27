/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type AICreditSummary = any;
type CampaignObjective = any;
type CreditBreakdown = {
  chargedTotal: number;
  events: Array<{
    id: string;
    status: string;
    description: string;
    amount: number;
  }>;
};
type SetStateAction<T> = T | ((prevState: T) => T);
type Dispatch<T> = (value: T) => void;

export interface CampaignSettingsPanelProps {
  aiCredits: AICreditSummary | null;
  aiCreditsLoading: boolean;
  aiCreditsError: string | null;
  bundleCost: number;
  formatCreditValue: (value: number) => string;
  lastCreditBreakdown: CreditBreakdown | null;
  lastAICreditError: string | null;
  basePrice: number;
  setBasePrice: Dispatch<SetStateAction<number>>;
  isBasePriceBelowMinimum: boolean;
  minDailyRate: number;
  objective: CampaignObjective;
  setObjective: Dispatch<SetStateAction<CampaignObjective>>;
  ctaUrl: string;
  setCtaUrl: Dispatch<SetStateAction<string>>;
  ctaUrlError: string | null;
  startDate: string;
  setStartDate: Dispatch<SetStateAction<string>>;
  endDate: string;
  setEndDate: Dispatch<SetStateAction<string>>;
  todayIsoString: string;
  invalidDateRange: boolean;
  locationInput: string;
  setLocationInput: Dispatch<SetStateAction<string>>;
  filteredLocationSuggestions: string[];
  onLocationAdd: (value: string) => void;
  onLocationRemove: (value: string) => void;
  targetLocations: string[];
  selectedPlatformsCount: number;
  daysDuration: number;
  totalCost: number;
  campaignValidationError: string | null;
  walletBalance: number;
}
