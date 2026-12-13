import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Square } from 'lucide-react';
import { cn, PREVIEW_SANDBOX } from '../lib/utils';
import {
  injectPreviewHelper,
  PREVIEW_MEDIA_CONTROLLER_SCRIPT,
  PreviewPlaybackState,
  SILENT_THUMBNAIL_GUARD_SCRIPT,
} from '../lib/previewMedia';

interface PlaybackControlsProps {
  status: PreviewPlaybackState;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  compact?: boolean;
  className?: string;
}

export function PlaybackControls({
  status,
  onPlay,
  onPause,
  onStop,
  compact = false,
  className,
}: PlaybackControlsProps) {
  const btnBase = compact
    ? 'p-1.5 rounded-md transition-all flex items-center justify-center'
    : 'px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all flex items-center gap-1.5';

  return (
    <div
      className={cn('flex items-center gap-1', className)}
      onClick={e => e.stopPropagation()}
    >
      {status !== 'playing' ? (
        <button
          type="button"
          onClick={onPlay}
          title="Play"
          aria-label="Play"
          className={cn(
            btnBase,
            'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/35 border border-emerald-500/30'
          )}
        >
          <Play size={compact ? 12 : 13} className="fill-current" />
          {!compact && <span>Play</span>}
        </button>
      ) : (
        <button
          type="button"
          onClick={onPause}
          title="Pause"
          aria-label="Pause"
          className={cn(
            btnBase,
            'bg-amber-500/20 text-amber-300 hover:bg-amber-500/35 border border-amber-500/30'
          )}
        >
          <Pause size={compact ? 12 : 13} className="fill-current" />
          {!compact && <span>Pause</span>}
        </button>
      )}

      <button
        type="button"
        onClick={onStop}
        disabled={status === 'stopped'}
        title="Stop"
        aria-label="Stop"
        className={cn(
          btnBase,
          status === 'stopped'
            ? 'bg-white/5 text-slate-600 border border-white/5 cursor-not-allowed'
            : 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/35 border border-rose-500/30'
        )}
      >
        <Square size={compact ? 11 : 12} className="fill-current" />
        {!compact && <span>Stop</span>}
      </button>
    </div>
  );
}

interface CodePreviewPlayerProps {
  srcDoc: string;
  title: string;
  className?: string;
  compact?: boolean;
  resetKey?: string | number | null;
}

export default function CodePreviewPlayer({
  srcDoc,
  title,
  className,
  compact = true,
  resetKey,
}: CodePreviewPlayerProps) {
  const [status, setStatus] = useState<PreviewPlaybackState>('stopped');
  const [runNonce, setRunNonce] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    setStatus('stopped');
  }, [resetKey, srcDoc]);

  const isStopped = status === 'stopped';

  const effectiveDoc = useMemo(() => {
    if (!srcDoc) return '';
    return isStopped
      ? injectPreviewHelper(srcDoc, SILENT_THUMBNAIL_GUARD_SCRIPT)
      : injectPreviewHelper(srcDoc, PREVIEW_MEDIA_CONTROLLER_SCRIPT);
  }, [srcDoc, isStopped]);

  const handlePlay = () => {
    if (status === 'paused') {
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'nexnote-preview-control', action: 'play' },
        '*'
      );
      setStatus('playing');
      return;
    }
    setRunNonce(n => n + 1);
    setStatus('playing');
  };

  const handlePause = () => {
    if (status !== 'playing') return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'nexnote-preview-control', action: 'pause' },
      '*'
    );
    setStatus('paused');
  };

  const handleStop = () => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'nexnote-preview-control', action: 'stop' },
      '*'
    );
    setStatus('stopped');
  };

  return (
    <div className={cn('relative w-full h-full bg-[#0a0a0f] overflow-hidden', className)}>
      {effectiveDoc && (
        <iframe
          key={`${isStopped ? 'static' : `run-${runNonce}`}`}
          ref={iframeRef}
          title={title}
          srcDoc={effectiveDoc}
          sandbox={PREVIEW_SANDBOX}
          className={cn(
            'w-full h-full border-none block',
            isStopped && 'pointer-events-none'
          )}
        />
      )}
      <div className="absolute bottom-2 right-2 z-20 flex items-center gap-1.5 px-1.5 py-1 rounded-lg bg-black/75 backdrop-blur-md border border-white/10 shadow-lg">
        <PlaybackControls
          status={status}
          onPlay={handlePlay}
          onPause={handlePause}
          onStop={handleStop}
          compact={compact}
        />
      </div>
    </div>
  );
}
