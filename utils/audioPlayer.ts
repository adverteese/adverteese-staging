import logger from '@/lib/logger';

export const createWavFromPCM = (pcmData: Uint8Array): Uint8Array => {
  // Ensure PCM data has even length for 16-bit samples
  let alignedData = pcmData;
  if (pcmData.length % 2 !== 0) {
    logger.warn('PCM data length is odd; dropping last byte');
    alignedData = pcmData.slice(0, -1);
  }

  // Convert bytes to 16-bit samples (little endian)
  const int16Data = new Int16Array(alignedData.length / 2);
  for (let i = 0; i < alignedData.length; i += 2) {
    int16Data[i / 2] = (alignedData[i + 1] << 8) | alignedData[i];
  }

  // Create WAV header
  const wavHeader = new ArrayBuffer(44);
  const view = new DataView(wavHeader);

  const writeString = (view: DataView, offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  // WAV header parameters
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;

  // Write WAV header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + int16Data.byteLength, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size
  view.setUint16(20, 1, true); // AudioFormat (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(view, 36, 'data');
  view.setUint32(40, int16Data.byteLength, true);

  // Combine header and data
  const wavArray = new Uint8Array(wavHeader.byteLength + int16Data.byteLength);
  wavArray.set(new Uint8Array(wavHeader), 0);
  wavArray.set(new Uint8Array(int16Data.buffer), wavHeader.byteLength);

  return wavArray;
};

export class AudioQueue {
  private queue: Uint8Array[] = [];
  private isPlaying = false;
  private audioContext: AudioContext;

  constructor(audioContext: AudioContext) {
    this.audioContext = audioContext;
  }

  async addToQueue(audioData: Uint8Array): Promise<void> {
    logger.debug('Adding audio chunk to queue', { size: audioData.length });
    this.queue.push(audioData);
    if (!this.isPlaying) {
      await this.playNext();
    }
  }

  private async playNext(): Promise<void> {
    if (this.queue.length === 0) {
      this.isPlaying = false;
      logger.debug('Audio queue empty, stopping playback');
      return;
    }

    this.isPlaying = true;
    const audioData = this.queue.shift()!;

    try {
      logger.debug('Playing audio chunk', { size: audioData.length });

      // Ensure audio context is running
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }

      const wavData = createWavFromPCM(audioData);
      const wavBuffer = wavData.buffer.slice(0) as ArrayBuffer;
      const audioBuffer = await this.audioContext.decodeAudioData(wavBuffer);

      const source = this.audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.audioContext.destination);

      source.onended = () => {
        logger.debug('Audio chunk finished, playing next');
        this.playNext();
      };

      source.start(0);
    } catch (error) {
      logger.error('Error playing audio chunk', error);
      this.playNext(); // Continue with next segment even if current fails
    }
  }

  clear(): void {
    logger.debug('Clearing audio queue');
    this.queue = [];
    this.isPlaying = false;
  }

  getQueueLength(): number {
    return this.queue.length;
  }
}

// Singleton instance for audio playback
let audioQueueInstance: AudioQueue | null = null;
let audioContextInstance: AudioContext | null = null;

export const getAudioContext = (): AudioContext => {
  if (!audioContextInstance) {
    audioContextInstance = new AudioContext({ sampleRate: 24000 });
  }
  return audioContextInstance;
};

export const playAudioData = async (audioData: Uint8Array): Promise<void> => {
  const audioContext = getAudioContext();

  if (!audioQueueInstance) {
    audioQueueInstance = new AudioQueue(audioContext);
  }

  await audioQueueInstance.addToQueue(audioData);
};

export const clearAudioQueue = (): void => {
  if (audioQueueInstance) {
    audioQueueInstance.clear();
  }
};
