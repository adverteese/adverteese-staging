// @ts-nocheck
import React, { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Mic, MicOff, Volume2, VolumeX, Phone, PhoneOff } from 'lucide-react';
import logger from '@/lib/logger';

interface AdData {
  [key: string]: unknown;
}

interface UserProfile {
  role?: string;
  [key: string]: unknown;
}

interface RealtimeVoiceChatProps {
  context?: {
    page?: string;
    adData?: AdData;
    userProfile?: UserProfile;
  };
}

class AudioRecorder {
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  constructor(private onAudioData: (audioData: Float32Array) => void) {}

  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 24000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      this.audioContext = new AudioContext({
        sampleRate: 24000,
      });

      this.source = this.audioContext.createMediaStreamSource(this.stream);
      this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);

      this.processor.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0);
        this.onAudioData(new Float32Array(inputData));
      };

      this.source.connect(this.processor);
      this.processor.connect(this.audioContext.destination);
    } catch (error) {
      logger.error('Error accessing microphone', error);
      throw error;
    }
  }

  stop() {
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
  }
}

// Encode audio for OpenAI Realtime API
const encodeAudioForAPI = (float32Array: Float32Array): string => {
  const int16Array = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const uint8Array = new Uint8Array(int16Array.buffer);
  let binary = '';
  const chunkSize = 0x8000;

  for (let i = 0; i < uint8Array.length; i += chunkSize) {
    const chunk = uint8Array.subarray(i, Math.min(i + chunkSize, uint8Array.length));
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }

  return btoa(binary);
};

// Audio Queue for sequential playback
class AudioQueue {
  private queue: Uint8Array[] = [];
  private isPlaying = false;
  private audioContext: AudioContext;

  constructor(audioContext: AudioContext) {
    this.audioContext = audioContext;
  }

  async addToQueue(audioData: Uint8Array) {
    this.queue.push(audioData);
    if (!this.isPlaying) {
      await this.playNext();
    }
  }

  private async playNext() {
    if (this.queue.length === 0) {
      this.isPlaying = false;
      return;
    }

    this.isPlaying = true;
    const audioData = this.queue.shift()!;

    try {
      const wavData = this.createWavFromPCM(audioData);
      const audioBuffer = await this.audioContext.decodeAudioData(wavData.buffer);

      const source = this.audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.audioContext.destination);

      source.onended = () => this.playNext();
      source.start(0);
    } catch (error) {
      logger.error('Error playing audio', error);
      this.playNext(); // Continue with next segment
    }
  }

  private createWavFromPCM(pcmData: Uint8Array): Uint8Array {
    const int16Data = new Int16Array(pcmData.length / 2);
    for (let i = 0; i < pcmData.length; i += 2) {
      int16Data[i / 2] = (pcmData[i + 1] << 8) | pcmData[i];
    }

    const wavHeader = new ArrayBuffer(44);
    const view = new DataView(wavHeader);

    const writeString = (view: DataView, offset: number, string: string) => {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    };

    const sampleRate = 24000;
    const numChannels = 1;
    const bitsPerSample = 16;
    const blockAlign = (numChannels * bitsPerSample) / 8;
    const byteRate = sampleRate * blockAlign;

    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + int16Data.byteLength, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    writeString(view, 36, 'data');
    view.setUint32(40, int16Data.byteLength, true);

    const wavArray = new Uint8Array(wavHeader.byteLength + int16Data.byteLength);
    wavArray.set(new Uint8Array(wavHeader), 0);
    wavArray.set(new Uint8Array(int16Data.buffer), wavHeader.byteLength);

    return wavArray;
  }
}

const RealtimeVoiceChat: React.FC<RealtimeVoiceChatProps> = ({ context = {} }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<string>('disconnected');

  const wsRef = useRef<WebSocket | null>(null);
  const audioRecorderRef = useRef<AudioRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioQueueRef = useRef<AudioQueue | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, []);

  const connect = async () => {
    try {
      setConnectionStatus('connecting');

      // Initialize audio context
      audioContextRef.current = new AudioContext({ sampleRate: 24000 });
      audioQueueRef.current = new AudioQueue(audioContextRef.current);

      // Connect to OpenAI Realtime API through Supabase edge function
      const ws = new WebSocket(
        'wss://xwemyroexajqexwjzbby.functions.supabase.co/realtime-voice-chat',
      );
      wsRef.current = ws;

      ws.onopen = () => {
        logger.info('WebSocket connected');
        setIsConnected(true);
        setConnectionStatus('connected');

        toast({
          title: 'Connected',
          description: 'Voice chat is ready',
        });
      };

      ws.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);
          logger.debug('Received message', data.type);

          if (data.type === 'response.audio.delta') {
            // Handle audio response
            const binaryString = atob(data.delta);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }

            if (audioQueueRef.current && !isMuted) {
              await audioQueueRef.current.addToQueue(bytes);
              setIsPlaying(true);
            }
          } else if (data.type === 'response.audio.done') {
            setIsPlaying(false);
          } else if (data.type === 'session.created') {
            // Send session configuration
            ws.send(
              JSON.stringify({
                type: 'session.update',
                session: {
                  modalities: ['text', 'audio'],
                  instructions: `You are an expert AI assistant for Adverteese.com, home of the closed-loop AI advertising system that automates Generate -> Deploy -> Measure -> Learn -> Regenerate cycles across Meta, Google, and TikTok.

Current context: ${context.page || 'general'}
${context.userProfile ? `User role: ${context.userProfile.role}` : ''}

Provide helpful advice about:
- Closed-loop creative generation with structured metadata
- Cross-platform deployment managed through Supabase integrations
- Performance measurement (CTR, CPC, ROAS, engagement, view time)
- AI learning loops that surface optimization rules
- Regeneration of higher-performing creatives and campaign strategy

Keep responses conversational and under 30 seconds when speaking.`,
                  voice: 'alloy',
                  input_audio_format: 'pcm16',
                  output_audio_format: 'pcm16',
                  input_audio_transcription: {
                    model: 'whisper-1',
                  },
                  turn_detection: {
                    type: 'server_vad',
                    threshold: 0.5,
                    prefix_padding_ms: 300,
                    silence_duration_ms: 1000,
                  },
                  temperature: 0.8,
                  max_response_output_tokens: 'inf',
                },
              }),
            );
          }
        } catch (error) {
          logger.error('Error processing message', error);
        }
      };

      ws.onerror = (error) => {
        logger.error('WebSocket error', error);
        setConnectionStatus('error');
        toast({
          title: 'Connection Error',
          description: 'Failed to connect to voice chat',
          variant: 'destructive',
        });
      };

      ws.onclose = () => {
        logger.info('WebSocket disconnected');
        setIsConnected(false);
        setConnectionStatus('disconnected');
        setIsRecording(false);
        setIsPlaying(false);
      };
    } catch (error) {
      logger.error('Connection error', error);
      setConnectionStatus('error');
      toast({
        title: 'Error',
        description: 'Failed to initialize voice chat',
        variant: 'destructive',
      });
    }
  };

  const disconnect = () => {
    if (audioRecorderRef.current) {
      audioRecorderRef.current.stop();
      audioRecorderRef.current = null;
    }

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }

    setIsConnected(false);
    setIsRecording(false);
    setIsPlaying(false);
    setConnectionStatus('disconnected');
  };

  const startRecording = async () => {
    if (!wsRef.current || !audioContextRef.current) return;

    try {
      audioRecorderRef.current = new AudioRecorder((audioData) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'input_audio_buffer.append',
              audio: encodeAudioForAPI(audioData),
            }),
          );
        }
      });

      await audioRecorderRef.current.start();
      setIsRecording(true);

      toast({
        title: 'Recording',
        description: 'Speak now...',
      });
    } catch (error) {
      logger.error('Recording error', error);
      toast({
        title: 'Recording Error',
        description: 'Failed to start recording',
        variant: 'destructive',
      });
    }
  };

  const stopRecording = () => {
    if (audioRecorderRef.current) {
      audioRecorderRef.current.stop();
      audioRecorderRef.current = null;
    }
    setIsRecording(false);
  };

  const toggleMute = () => {
    setIsMuted(!isMuted);
    toast({
      title: isMuted ? 'Unmuted' : 'Muted',
      description: isMuted ? 'You can now hear responses' : 'Audio responses are muted',
    });
  };

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>Voice Assistant</span>
          <div
            className={`w-3 h-3 rounded-full ${
              connectionStatus === 'connected'
                ? 'bg-green-500'
                : connectionStatus === 'connecting'
                  ? 'bg-yellow-500'
                  : connectionStatus === 'error'
                    ? 'bg-red-500'
                    : 'bg-gray-400'
            }`}
          />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isConnected ? (
          <Button onClick={connect} disabled={connectionStatus === 'connecting'} className="w-full">
            {connectionStatus === 'connecting' ? (
              <>
                <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full mr-2" />
                Connecting...
              </>
            ) : (
              <>
                <Phone className="h-4 w-4 mr-2" />
                Connect Voice Chat
              </>
            )}
          </Button>
        ) : (
          <div className="space-y-4">
            {/* Recording Controls */}
            <div className="flex items-center justify-center space-x-4">
              <Button
                variant={isRecording ? 'destructive' : 'default'}
                size="lg"
                onClick={isRecording ? stopRecording : startRecording}
                className="rounded-full w-16 h-16"
              >
                {isRecording ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
              </Button>

              <Button
                variant="outline"
                size="lg"
                onClick={toggleMute}
                className="rounded-full w-12 h-12"
              >
                {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </Button>
            </div>

            {/* Status */}
            <div className="text-center space-y-2">
              <p className="text-sm text-muted-foreground">
                {isRecording
                  ? 'Listening...'
                  : isPlaying
                    ? 'Assistant is speaking...'
                    : 'Press mic to speak'}
              </p>

              {isRecording && (
                <div className="flex items-center justify-center space-x-1">
                  <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                  <div
                    className="w-2 h-2 bg-red-500 rounded-full animate-pulse"
                    style={{ animationDelay: '0.2s' }}
                  />
                  <div
                    className="w-2 h-2 bg-red-500 rounded-full animate-pulse"
                    style={{ animationDelay: '0.4s' }}
                  />
                </div>
              )}
            </div>

            {/* Disconnect */}
            <Button variant="outline" onClick={disconnect} className="w-full">
              <PhoneOff className="h-4 w-4 mr-2" />
              Disconnect
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default RealtimeVoiceChat;
