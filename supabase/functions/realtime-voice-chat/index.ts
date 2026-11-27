import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

serve((req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const { headers } = req;
  const upgradeHeader = headers.get("upgrade") || "";

  if (upgradeHeader.toLowerCase() !== "websocket") {
    return new Response("Expected WebSocket connection", { status: 400 });
  }

  const { socket, response } = Deno.upgradeWebSocket(req, {
    protocol: req.headers.get("sec-websocket-protocol") || "",
  });

  const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

  if (!OPENAI_API_KEY) {
    socket.close(1011, "OpenAI API key not configured");
    return response;
  }

  let openAISocket: WebSocket | null = null;

  socket.onopen = () => {
    logger.info("Client WebSocket connected");

    try {
      // Connect to OpenAI Realtime API
      openAISocket = new WebSocket(
        "wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-10-01",
        {
          headers: {
            Authorization: `Bearer ${OPENAI_API_KEY}`,
            "OpenAI-Beta": "realtime=v1",
          },
        },
      );

      openAISocket.onopen = () => {
        logger.info("Connected to OpenAI Realtime API");

        // Send welcome message to client
        socket.send(
          JSON.stringify({
            type: "system",
            content:
              "Voice chat connected. You can now speak or send messages.",
            timestamp: new Date().toISOString(),
          }),
        );
      };

      openAISocket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          logger.info("OpenAI message type:", data.type);

          // Forward OpenAI messages to client
          socket.send(event.data);
        } catch (error) {
          logger.error("Error parsing OpenAI message:", error);
        }
      };

      openAISocket.onerror = (error) => {
        logger.error("OpenAI WebSocket error:", error);
        socket.send(
          JSON.stringify({
            type: "error",
            content: "OpenAI connection error",
            timestamp: new Date().toISOString(),
          }),
        );
      };

      openAISocket.onclose = () => {
        logger.info("OpenAI WebSocket disconnected");
        socket.close();
      };
    } catch (error) {
      logger.error("Failed to connect to OpenAI:", error);
      socket.send(
        JSON.stringify({
          type: "error",
          content: "Failed to connect to AI service",
          timestamp: new Date().toISOString(),
        }),
      );
    }
  };

  socket.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data);
      logger.info("Client message type:", message.type);

      // Forward client messages to OpenAI
      if (openAISocket && openAISocket.readyState === WebSocket.OPEN) {
        openAISocket.send(event.data);
      } else {
        logger.error("OpenAI socket not ready");
        socket.send(
          JSON.stringify({
            type: "error",
            content: "AI service not available",
            timestamp: new Date().toISOString(),
          }),
        );
      }
    } catch (error) {
      logger.error("Error processing client message:", error);
      socket.send(
        JSON.stringify({
          type: "error",
          content: "Failed to process message",
          timestamp: new Date().toISOString(),
        }),
      );
    }
  };

  socket.onclose = () => {
    logger.info("Client WebSocket disconnected");
    if (openAISocket) {
      openAISocket.close();
    }
  };

  socket.onerror = (error) => {
    logger.error("Client WebSocket error:", error);
    if (openAISocket) {
      openAISocket.close();
    }
  };

  return response;
});
