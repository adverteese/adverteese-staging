import { useState, useEffect, useRef, useCallback } from 'react';
import { AudioRecorder, encodeAudioForAPI } from '@/utils/audioRecorder';
import { playAudioData, clearAudioQueue, getAudioContext } from '@/utils/audioPlayer';
import logger from '@/lib/logger';
import { env } from '@/lib/env';

interface VoiceMessage {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  isAudio?: boolean;
}

interface VoiceChatContext {
  conversationId?: string;
  metadata?: Record<string, unknown>;
}

interface UseVoiceChatOptions {
  userId?: string;
  context?: VoiceChatContext;
}

const { SUPABASE_URL, FUNCTIONS_URL } = env;

const buildFunctionsWsUrl = (url: string) => {
  try {
    const endpoint = new URL(url);
    if (endpoint.protocol === 'http:') {
      endpoint.protocol = 'ws:';
    } else if (endpoint.protocol === 'https:') {
      endpoint.protocol = 'wss:';
    }

    if (!endpoint.pathname.endsWith('/realtime-voice-chat')) {
      endpoint.pathname = endpoint.pathname.replace(/\/$/, '') + '/realtime-voice-chat';
    }

    return endpoint.toString();
  } catch {
    return null;
  }
};

const wsEndpoint = (() => {
  if (FUNCTIONS_URL) {
    return buildFunctionsWsUrl(FUNCTIONS_URL);
  }

  if (!SUPABASE_URL) {
    return null;
  }

  try {
    const projectRef = new URL(SUPABASE_URL).hostname.split('.')[0];
    return `wss://${projectRef}.functions.supabase.co/realtime-voice-chat`;
  } catch {
    return null;
  }
})();

export const useVoiceChat = ({ userId, context }: UseVoiceChatOptions = {}) => {
  const [messages, setMessages] = useState<VoiceMessage[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<AudioRecorder | null>(null);
  const currentTranscriptRef = useRef<string>('');
  const audioContextRef = useRef<AudioContext | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  // Initialize audio context
  useEffect(() => {
    audioContextRef.current = getAudioContext();
    return () => {
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close();
      }
    };
  }, []);

  // WebSocket connection management
  const connect = useCallback(() => {
    try {
      if (wsRef.current) {
        const state = wsRef.current.readyState;
        if (state === WebSocket.OPEN || state === WebSocket.CONNECTING) {
          logger.info('🔌 WebSocket already connected or connecting');
          return;
        }
        wsRef.current.close();
      }

      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }

      if (!userId) {
        setError('Sign in to use voice chat to unlock real-time conversations.');
        setIsConnected(false);
        return;
      }

      if (!wsEndpoint) {
        setError('Voice chat is not configured yet.');
        setIsConnected(false);
        return;
      }

      logger.info('🔌 Connecting to voice chat WebSocket...');
      setError(null);

      // Use the full URL to the Supabase edge function
      let wsUrl: URL;
      try {
        wsUrl = new URL(wsEndpoint);
      } catch (err) {
        logger.error('❌ Invalid voice chat endpoint', err);
        setError('Voice chat is not configured yet.');
        setIsConnected(false);
        return;
      }

      wsUrl.searchParams.set('userId', userId);
      if (context) {
        wsUrl.searchParams.set('context', encodeURIComponent(JSON.stringify(context)));
      }
      wsRef.current = new WebSocket(wsUrl.toString());

      wsRef.current.onopen = () => {
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }
        logger.info('✅ WebSocket connected');
        setIsConnected(true);
      };

      wsRef.current.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);
          logger.debug('📥 Received message type:', data.type);

          switch (data.type) {
            case 'session.created':
              logger.debug('🎯 Session created');
              break;

            case 'session.updated':
              logger.debug('✅ Session updated');
              break;

            case 'response.audio.delta':
              // Handle audio response chunks
              if (data.delta) {
                setIsPlaying(true);
                const binaryString = atob(data.delta);
                const bytes = new Uint8Array(binaryString.length);
                for (let i = 0; i < binaryString.length; i++) {
                  bytes[i] = binaryString.charCodeAt(i);
                }
                await playAudioData(bytes);
              }
              break;

            case 'response.audio.done':
              logger.debug('🎵 Audio response complete');
              setIsPlaying(false);
              break;

            case 'response.audio_transcript.delta':
              // Handle text transcript chunks
              if (data.delta) {
                currentTranscriptRef.current += data.delta;
              }
              break;

            case 'response.audio_transcript.done':
              // Complete transcript received
              if (currentTranscriptRef.current) {
                const newMessage: VoiceMessage = {
                  id: `msg_${Date.now()}`,
                  type: 'assistant',
                  content: currentTranscriptRef.current,
                  timestamp: new Date(),
                  isAudio: true,
                };

                setMessages((prev) => [...prev, newMessage]);
                currentTranscriptRef.current = '';
              }
              break;

            case 'input_audio_buffer.speech_started':
              logger.debug('🎤 Speech detected');
              break;

            case 'input_audio_buffer.speech_stopped':
              logger.debug('🤐 Speech ended');
              break;

            case 'error':
              logger.error('❌ Server error:', data.error);
              setError(data.error);
              break;

            default:
              logger.debug('📨 Unhandled message type:', data.type);
          }
        } catch (error) {
          logger.error('❌ Error processing message:', error);
        }
      };

      wsRef.current.onerror = (error) => {
        logger.error('❌ WebSocket error:', error);
        setError('Connection error occurred');
      };

      wsRef.current.onclose = (event) => {
        logger.info('🔌 WebSocket closed:', event.code, event.reason);
        setIsConnected(false);
        setIsRecording(false);
        setIsPlaying(false);
        wsRef.current = null;

        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }

        // Attempt to reconnect after a delay
        if (event.code !== 1000 && !reconnectTimeoutRef.current) {
          reconnectTimeoutRef.current = window.setTimeout(() => {
            logger.info('🔄 Attempting to reconnect...');
            reconnectTimeoutRef.current = null;
            if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
              connect();
            }
          }, 3000);
        }
      };
    } catch (error) {
      logger.error('❌ Failed to connect:', error);
      setError('Failed to establish connection');
    }
  }, [context, userId]);

  // Disconnect WebSocket
  const disconnect = useCallback(() => {
    logger.info('🔌 Disconnecting...');

    if (recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
    }

    if (wsRef.current) {
      wsRef.current.close(1000, 'User disconnect');
      wsRef.current = null;
    }

    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    clearAudioQueue();
    setIsConnected(false);
    setIsRecording(false);
    setIsPlaying(false);
  }, []);

  // Start voice recording
  const startRecording = useCallback(async () => {
    if (!isConnected || isRecording) return;

    try {
      logger.info('🎤 Starting voice recording...');

      // Clear any previous audio queue
      clearAudioQueue();

      const recorder = new AudioRecorder((audioData: Float32Array) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          const base64Audio = encodeAudioForAPI(audioData);
          const message = {
            type: 'input_audio_buffer.append',
            audio: base64Audio,
          };
          wsRef.current.send(JSON.stringify(message));
        }
      });

      await recorder.start();
      recorderRef.current = recorder;
      setIsRecording(true);
      setError(null);
    } catch (error) {
      logger.error('❌ Failed to start recording:', error);
      setError('Failed to access microphone');
    }
  }, [isConnected, isRecording]);

  // Stop voice recording
  const stopRecording = useCallback(() => {
    if (!isRecording || !recorderRef.current) return;

    logger.info('🛑 Stopping voice recording...');

    recorderRef.current.stop();
    recorderRef.current = null;
    setIsRecording(false);

    // Commit the audio buffer (let server VAD handle the rest)
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const commitMessage = {
        type: 'input_audio_buffer.commit',
      };
      wsRef.current.send(JSON.stringify(commitMessage));
    }
  }, [isRecording]);

  // Send text message
  const sendTextMessage = useCallback(
    (text: string) => {
      if (!isConnected || !wsRef.current) return;

      logger.info('📤 Sending text message:', text);

      // Add user message to chat
      const userMessage: VoiceMessage = {
        id: `msg_${Date.now()}`,
        type: 'user',
        content: text,
        timestamp: new Date(),
        isAudio: false,
      };
      setMessages((prev) => [...prev, userMessage]);

      // Send to OpenAI
      const event = {
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: text,
            },
          ],
        },
      };

      wsRef.current.send(JSON.stringify(event));
      wsRef.current.send(JSON.stringify({ type: 'response.create' }));
    },
    [isConnected],
  );

  // Clear conversation
  const clearMessages = useCallback(() => {
    setMessages([]);
    currentTranscriptRef.current = '';
    clearAudioQueue();
  }, []);

  // Auto-connect on mount
  useEffect(() => {
    if (!userId) {
      disconnect();
      setError('Sign in to use voice chat to unlock real-time conversations.');
      return undefined;
    }

    connect();
    return () => {
      disconnect();
    };
  }, [connect, disconnect, userId]);

  return {
    messages,
    isConnected,
    isRecording,
    isPlaying,
    error,
    startRecording,
    stopRecording,
    sendTextMessage,
    clearMessages,
    connect,
    disconnect,
  };
};
