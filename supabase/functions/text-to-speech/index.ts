import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

// Safely convert array buffer to base64 using chunked approach
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 8192; // Process in 8KB chunks to avoid call stack overflow
  let binary = "";

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.slice(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }

  return btoa(binary);
}

// Clean HTML and sanitize text for TTS
function sanitizeTextForTTS(text: string): string {
  if (!text) return "";

  // Remove HTML tags
  const cleanText = text.replace(/<[^>]*>/g, " ");

  // Clean up whitespace and normalize
  const normalized = cleanText
    .replace(/\s+/g, " ") // Multiple spaces to single space
    .replace(/\n+/g, " ") // Newlines to spaces
    .trim();

  return normalized;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const ELEVENLABS_API_KEY = Deno.env.get("ELEVENLABS_API_KEY");

    if (!ELEVENLABS_API_KEY) {
      return new Response(
        JSON.stringify({ error: "ElevenLabs API key not configured" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const {
      text,
      voice_id = "9BWtsMINqrJLrRacOk9x",
      model_id = "eleven_turbo_v2_5",
    } = await req.json();

    if (!text || text.trim().length === 0) {
      return new Response(JSON.stringify({ error: "Text is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Sanitize and clean the text
    const cleanText = sanitizeTextForTTS(text);

    if (!cleanText || cleanText.length === 0) {
      return new Response(
        JSON.stringify({ error: "No valid text content found after cleaning" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Limit text length to prevent abuse and oversized audio
    const limitedText = cleanText.slice(0, 3000); // Reduced limit for safety

    logger.info(
      `Generating speech for text: "${
        limitedText.slice(0, 100)
      }..." with voice: ${voice_id}`,
    );

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voice_id}`,
      {
        method: "POST",
        headers: {
          Accept: "audio/mpeg",
          "Content-Type": "application/json",
          "xi-api-key": ELEVENLABS_API_KEY,
        },
        body: JSON.stringify({
          text: limitedText,
          model_id: model_id,
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.8,
            style: 0.5,
            use_speaker_boost: true,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      logger.error("ElevenLabs API error:", response.status, errorText);

      return new Response(
        JSON.stringify({
          error: `ElevenLabs API error: ${response.status}`,
          details: errorText,
        }),
        {
          status: response.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const audioBuffer = await response.arrayBuffer();

    // Check audio buffer size to prevent memory issues
    if (audioBuffer.byteLength > 10 * 1024 * 1024) {
      // 10MB limit
      logger.error("Audio buffer too large:", audioBuffer.byteLength);
      return new Response(
        JSON.stringify({
          error: "Generated audio is too large. Please try with shorter text.",
          details: `Audio size: ${
            Math.round(audioBuffer.byteLength / 1024 / 1024)
          }MB`,
        }),
        {
          status: 413,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Use safe base64 conversion
    const audioBase64 = arrayBufferToBase64(audioBuffer);
    const audioUrl = `data:audio/mpeg;base64,${audioBase64}`;

    logger.info(
      `Successfully generated speech for text length: ${limitedText.length}`,
    );

    return new Response(
      JSON.stringify({
        audio_url: audioUrl,
        voice_id: voice_id,
        model_id: model_id,
        text_length: limitedText.length,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    logger.error("Text-to-speech error:", error);
    return new Response(
      JSON.stringify({
        error: "Internal server error",
        message: error.message,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
