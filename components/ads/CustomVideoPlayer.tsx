import { useEffect, useRef, useState } from 'react';
import { Maximize2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

interface CustomVideoPlayerProps {
  src: string;
  poster?: string | null;
  className?: string;
}

const formatTime = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const rounded = Math.floor(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export const CustomVideoPlayer = ({ src, poster, className }: CustomVideoPlayerProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleTimeUpdate = () => setProgress(video.currentTime);
    const handleLoadedMetadata = () => setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    const handleEnded = () => setIsPlaying(false);

    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('ended', handleEnded);

    return () => {
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('ended', handleEnded);
    };
  }, [src]);

  useEffect(() => {
    setIsPlaying(false);
    setProgress(0);
    setDuration(0);
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = 0;
      video.load();
    }
  }, [src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = isMuted || volume === 0;
    if (volume === 0 && !isMuted) {
      setIsMuted(true);
    }
  }, [volume, isMuted]);

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      void video.play();
    } else {
      video.pause();
    }
  };

  const handleSeek = (value: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(value)) return;
    video.currentTime = value;
    setProgress(value);
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const video = videoRef.current;
    if (video) {
      video.muted = nextMuted;
    }
  };

  const handleVolumeChange = (value: number) => {
    const clamped = Math.min(Math.max(value, 0), 1);
    setVolume(clamped);
    if (clamped > 0 && isMuted) {
      setIsMuted(false);
    }
  };

  const handleFullscreen = () => {
    const container = containerRef.current;
    if (!container) return;
    const isFullscreen = document.fullscreenElement === container;
    if (!isFullscreen && container.requestFullscreen) {
      void container.requestFullscreen();
    } else if (document.exitFullscreen) {
      void document.exitFullscreen();
    }
  };

  const progressPercent = duration > 0 ? Math.min((progress / duration) * 100, 100) : 0;

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative isolate h-full w-full overflow-hidden rounded-lg bg-black shadow-lg',
        className,
      )}
      onClick={handleTogglePlay}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          handleTogglePlay();
        }
      }}
      role="button"
      aria-label="Play or pause video"
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster ?? undefined}
        playsInline
        preload="metadata"
        className="h-full w-full object-cover"
        crossOrigin="anonymous"
      />

      <div
        className={cn(
          'pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200',
          isPlaying ? 'opacity-0' : 'opacity-100',
        )}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={(event) => {
            event.stopPropagation();
            handleTogglePlay();
          }}
          onKeyDown={(event) => event.stopPropagation()}
          className="pointer-events-auto h-16 w-16 rounded-full bg-white/90 text-black shadow-lg transition hover:scale-105"
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
        >
          {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
        </Button>
      </div>

      <div
        className="pointer-events-auto absolute inset-x-0 bottom-0 z-10 flex items-center gap-3 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-4 pb-3 pt-2 text-white"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleTogglePlay}
          className="h-9 w-9 rounded-full bg-white/15 transition hover:bg-white/25"
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
        >
          {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </Button>

        <div className="flex items-center gap-2 text-xs tabular-nums">
          <span aria-label="Current time">{formatTime(progress)}</span>
          <span className="text-white/60">/</span>
          <span aria-label="Video duration">{formatTime(duration)}</span>
        </div>

        <input
          type="range"
          min={0}
          max={duration || 0}
          step="0.1"
          value={Math.min(progress, duration || 0)}
          onChange={(event) => handleSeek(Number(event.target.value))}
          aria-label="Seek video"
          className="mx-2 h-1 flex-1 cursor-pointer accent-white"
          style={{
            background: `linear-gradient(to right, rgba(255,255,255,0.95) ${progressPercent}%, rgba(255,255,255,0.25) ${progressPercent}%)`,
          }}
        />

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleToggleMute}
            className="h-9 w-9 rounded-full bg-white/15 transition hover:bg-white/25"
            aria-label={isMuted || volume === 0 ? 'Unmute video' : 'Mute video'}
          >
            {isMuted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </Button>
          <input
            type="range"
            min={0}
            max={1}
            step="0.05"
            value={volume}
            onChange={(event) => handleVolumeChange(Number(event.target.value))}
            aria-label="Adjust volume"
            className="h-1 w-24 cursor-pointer accent-white"
            style={{
              background: `linear-gradient(to right, rgba(255,255,255,0.95) ${
                volume * 100
              }%, rgba(255,255,255,0.25) ${volume * 100}%)`,
            }}
          />
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleFullscreen}
          className="ml-auto h-9 w-9 rounded-full bg-white/15 transition hover:bg-white/25"
          aria-label="Toggle fullscreen"
        >
          <Maximize2 className="h-5 w-5" />
        </Button>
      </div>
    </div>
  );
};
