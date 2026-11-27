import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const { text, voice = "Aria", model = "eleven_turbo_v2_5" } = await req
      .json();

    if (!text) {
      throw new Error("Text is required");
    }

    const ELEVENLABS_API_KEY = Deno.env.get("ELEVENLABS_API_KEY");
    if (!ELEVENLABS_API_KEY) {
      throw new Error("ElevenLabs API key not configured");
    }

    // Voice ID mapping for popular voices
    const voiceMap: Record<string, string> = {
      Aria: "9BWtsMINqrJLrRacOk9x",
      Roger: "CwhRBWXzGAHq8TQ4Fs17",
      Sarah: "EXAVITQu4vr4xnSDxMaL",
      Laura: "FGY2WhTYpPnrIDTdsKH5",
      Charlie: "IKne3meq5aSn9XLyUdCD",
      George: "JBFqnCBsd6RMkjVDRZzb",
      Callum: "N2lVS1w4EtoT3dr4eOWO",
      River: "SAz9YHcvj6GT2YYXdXww",
      Liam: "TX3LPaxmHKxFdv7VOQHJ",
      Charlotte: "XB0fDUnXU5powFXDhCwa",
      Alice: "Xb7hH8MSUJpSbSDYk0k2",
      Matilda: "XrExE9yKIg1WjnnlVkGX",
      Will: "bIHbv24MWmeRgasZH58o",
      Jessica: "cgSgspJ2msm6clMCkdW9",
      Eric: "cjVigY5qzO86Huf0OWal",
      Chris: "iP95p4xoKVk53GoZ742B",
      Brian: "nPczCjzI2devNBz1zQrb",
      Daniel: "onwK4e9ZLuTAKqWW03F9",
      Lily: "pFZP5JQG7iQjIQuC4Bku",
      Bill: "pqHfZKP75CvOlQylNhV4",
    };

    const voiceId = voiceMap[voice] || voiceMap["Aria"]; // Default to Aria

    logger.info(
      `Generating speech for text: "${
        text.substring(0, 50)
      }..." with voice: ${voice} (${voiceId})`,
    );

    // Generate speech from text using ElevenLabs
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      {
        method: "POST",
        headers: {
          Accept: "audio/mpeg",
          "Content-Type": "application/json",
          "xi-api-key": ELEVENLABS_API_KEY,
        },
        body: JSON.stringify({
          text,
          model_id: model,
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
            style: 0.0,
            use_speaker_boost: true,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      logger.error("ElevenLabs API error:", errorText);
      throw new Error(
        `ElevenLabs API error: ${response.status} ${response.statusText}`,
      );
    }

    // Convert audio buffer to base64
    const arrayBuffer = await response.arrayBuffer();
    const base64Audio = btoa(
      String.fromCharCode(...new Uint8Array(arrayBuffer)),
    );

    logger.info(
      `Successfully generated ${arrayBuffer.byteLength} bytes of audio`,
    );

    return new Response(
      JSON.stringify({
        audioContent: base64Audio,
        voice: voice,
        model: model,
        success: true,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    logger.error("Error in text-to-speech-elevenlabs function:", error);
    return new Response(
      JSON.stringify({
        error: error.message,
        success: false,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
