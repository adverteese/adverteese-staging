import { getCorsHeaders } from "../_shared/cors.ts";
import logger from "../_shared/logger.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.94.0";

const ASSISTANT_NAME = "Anabel";
const NAME_DIRECTIVE =
  `Your name is ${ASSISTANT_NAME}. Always refer to yourself as ${ASSISTANT_NAME}, and when a user asks who you are or what your name is, answer confidently that you are ${ASSISTANT_NAME}.`;

interface ConversationMessage {
  role: string;
  content: string;
}

interface AssistantContext {
  page?: string;
  userId?: string;
  conversationHistory?: ConversationMessage[];
  /**
   * Optional session identifier. When provided, the assistant will append
   * messages to this existing session instead of creating or reusing
   * the most recent one. This enables resuming conversations across
   * devices and over longer periods.
   */
  sessionId?: string;
}

interface MemoryEntry {
  topic?: string | null;
  summary: string;
  detail?: string | null;
  source?: string | null;
  tags?: string[] | null;
  importance?: number;
}

interface KnowledgeMatch {
  id: string;
  topic?: string | null;
  summary: string;
  detail?: string | null;
  tags?: string[] | null;
  importance?: number;
  similarity?: number;
}

interface StructuredAction {
  type?: string;
  label?: string;
  action?: string;
  params?: Record<string, unknown>;
}

interface StructuredAssistantOutput {
  answer: string;
  suggestions?: string[];
  actions?: StructuredAction[];
  insights?: string[];
  memory?: MemoryEntry | null;
}

interface ActionItem {
  type: string;
  label: string;
  data: { action: string; params?: Record<string, unknown> };
}

interface AIResponse {
  response: string;
  suggestions: string[];
  actionItems: ActionItem[];
  context?: string;
  timestamp?: string;
  insights?: string[];
  agentActions?: AgentActionResult[];
}

interface ConversationLogPayload {
  sessionId: string;
  userId: string;
  message: string;
  assistantMessage: string;
  suggestions: string[];
  actionItems: ActionItem[];
  insights: string[];
  page?: string;
  agentActions?: AgentActionResult[];
}

interface AdData {
  views_count?: number;
  clicks_count?: number;
}

interface AssistantRequest {
  message: string;
  context?: AssistantContext;
}

type AgentActionName = "generate_campaign_assets" | "deploy_ad_campaign";
const SUPPORTED_AGENT_PLATFORMS = new Set([
  "facebook_ads",
  "instagram_ads",
  "google_ads",
  "tiktok_ads",
  "youtube_ads",
]);

interface AgentActionRequest {
  name: AgentActionName;
  params: Record<string, unknown>;
}

interface AgentActionResult {
  name: AgentActionName;
  success: boolean;
  summary: string;
  details?: Record<string, unknown>;
  error?: string;
}

interface AgentExecutionContext {
  supabaseAdmin: SupabaseClient | null;
  context: AssistantContext;
  functionsBaseUrl: string | null;
  serviceRoleKey: string | null;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  let message = "";
  let context: AssistantContext = {};

  try {
    const body: AssistantRequest = await req.clone().json();
    message = body.message;
    context = body.context || {};
  } catch (error) {
    logger.error("Invalid request body:", error);
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    if (!message) {
      return new Response(
        JSON.stringify({
          error: "Message is required",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    if (!OPENAI_API_KEY) {
      // Return intelligent fallback response
      const fallbackResponse = generateIntelligentFallback(message, context);
      return new Response(JSON.stringify(fallbackResponse), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
    const SUPABASE_SERVICE_ROLE_KEY =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabaseAdmin = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
      ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      })
      : null;

    let userData: AdData[] | null = null;
    let sessionId: string | null = null;
    let knowledgeMatches: KnowledgeMatch[] = [];

    if (context.userId && supabaseAdmin) {
      const { data: adsData, error: adsError } = await supabaseAdmin
        .from<AdData>("ads")
        .select("id, title, status, views_count, clicks_count, category_id")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(5);

      if (adsError) {
        logger.error("Failed to load user ads for AI context", adsError);
      } else {
        userData = adsData;
      }

      // If the client provided a session id (to resume a past conversation),
      // use it directly. Otherwise create or reuse a session based on recency.
      if (context.sessionId && typeof context.sessionId === "string") {
        sessionId = context.sessionId;
      } else {
        sessionId = await getOrCreateSession(
          supabaseAdmin,
          context.userId,
          context.page,
        );
      }

      const queryEmbedding = await generateEmbedding(message, OPENAI_API_KEY);
      if (queryEmbedding) {
        knowledgeMatches = await matchKnowledge(
          supabaseAdmin,
          context.userId,
          queryEmbedding,
        );
        if (knowledgeMatches.length > 0) {
          const matchedIds = knowledgeMatches
            .map((item) => item.id)
            .filter((id): id is string =>
              typeof id === "string" && id.length > 0
            );
          if (matchedIds.length > 0) {
            await touchKnowledge(supabaseAdmin, matchedIds);
          }
        }
      }
    }

    const enhancedMessage = enhanceMessageWithContext(
      message,
      context,
      userData,
      knowledgeMatches,
    );

    // Use the OpenAI Chat Completions API to generate a reply. Build a generic system
    // prompt and include the recent conversation history. The assistant should
    // handle any kind of input from the user, not just marketing queries.
    const generalSystemPrompt = createGeneralSystemPrompt(context);
    const chatMessages: { role: string; content: string }[] = [];
    chatMessages.push({ role: "system", content: generalSystemPrompt });
    // Append recent conversation history if provided
    (context.conversationHistory || [])
      .slice(-4)
      .forEach((msg) => {
        chatMessages.push({ role: msg.role, content: msg.content });
      });
    // Append the enhanced user message with additional context
    chatMessages.push({ role: "user", content: enhancedMessage });
    let assistantMessage = "";
    let suggestions: string[] = [];
    let actionItems: ActionItem[] = [];
    const insights: string[] = [];
    const memory: MemoryEntry | null = null;
    const executedActions: AgentActionResult[] = [];
    try {
      // GPT‑5 reasoning models use the Chat Completions API and support a different
      // parameter set than earlier models. In particular `max_tokens` is
      // unsupported and the `temperature`, `top_p` and other sampling parameters
      // are ignored【399660851013873†L455-L558】. Instead we supply
      // `max_completion_tokens` to cap the length of the model's reply and use
      // `reasoning_effort` and `verbosity` to control the depth and length of the
      // response. Remove the `temperature` field entirely to avoid invalid
      // parameter errors.
      const chatResponse = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPENAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-5",
            messages: chatMessages,
            max_completion_tokens: 900,
            reasoning_effort: "minimal",
            verbosity: "medium",
          }),
        },
      );
      if (chatResponse.ok) {
        const chatData = await chatResponse.json();
        const choice = chatData?.choices?.[0];
        if (
          choice && choice.message && typeof choice.message.content === "string"
        ) {
          assistantMessage = choice.message.content.trim();
        }
      } else {
        const errorBody = await chatResponse.text();
        logger.error("OpenAI Chat API error", {
          status: chatResponse.status,
          body: errorBody.slice(0, 500),
        });
      }
    } catch (err) {
      logger.error("OpenAI Chat API request failed", err);
    }
    // If no message returned, use an intelligent fallback
    if (!assistantMessage) {
      const fallback = generateIntelligentFallback(message, context);
      assistantMessage = fallback.response;
      suggestions = fallback.suggestions;
      actionItems = fallback.actionItems;
    } else {
      // Heuristic suggestions and actions based on the user input
      suggestions = generateContextualSuggestions(message, context);
      actionItems = generateActionItems(message, context);
    }

    const result: AIResponse = {
      response: assistantMessage,
      suggestions,
      actionItems,
      context: context.page,
      timestamp: new Date().toISOString(),
      insights: insights.length > 0 ? insights : undefined,
      agentActions: executedActions.length > 0 ? executedActions : undefined,
    };

    if (context.userId && supabaseAdmin) {
      try {
        const resolvedSessionId = sessionId ??
          (await getOrCreateSession(
            supabaseAdmin,
            context.userId,
            context.page,
          ));

        if (resolvedSessionId) {
          await logConversationMessages(supabaseAdmin, {
            sessionId: resolvedSessionId,
            userId: context.userId,
            message,
            assistantMessage,
            suggestions,
            actionItems,
            insights,
            page: context.page,
            agentActions: executedActions,
          });

          if (memory) {
            await upsertKnowledgeMemory(
              supabaseAdmin,
              context.userId,
              memory,
              OPENAI_API_KEY,
            );
          }
        }
      } catch (persistError) {
        logger.error("Failed to persist AI assistant memory", persistError);
      }
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("AI Assistant error:", error);

    // Generate intelligent fallback
    const fallbackResponse = generateIntelligentFallback(
      message || "",
      context,
    );

    return new Response(JSON.stringify(fallbackResponse), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

function createGeneralSystemPrompt(context: AssistantContext): string {
  // Base instructions for a versatile AI assistant. Emphasise helpfulness,
  // transparency and concise yet comprehensive responses. Encourage the
  // assistant to articulate reasoning when appropriate and to ask
  // clarifying questions when the user’s request is ambiguous.
  let prompt =
    `${NAME_DIRECTIVE} You are ${ASSISTANT_NAME}, a versatile AI assistant powered by GPT‑5. ` +
    "You can help with marketing advice, research, idea generation, copywriting, data analysis, " +
    "planning, and everyday questions. Be professional yet approachable, provide clear explanations " +
    "and actionable suggestions, and adjust your tone based on the context. Always be transparent " +
    "about what you can and cannot do.";

  // If the user is on a particular page within the application, hint at how
  // responses might be framed. This hint is intentionally high level: the
  // conversational history and message itself contain the primary context.
  if (context?.page) {
    prompt +=
      `\n\nContext hint: The user is currently on the ${context.page} page.`;
  }
  return prompt;
}

function enhanceMessageWithContext(
  message: string,
  context: AssistantContext,
  userData: AdData[] | null,
  knowledge?: KnowledgeMatch[],
) {
  let enhancedMessage = message;

  if (context.page) {
    enhancedMessage +=
      `\n\nContext: User is currently on the ${context.page} page.`;
  }

  if (userData && userData.length > 0) {
    const totalViews = userData.reduce(
      (sum: number, ad: AdData) => sum + (ad.views_count || 0),
      0,
    );
    const totalClicks = userData.reduce(
      (sum: number, ad: AdData) => sum + (ad.clicks_count || 0),
      0,
    );
    const avgCTR = totalViews > 0
      ? ((totalClicks / totalViews) * 100).toFixed(2)
      : "0";

    enhancedMessage +=
      `\n\nUser's recent performance: ${userData.length} ads, ${totalViews} total views, ${totalClicks} total clicks, ${avgCTR}% average CTR.`;
  }

  if (knowledge && knowledge.length > 0) {
    const knowledgeSummaries = knowledge
      .slice(0, 3)
      .map((item, index) => {
        const topicLabel = item.topic ? `Topic: ${item.topic}\n` : "";
        const similarity = typeof item.similarity === "number"
          ? `Confidence: ${(item.similarity * 100).toFixed(1)}%\n`
          : "";
        const detail = item.detail ? `Details: ${item.detail}` : "";
        return `Memory ${
          index + 1
        }\n${topicLabel}${similarity}Summary: ${item.summary}${
          detail ? `\n${detail}` : ""
        }`;
      })
      .join("\n\n");

    enhancedMessage +=
      `\n\nKnown user insights:\n${knowledgeSummaries}\n\nUse these facts when crafting your answer.`;
  }

  return enhancedMessage;
}

function buildResponseInput(history: ConversationMessage[]) {
  return history.slice(-4).map((msg: ConversationMessage) => ({
    role: msg.role,
    content: [{ type: "text", text: msg.content }],
  }));
}

function extractAssistantMessage(
  payload: Record<string, unknown>,
): string | null {
  if (
    typeof payload?.output_text === "string" &&
    payload.output_text.trim().length > 0
  ) {
    return payload.output_text.trim();
  }

  const output = payload?.output;
  if (Array.isArray(output)) {
    const collected = output
      .flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const content = (item as Record<string, unknown>).content;
        if (!Array.isArray(content)) return [];
        return content
          .filter(
            (part) =>
              part &&
              typeof part === "object" &&
              ("text" in (part as Record<string, unknown>) ||
                (part as Record<string, unknown>).type === "output_text"),
          )
          .map((part) => {
            const record = part as Record<string, unknown>;
            if (typeof record.text === "string") return record.text;
            if (typeof record.value === "string") return record.value;
            return "";
          })
          .filter((text) => typeof text === "string" && text.trim().length > 0);
      })
      .join("\n")
      .trim();

    if (collected) {
      return collected;
    }
  }

  if (typeof payload?.result === "string" && payload.result.trim().length > 0) {
    return payload.result.trim();
  }

  return null;
}

function generateContextualSuggestions(
  message: string,
  context: AssistantContext,
): string[] {
  const messageWords = message.toLowerCase();
  const suggestions: string[] = [];

  // Performance-related suggestions
  if (
    messageWords.includes("performance") || messageWords.includes("improve")
  ) {
    suggestions.push(
      "Analyze my top performing ads",
      "Find optimization opportunities",
      "Compare platform performance",
    );
  }

  // Copy-related suggestions
  if (
    messageWords.includes("copy") ||
    messageWords.includes("write") ||
    messageWords.includes("create")
  ) {
    suggestions.push(
      "Generate high-converting headlines",
      "Improve my ad descriptions",
      "Create emotional hooks",
    );
  }

  // Analytics suggestions
  if (messageWords.includes("analytics") || messageWords.includes("data")) {
    suggestions.push(
      "Explain my performance trends",
      "Identify my best content types",
      "Predict future performance",
    );
  }

  // Context-specific suggestions
  if (context.page === "dashboard") {
    suggestions.push("Show me quick wins", "Optimize my top ads");
  } else if (context.page === "create-ad") {
    suggestions.push(
      "Generate multiple ad variations",
      "Suggest target audiences",
    );
  }

  return suggestions.slice(0, 4); // Limit to 4 suggestions
}

function generateActionItems(
  message: string,
  context: AssistantContext,
): ActionItem[] {
  const actions: ActionItem[] = [];

  if (context.page === "create-ad") {
    actions.push({
      type: "generate",
      label: "Generate AI Copy",
      data: { action: "generate_copy" },
    });
  }

  if (context.page === "analytics" || context.page === "dashboard") {
    actions.push({
      type: "analyze",
      label: "Deep Analysis",
      data: { action: "analyze_performance" },
    });
  }

  // Message-specific actions
  if (message.toLowerCase().includes("optimize")) {
    actions.push({
      type: "optimize",
      label: "Run Optimization",
      data: { action: "optimize_ads" },
    });
  }

  return actions.slice(0, 3); // Limit to 3 actions
}

function generateIntelligentFallback(
  message: string,
  context: AssistantContext,
): AIResponse {
  // Construct a simple fallback response that does not use hard-coded marketing
  // tips. Instead, apologise and encourage the user to rephrase their
  // question. Use heuristics to generate suggestions and action items so the
  // assistant still offers relevant next steps based on the input and page
  // context. This ensures the response always aligns with the user's query.
  const baseResponse =
    `I'm ${ASSISTANT_NAME}, and I couldn't generate a complete answer to your request just now. Please try rephrasing or asking another question.`;
  const suggestions = generateContextualSuggestions(message, context);
  const actionItems = generateActionItems(message, context);
  return {
    response: baseResponse,
    suggestions,
    actionItems,
  };
}

function getResponseFormatSchema() {
  return {
    type: "json_schema",
    json_schema: {
      name: "assistant_response",
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["answer"],
        properties: {
          answer: {
            type: "string",
            description:
              "Primary response for the user. Use Markdown where helpful.",
          },
          suggestions: {
            type: "array",
            maxItems: 6,
            items: { type: "string" },
            description:
              "Follow-up prompts the user can click. Short, imperative phrasing.",
          },
          actions: {
            type: "array",
            maxItems: 5,
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                type: { type: "string" },
                label: { type: "string" },
                action: { type: "string" },
                params: { type: "object", additionalProperties: true },
              },
            },
          },
          insights: {
            type: "array",
            maxItems: 5,
            items: { type: "string" },
            description: "Key data-backed insights surfaced for the user.",
          },
          memory: {
            type: ["object", "null"],
            nullable: true,
            additionalProperties: false,
            properties: {
              topic: { type: "string" },
              summary: { type: "string" },
              detail: { type: "string" },
              source: { type: "string" },
              tags: {
                type: "array",
                maxItems: 8,
                items: { type: "string" },
              },
              importance: { type: "number" },
            },
            required: ["summary"],
          },
        },
      },
    },
  };
}

function parseStructuredAssistantResponse(
  payload: Record<string, unknown>,
): StructuredAssistantOutput | null {
  if (!payload) return null;

  const raw = typeof payload.output_text === "string"
    ? payload.output_text.trim()
    : null;
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.answer === "string") {
      return parsed as StructuredAssistantOutput;
    }
  } catch (error) {
    logger.error("Failed to parse structured assistant output", error);
  }

  return null;
}

function mapStructuredActions(
  actions?: StructuredAction[] | null,
): ActionItem[] {
  if (!Array.isArray(actions)) return [];

  const mapped = actions
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;

      const actionId = entry.action?.trim();
      const label = entry.label?.trim() ||
        (actionId ? formatActionLabel(actionId) : "");
      if (!actionId && !label) return null;

      const type = entry.type?.trim() || "insight";
      const params = sanitizeActionParams(entry.params);

      return {
        type,
        label: label || actionId || "View Insight",
        data: {
          action: actionId || toActionId(label || "view_insight"),
          ...(params ? { params } : {}),
        },
      };
    })
    .filter((item): item is ActionItem => item !== null);

  return mapped.slice(0, 3);
}

function sanitizeActionParams(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const result: Record<string, unknown> = {};
  let count = 0;

  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (typeof key !== "string") continue;
    if (val === undefined) continue;
    result[key] = val;
    count += 1;
    if (count >= 20) break;
  }

  return count > 0 ? result : null;
}

function formatActionLabel(actionId: string) {
  return actionId
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

function toActionId(label: string) {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "view_insight";
}

function getFunctionsBaseUrl(): string | null {
  const explicit = Deno.env.get("SUPABASE_FUNCTIONS_URL");
  if (explicit && explicit.trim().length > 0) {
    return explicit.replace(/\/+$/, "");
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!supabaseUrl) return null;

  try {
    const url = new URL(supabaseUrl);
    const projectRef = url.hostname.split(".")[0];
    if (!projectRef) return null;
    return `https://${projectRef}.functions.supabase.co`;
  } catch (error) {
    logger.error("Failed to derive functions URL", error);
    return null;
  }
}

function normalizeActionName(name: unknown): AgentActionName | null {
  if (typeof name !== "string" || name.trim().length === 0) return null;

  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

  const lookup: Record<string, AgentActionName> = {
    generate_campaign_assets: "generate_campaign_assets",
    generate_ad_assets: "generate_campaign_assets",
    create_campaign_assets: "generate_campaign_assets",
    create_ad_assets: "generate_campaign_assets",
    generate_ads: "generate_campaign_assets",
    deploy_ad_campaign: "deploy_ad_campaign",
    publish_campaign: "deploy_ad_campaign",
    deploy_campaign: "deploy_ad_campaign",
    publish_to_platforms: "deploy_ad_campaign",
  };

  return lookup[normalized] ?? null;
}

function extractAgentActions(
  actions?: StructuredAction[] | null,
): AgentActionRequest[] {
  if (!Array.isArray(actions)) return [];

  const extracted: AgentActionRequest[] = [];
  for (const entry of actions) {
    if (!entry || typeof entry !== "object") continue;
    const actionName = normalizeActionName(entry.action);
    if (!actionName) continue;

    const params = sanitizeActionParams(entry.params) ?? {};
    extracted.push({ name: actionName, params });

    if (extracted.length >= 3) break;
  }

  return extracted;
}

async function executeAgentActions(
  actions: AgentActionRequest[],
  executionContext: AgentExecutionContext,
): Promise<AgentActionResult[]> {
  if (!actions.length) return [];

  const results: AgentActionResult[] = [];
  for (const action of actions.slice(0, 3)) {
    try {
      let result: AgentActionResult;
      if (action.name === "generate_campaign_assets") {
        result = await handleGenerateCampaignAssets(
          action.params,
          executionContext,
        );
      } else if (action.name === "deploy_ad_campaign") {
        result = await handleDeployAdCampaign(action.params, executionContext);
      } else {
        result = {
          name: action.name,
          success: false,
          summary: "Unsupported agent action",
          error: `Unsupported action ${action.name}`,
        };
      }

      results.push(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({
        name: action.name,
        success: false,
        summary: "Action execution failed",
        error: message,
      });
    }
  }

  return results;
}

async function handleGenerateCampaignAssets(
  params: Record<string, unknown>,
  context: AgentExecutionContext,
): Promise<AgentActionResult> {
  const baseUrl = context.functionsBaseUrl ?? getFunctionsBaseUrl();
  if (!baseUrl) {
    return {
      name: "generate_campaign_assets",
      success: false,
      summary: "Unable to locate functions URL for generation pipeline.",
      error: "Missing functions base URL",
    };
  }

  const businessInfo = params.businessInfo ?? params.business ??
    params.company ?? params.brand ?? params.brandName;
  const targetAudience = params.targetAudience ?? params.audience ??
    params.segment;
  const campaignGoals = params.campaignGoals ?? params.goal ??
    params.objective ?? params.outcome;

  if (!businessInfo || !targetAudience || !campaignGoals) {
    return {
      name: "generate_campaign_assets",
      success: false,
      summary:
        "Generation requires businessInfo, targetAudience, and campaignGoals.",
      error: "Missing required generation parameters",
    };
  }

  const payload: Record<string, unknown> = {
    businessInfo,
    targetAudience,
    campaignGoals,
  };

  const optionalKeys = [
    "impactLevel",
    "generateImage",
    "adVariants",
    "platform",
    "brandKit",
    "objective",
    "placement",
    "format",
    "brand_name",
    "offer",
    "cta",
  ];

  for (const key of optionalKeys) {
    if (key in params) {
      payload[key] = params[key];
    }
  }

  const response = await fetch(`${baseUrl}/enhanced-ai-generation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Non-JSON response possible on error; leave data as null.
  }

  if (!response.ok) {
    const errorMessage =
      (data && typeof data.error === "string" && data.error) ||
      (typeof text === "string" && text.slice(0, 200)) ||
      `Generation endpoint responded with ${response.status}`;
    return {
      name: "generate_campaign_assets",
      success: false,
      summary: "Failed to generate campaign assets.",
      error: errorMessage,
      details: { request: payload },
    };
  }

  const title = data && typeof data.title === "string"
    ? data.title
    : data && typeof data.headline === "string"
    ? data.headline
    : null;

  const summaryParts = ["Generated multi-channel ad assets"];
  if (typeof title === "string" && title.trim()) {
    summaryParts.push(`Primary headline: "${title.trim()}"`);
  }

  return {
    name: "generate_campaign_assets",
    success: true,
    summary: summaryParts.join(" — "),
    details: {
      request: payload,
      response: data ?? text,
    },
  };
}

async function handleDeployAdCampaign(
  params: Record<string, unknown>,
  context: AgentExecutionContext,
): Promise<AgentActionResult> {
  const {
    supabaseAdmin,
    serviceRoleKey,
    functionsBaseUrl,
    context: assistantContext,
  } = context;

  if (!assistantContext.userId) {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "Deployment requires an authenticated user.",
      error: "Missing user context",
    };
  }

  if (!supabaseAdmin) {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "Deployment unavailable: missing Supabase admin client.",
      error: "Missing Supabase admin client",
    };
  }

  const adIdRaw = params.adId ?? params.ad_id ?? params.campaignId;
  const adId = typeof adIdRaw === "string" ? adIdRaw.trim() : null;
  if (!adId) {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "Deployment requires a valid adId.",
      error: "Missing adId parameter",
    };
  }

  const rawPlatforms = params.platforms ?? params.platform ??
    params.targetPlatforms;
  let platforms: string[] = [];
  if (Array.isArray(rawPlatforms)) {
    platforms = rawPlatforms
      .map((
        item,
      ) => (typeof item === "string" ? item.trim().toLowerCase() : ""))
      .filter((value) => SUPPORTED_AGENT_PLATFORMS.has(value));
  } else if (typeof rawPlatforms === "string") {
    platforms = rawPlatforms
      .split(/[\s,]+/)
      .map((value) => value.trim().toLowerCase())
      .filter((value) => SUPPORTED_AGENT_PLATFORMS.has(value));
  }

  if (!platforms.length) {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "No supported platforms provided for deployment.",
      error: "Missing platforms",
    };
  }

  const { data: adRecord, error: adError } = await supabaseAdmin
    .from("ads")
    .select("user_id, title, status")
    .eq("id", adId)
    .maybeSingle<
      { user_id: string; title?: string | null; status?: string | null }
    >();

  if (adError) {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "Unable to verify ad ownership.",
      error: adError.message,
    };
  }

  if (!adRecord) {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "Ad not found or access denied.",
      error: "Ad not found",
    };
  }

  if (adRecord.user_id !== assistantContext.userId) {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "You can only deploy campaigns for your own ads.",
      error: "Ad does not belong to user",
    };
  }

  // Only an ad a human admin has approved may be published. This mirrors
  // the same approval gate enforced in admin-ads (update_status ->
  // "approved"); the assistant must not be able to bypass it just because
  // the user asked it to "deploy" or "publish" the ad in chat.
  if (adRecord.status !== "approved") {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary:
        "This ad is still awaiting admin approval and cannot be published yet. " +
        "It will publish automatically once an admin approves it.",
      error: `Ad status is "${adRecord.status ?? "unknown"}", not "approved"`,
    };
  }

  const baseUrl = functionsBaseUrl ?? getFunctionsBaseUrl();
  if (!baseUrl || !serviceRoleKey) {
    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "Deployment unavailable: missing server credentials.",
      error: "Missing functions URL or service role key",
    };
  }

  const rawConfigs = sanitizeActionParams(params.platformConfigs);
  const platformConfigs: Record<string, Record<string, unknown>> = {};

  if (rawConfigs) {
    for (const [platformKey, configValue] of Object.entries(rawConfigs)) {
      if (!SUPPORTED_AGENT_PLATFORMS.has(platformKey)) continue;
      if (
        !configValue || typeof configValue !== "object" ||
        Array.isArray(configValue)
      ) continue;
      platformConfigs[platformKey] = sanitizeActionParams(configValue) ?? {};
    }
  }

  const payload: Record<string, unknown> = {
    adId,
    platforms,
  };

  if (Object.keys(platformConfigs).length > 0) {
    payload.platformConfigs = platformConfigs;
  }

  const response = await fetch(`${baseUrl}/publish-to-platforms`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${serviceRoleKey}`,
    },
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Keep raw text if parsing fails.
  }

  if (!response.ok || (data && data.success === false)) {
    const errorMessage =
      (data && typeof data?.error === "object" && data.error &&
          typeof (data.error as Record<string, unknown>).message === "string"
        ? ((data.error as Record<string, unknown>).message as string)
        : null) ||
      (typeof text === "string"
        ? text.slice(0, 200)
        : `Deployment failed with ${response.status}`);

    return {
      name: "deploy_ad_campaign",
      success: false,
      summary: "Campaign deployment failed.",
      error: errorMessage,
      details: { request: payload, response: data ?? text },
    };
  }

  const message = (data && typeof data.message === "string" && data.message) ||
    "Publishing pipeline started.";

  return {
    name: "deploy_ad_campaign",
    success: true,
    summary: `${message} Platforms: ${platforms.join(", ")}`,
    details: {
      request: payload,
      response: data ?? text,
      adTitle: adRecord.title,
    },
  };
}

function buildActionResultSummary(results: AgentActionResult[]): string {
  if (!Array.isArray(results) || results.length === 0) return "";

  return results
    .map((result, index) => {
      const status = result.success ? "SUCCESS" : "FAILED";
      const summary = result.summary || "No summary provided.";
      return `Action ${index + 1}: ${result.name} — ${status}\n${summary}`;
    })
    .join("\n\n");
}

const unusedAssistantHelpers = {
  buildResponseInput,
  extractAssistantMessage,
  getResponseFormatSchema,
  parseStructuredAssistantResponse,
  mapStructuredActions,
  extractAgentActions,
  executeAgentActions,
  buildActionResultSummary,
};
void unusedAssistantHelpers;

async function generateEmbedding(
  text: string,
  apiKey: string,
): Promise<number[] | null> {
  const content = text?.trim();
  if (!content) return null;

  const truncated = content.length > 6000 ? content.slice(0, 6000) : content;

  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "text-embedding-3-small",
          input: truncated,
        }),
      });

      if (response.ok) {
        const body = await response.json();
        const embedding = body?.data?.[0]?.embedding;
        if (Array.isArray(embedding)) {
          return embedding as number[];
        }
        logger.error("OpenAI embedding response missing embedding array");
        return null;
      }

      const errorText = await response.text();
      logger.error(
        `OpenAI embedding error: ${response.status} ${response.statusText}\n${errorText}`,
      );

      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(errorText) as Record<string, unknown>;
      } catch {
        // ignore parse error
      }

      if (response.status === 429) {
        const errorDetails = parsed && typeof parsed === "object"
          ? ((parsed as Record<string, unknown>).error as
            | Record<string, unknown>
            | undefined)
          : undefined;
        const quotaCode = errorDetails && typeof errorDetails === "object"
          ? ((errorDetails as Record<string, unknown>).code as
            | string
            | undefined)
          : undefined;

        if (quotaCode === "insufficient_quota") {
          return null;
        }

        if (attempt < maxAttempts - 1) {
          const waitMs = 250 * 2 ** attempt;
          await delay(waitMs);
          continue;
        }
      }

      return null;
    } catch (error) {
      logger.error("Failed to generate embedding", error);
      if (attempt >= maxAttempts - 1) {
        return null;
      }
    }

    await delay(200 * (attempt + 1));
  }

  return null;
}

function vectorToSql(values: number[]): string {
  return `[${
    values.map((value) =>
      Number.isFinite(value) ? Number(value).toFixed(6) : "0"
    ).join(",")
  }]`;
}

async function matchKnowledge(
  client: SupabaseClient,
  userId: string,
  embedding: number[],
): Promise<KnowledgeMatch[]> {
  try {
    const { data, error } = await client.rpc("match_ai_user_knowledge", {
      p_user_id: userId,
      p_query_embedding: vectorToSql(embedding),
      p_match_count: 5,
      p_similarity_threshold: 0.5,
    });

    if (error) {
      logger.error("match_ai_user_knowledge error", error);
      return [];
    }

    return Array.isArray(data) ? (data as KnowledgeMatch[]) : [];
  } catch (error) {
    logger.error("Failed to match AI knowledge", error);
    return [];
  }
}

async function touchKnowledge(client: SupabaseClient, ids: string[]) {
  if (!Array.isArray(ids) || ids.length === 0) return;

  const { error } = await client
    .from("ai_user_knowledge")
    .update({ last_used_at: new Date().toISOString() })
    .in("id", ids);

  if (error) {
    logger.error("Failed to mark knowledge usage", error);
  }
}

async function getOrCreateSession(
  client: SupabaseClient,
  userId: string,
  page?: string,
): Promise<string | null> {
  let existingId: string | null = null;

  try {
    const { data, error } = await client
      .from("ai_assistant_sessions")
      .select("id, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      logger.error("Failed to fetch AI assistant session", error);
    }

    if (data?.id) {
      existingId = data.id as string;
      const createdAt = data.created_at
        ? Date.parse(data.created_at as string)
        : 0;
      const ageMs = Date.now() - createdAt;
      if (createdAt && ageMs < 1000 * 60 * 60) {
        return existingId;
      }
    }
  } catch (error) {
    logger.error("Error retrieving AI assistant session", error);
  }

  try {
    const { data: inserted, error: insertError } = await client
      .from("ai_assistant_sessions")
      .insert({
        user_id: userId,
        page_context: page ?? null,
      })
      .select("id")
      .single();

    if (insertError) {
      logger.error("Failed to create AI assistant session", insertError);
      return existingId;
    }

    return inserted?.id ?? existingId;
  } catch (error) {
    logger.error("Error creating AI assistant session", error);
    return existingId;
  }
}

async function logConversationMessages(
  client: SupabaseClient,
  payload: ConversationLogPayload,
) {
  const {
    sessionId,
    userId,
    message,
    assistantMessage,
    suggestions,
    actionItems,
    insights,
    page,
    agentActions,
  } = payload;
  const timestamp = new Date().toISOString();

  const entries = [
    {
      session_id: sessionId,
      user_id: userId,
      role: "user",
      content: message,
      metadata: {
        page,
        origin: "assistant_widget",
      },
      created_at: timestamp,
    },
    {
      session_id: sessionId,
      user_id: userId,
      role: "assistant",
      content: assistantMessage,
      metadata: {
        suggestions,
        actionItems,
        insights,
        agentActions,
      },
      created_at: timestamp,
    },
  ];

  const { error } = await client.from("ai_assistant_messages").insert(entries, {
    returning: "minimal",
  });
  if (error) {
    logger.error("Failed to persist AI assistant messages", error);
  }
}

async function upsertKnowledgeMemory(
  client: SupabaseClient,
  userId: string,
  memory: MemoryEntry,
  apiKey: string,
) {
  const summary = memory.summary?.trim();
  if (!summary) return;

  const textForEmbedding = [summary, memory.detail?.trim()].filter(Boolean)
    .join("\n");
  const embedding = await generateEmbedding(textForEmbedding, apiKey);
  if (!embedding) return;

  const payload = {
    user_id: userId,
    topic: memory.topic ?? null,
    summary,
    detail: memory.detail ?? null,
    source: memory.source ?? "assistant",
    tags: memory.tags ?? null,
    importance: clampImportance(memory.importance),
    embedding: vectorToSql(embedding),
    last_used_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (payload.topic) {
    const { error } = await client
      .from("ai_user_knowledge")
      .upsert(payload, { onConflict: "user_id,topic" });
    if (error) {
      logger.error("Failed to upsert AI knowledge (topic)", error);
    }
  } else {
    const { error } = await client.from("ai_user_knowledge").insert(payload);
    if (error) {
      logger.error("Failed to insert AI knowledge", error);
    }
  }
}

function clampImportance(value?: number) {
  if (typeof value !== "number" || Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(10, value));
}
