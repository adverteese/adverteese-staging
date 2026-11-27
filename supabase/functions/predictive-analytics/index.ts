import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import {
  createClient,
  type PostgrestResponse,
  type PostgrestSingleResponse,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.94.0";

interface Ad {
  id: string;
  title?: string;
  description?: string;
  views_count: number;
  clicks_count: number;
  category_id: string;
  target_platform: string;
  cta_text?: string;
  status?: string;
}

type AdDraft = Partial<Ad> & {
  target_platform?: string;
};

interface AdPerformanceData {
  views_count: number;
  clicks_count: number;
  category_id: string;
  target_platform: string;
}

interface SuggestionItem {
  type: string;
  suggestion: string;
  impact: string;
}

interface OptimizationSuggestion {
  priority: SuggestionItem[];
  performance: SuggestionItem[];
  content: SuggestionItem[];
  targeting: SuggestionItem[];
  timing: SuggestionItem[];
  expectedImprovement: string;
}

interface PerformancePredictions {
  views: number;
  clicks: number;
  ctr: string;
  confidence: string;
  factors: string[];
  recommendations: string[];
}

interface AudienceInsights {
  demographics: Record<string, string>;
  interests: string[];
  behavior: string[];
  timing: string[];
  engagement: string[];
}

interface CompetitorAnalysis {
  position: string;
  strengths: string[];
  opportunities: string[];
  trends: string[];
  differentiation: string[];
}

interface BudgetOptimizationResult {
  budget: number;
  allocation: Record<string, string>;
  roi: string;
  cpc: string;
  efficiency: string;
}

type AdResponse = PostgrestSingleResponse<Ad>;
type SimilarAdsResponse = PostgrestResponse<AdPerformanceData>;

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const body = await req.json();
    const { adId, analysisType = "performance_prediction", adDraft } = body as {
      adId?: string;
      analysisType?: string;
      adDraft?: AdDraft;
    };

    switch (analysisType) {
      case "performance_prediction":
        return await predictPerformance(supabase, adId);

      case "optimization_suggestions":
        return await generateOptimizationSuggestions(supabase, adId, adDraft);

      case "audience_insights":
        return await analyzeAudienceInsights(supabase, adId, adDraft);

      case "competitive_analysis":
        return await performCompetitiveAnalysis(supabase, adId);

      case "budget_optimization":
        return await optimizeBudget(supabase, adId);

      default:
        throw new Error("Invalid analysis type");
    }
  } catch (error) {
    logger.error("Predictive analytics error:", error);
    return new Response(
      JSON.stringify({
        error: error.message,
        success: false,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      },
    );
  }
});

function normalizeAdDraft(adDraft?: AdDraft): Ad | null {
  if (!adDraft || !adDraft.target_platform) {
    return null;
  }

  return {
    id: adDraft.id ?? "draft",
    title: adDraft.title ?? "Draft Ad",
    description: adDraft.description ?? "",
    views_count: adDraft.views_count ?? 0,
    clicks_count: adDraft.clicks_count ?? 0,
    category_id: adDraft.category_id ?? "general",
    target_platform: adDraft.target_platform,
    cta_text: adDraft.cta_text ?? "",
    status: adDraft.status ?? "draft",
  };
}

async function predictPerformance(supabase: SupabaseClient, adId: string) {
  // Get ad details and historical performance
  const adResponse: AdResponse = await supabase.from<Ad>("ads").select("*").eq(
    "id",
    adId,
  ).single();
  const ad = adResponse.data;

  if (!ad) {
    throw new Error("Ad not found");
  }

  // Get similar ads performance data
  const similarAdsResponse: SimilarAdsResponse = await supabase
    .from<AdPerformanceData>("ads")
    .select("views_count, clicks_count, category_id, target_platform")
    .eq("category_id", ad.category_id)
    .eq("target_platform", ad.target_platform)
    .eq("status", "approved")
    .gt("views_count", 0);
  const similarAds = similarAdsResponse.data;

  // Calculate performance predictions using ML-like algorithm
  const predictions = calculatePerformancePredictions(ad, similarAds || []);

  return new Response(
    JSON.stringify({
      success: true,
      predictions: {
        expectedViews: predictions.views,
        expectedClicks: predictions.clicks,
        expectedCTR: predictions.ctr,
        confidenceScore: predictions.confidence,
        timeframe: "30_days",
        factors: predictions.factors,
        recommendations: predictions.recommendations,
      },
      generatedAt: new Date().toISOString(),
    }),
    {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
}

async function generateOptimizationSuggestions(
  supabase: SupabaseClient,
  adId?: string,
  adDraft?: AdDraft,
) {
  let ad: Ad | null = null;

  if (adId) {
    const { data } = await supabase.from<Ad>("ads").select("*").eq("id", adId)
      .single();
    ad = data ?? null;
  }

  if (!ad) {
    ad = normalizeAdDraft(adDraft);
  }

  if (!ad) {
    throw new Error("Ad not found");
  }

  const suggestions = analyzeAdOptimization(ad);
  if (!suggestions.timing || suggestions.timing.length === 0) {
    suggestions.timing = generateAudienceInsights(ad).timing;
  }

  return new Response(
    JSON.stringify({
      success: true,
      suggestions: {
        priority: suggestions.priority,
        performance: suggestions.performance,
        content: suggestions.content,
        targeting: suggestions.targeting,
        timing: suggestions.timing,
      },
      expectedImprovement: suggestions.expectedImprovement,
      generatedAt: new Date().toISOString(),
    }),
    {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
}

async function analyzeAudienceInsights(
  supabase: SupabaseClient,
  adId?: string,
  adDraft?: AdDraft,
) {
  let ad: Ad | null = null;

  if (adId) {
    const { data } = await supabase.from<Ad>("ads").select("*").eq("id", adId)
      .single();
    ad = data ?? null;
  }

  if (!ad) {
    ad = normalizeAdDraft(adDraft);
  }

  if (!ad) {
    throw new Error("Ad not found");
  }

  // Generate audience insights based on platform and category
  const insights = generateAudienceInsights(ad);

  return new Response(
    JSON.stringify({
      success: true,
      insights: {
        demographics: insights.demographics,
        interests: insights.interests,
        behavior: insights.behavior,
        optimalTiming: insights.timing,
        engagement_patterns: insights.engagement,
      },
      generatedAt: new Date().toISOString(),
    }),
    {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
}

async function performCompetitiveAnalysis(
  supabase: SupabaseClient,
  adId: string,
) {
  const { data: ad } = await supabase.from<Ad>("ads").select("*").eq("id", adId)
    .single();

  // Get competitor ads in same category
  const { data: competitors } = await supabase
    .from<Ad>("ads")
    .select("title, description, views_count, clicks_count")
    .eq("category_id", ad.category_id)
    .eq("status", "approved")
    .neq("id", adId)
    .order("views_count", { ascending: false })
    .limit(10);

  const analysis = analyzeCompetitors(ad, competitors || []);

  return new Response(
    JSON.stringify({
      success: true,
      analysis: {
        marketPosition: analysis.position,
        competitorStrengths: analysis.strengths,
        opportunities: analysis.opportunities,
        marketTrends: analysis.trends,
        differentiationSuggestions: analysis.differentiation,
      },
      generatedAt: new Date().toISOString(),
    }),
    {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
}

async function optimizeBudget(supabase: SupabaseClient, adId: string) {
  const { data: ad } = await supabase.from<Ad>("ads").select("*").eq("id", adId)
    .single();

  const optimization = calculateBudgetOptimization(ad);

  return new Response(
    JSON.stringify({
      success: true,
      optimization: {
        recommendedBudget: optimization.budget,
        allocationStrategy: optimization.allocation,
        expectedROI: optimization.roi,
        costPerClick: optimization.cpc,
        budgetEfficiency: optimization.efficiency,
      },
      generatedAt: new Date().toISOString(),
    }),
    {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
}

// AI-powered performance prediction algorithm
function calculatePerformancePredictions(
  ad: Ad,
  historicalData: AdPerformanceData[],
): PerformancePredictions {
  const baseViews = 1000; // Base expected views
  const platformMultiplier = ad.target_platform === "uk"
    ? 1.2
    : ad.target_platform === "nigeria"
    ? 0.8
    : 1.0;

  // Calculate average CTR from historical data
  const avgCTR = historicalData.length > 0
    ? historicalData.reduce(
      (sum, ad) => sum + ad.clicks_count / Math.max(ad.views_count, 1),
      0,
    ) /
      historicalData.length
    : 0.05; // Default 5% CTR

  const expectedViews = Math.round(baseViews * platformMultiplier);
  const expectedClicks = Math.round(expectedViews * avgCTR);

  return {
    views: expectedViews,
    clicks: expectedClicks,
    ctr: (avgCTR * 100).toFixed(2) + "%",
    confidence: historicalData.length > 5
      ? "High"
      : historicalData.length > 2
      ? "Medium"
      : "Low",
    factors: [
      "Category performance",
      "Platform targeting",
      "Historical data analysis",
      "Market trends",
    ],
    recommendations: [
      "Monitor first 48 hours closely",
      "A/B test different variations",
      "Optimize based on early performance",
      "Adjust targeting if needed",
    ],
  };
}

function analyzeAdOptimization(ad: Ad): OptimizationSuggestion {
  const suggestions: Omit<OptimizationSuggestion, "expectedImprovement"> = {
    priority: [],
    performance: [],
    content: [],
    targeting: [],
    timing: [],
  };

  // Analyze title length and impact
  if (ad.title && ad.title.length < 30) {
    suggestions.content.push({
      type: "title_optimization",
      suggestion:
        "Consider expanding your title to 30-60 characters for better engagement",
      impact: "Medium",
    });
  }

  // Analyze CTA presence
  if (!ad.cta_text) {
    suggestions.priority.push({
      type: "missing_cta",
      suggestion:
        "Add a compelling call-to-action to increase conversion rates",
      impact: "High",
    });
  }

  // Platform-specific suggestions
  if (ad.target_platform === "uk") {
    suggestions.content.push({
      type: "trust_signals",
      suggestion: "Add trust indicators like testimonials or certifications",
      impact: "High",
    });
  }

  return {
    ...suggestions,
    expectedImprovement: "15-30% increase in engagement",
  };
}

function generateAudienceInsights(ad: Ad): AudienceInsights {
  const platformInsights: Record<string, AudienceInsights> = {
    uk: {
      demographics: {
        primaryAge: "25-45",
        income: "Middle to upper-middle class",
      },
      interests: [
        "Quality products",
        "Professional services",
        "Value for money",
      ],
      behavior: [
        "Research before buying",
        "Compare options",
        "Trust-driven decisions",
      ],
      timing: ["9AM-11AM", "2PM-4PM", "7PM-9PM"],
      engagement: ["Prefer detailed information", "Respond to social proof"],
    },
    nigeria: {
      demographics: { primaryAge: "20-40", income: "Emerging middle class" },
      interests: [
        "Value deals",
        "Community recommendations",
        "Quality assurance",
      ],
      behavior: ["Price-conscious", "Social influence matters", "Mobile-first"],
      timing: ["7AM-9AM", "12PM-2PM", "6PM-10PM"],
      engagement: [
        "Visual content performs well",
        "Community testimonials important",
      ],
    },
    facebook_ads: {
      demographics: { primaryAge: "25-44", income: "Broad middle income" },
      interests: ["Lifestyle", "Local services", "Family-friendly offers"],
      behavior: ["Engages with social proof", "Shares promotional content"],
      timing: ["8AM-10AM", "12PM-1PM", "7PM-9PM"],
      engagement: ["Carousel and video posts drive higher engagement"],
    },
    instagram_ads: {
      demographics: { primaryAge: "18-34", income: "Urban professionals" },
      interests: ["Visual inspiration", "Trends", "Lifestyle brands"],
      behavior: [
        "Saves and shares visually striking content",
        "Favors short captions",
      ],
      timing: ["9AM-11AM", "1PM-3PM", "8PM-10PM"],
      engagement: ["Stories with interactive stickers perform well"],
    },
    google_ads: {
      demographics: { primaryAge: "25-54", income: "Varies by keyword intent" },
      interests: ["Solution-oriented searches", "Product comparisons"],
      behavior: ["High intent moments", "Responds to relevance and clarity"],
      timing: ["7AM-9AM", "11AM-1PM", "4PM-6PM"],
      engagement: ["Clear value propositions and sitelinks boost CTR"],
    },
    tiktok_ads: {
      demographics: { primaryAge: "18-34", income: "Emerging professionals" },
      interests: ["Entertainment", "Creators", "Challenges"],
      behavior: [
        "Prefers authentic, fast-paced content",
        "Sound-on consumption",
      ],
      timing: ["7AM-9AM", "3PM-5PM", "8PM-11PM"],
      engagement: ["Hooks within 3 seconds retain viewers longer"],
    },
    youtube_ads: {
      demographics: { primaryAge: "18-49", income: "Varies by channel niche" },
      interests: ["Long-form learning", "Product research", "Entertainment"],
      behavior: [
        "Higher completion rates on concise storytelling",
        "Cross-device viewing",
      ],
      timing: ["9AM-11AM", "1PM-3PM", "7PM-10PM"],
      engagement: ["Call-to-action end cards improve conversions"],
    },
    general: {
      demographics: {
        primaryAge: "25-45",
        income: "Middle income",
      },
      interests: ["Quality products", "Value", "Reliability"],
      behavior: ["Research before buying", "Compare options"],
      timing: ["9AM-11AM", "2PM-4PM", "7PM-9PM"],
      engagement: ["Responds to clear CTAs and testimonials"],
    },
  };

  const rawKey = ad.target_platform ?? "general";
  const normalizedKey = typeof rawKey === "string"
    ? rawKey.toLowerCase()
    : "general";

  return platformInsights[rawKey] ?? platformInsights[normalizedKey] ??
    platformInsights.general;
}

function analyzeCompetitors(ad: Ad, competitors: Ad[]): CompetitorAnalysis {
  const avgViews = competitors.length > 0
    ? competitors.reduce((sum, c) => sum + c.views_count, 0) /
      competitors.length
    : 0;

  const strengths = competitors
    .slice(0, 3)
    .map((c) => `${c.title || "Competitor"}: ${c.views_count} views`);

  const opportunities = (ad.views_count ?? 0) < avgViews
    ? ["Increase visibility to match competitor averages"]
    : ["Leverage higher visibility to dominate market"];

  return {
    position: (ad?.views_count ?? 0) >= avgViews ? "Leading" : "Competitive",
    strengths,
    opportunities,
    trends: ["Mobile optimization", "Video content", "Personalization"],
    differentiation: [
      "Focus on unique benefits",
      "Highlight customer success",
      "Emphasize quality",
    ],
  };
}

function calculateBudgetOptimization(ad: Ad): BudgetOptimizationResult {
  const baseBudget = 100; // Base budget in USD
  const platformMultiplier = ad.target_platform === "uk"
    ? 1.5
    : ad.target_platform === "nigeria"
    ? 0.7
    : 1.0;

  return {
    budget: Math.round(baseBudget * platformMultiplier),
    allocation: {
      "Peak Hours": "40%",
      "Standard Hours": "35%",
      "Off-Peak": "25%",
    },
    roi: "3.2x expected return",
    cpc: "$0.50-$1.20",
    efficiency: "High",
  };
}
