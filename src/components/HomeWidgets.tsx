import React from 'react';
import { ArrowUpRight, History, Plus, Settings, Sparkles, Trophy } from 'lucide-react';
import { cn, PREVIEW_SANDBOX } from '../lib/utils';
import { buildSilentThumbnailDoc, injectPreviewHelper, SILENT_THUMBNAIL_GUARD_SCRIPT } from '../lib/previewMedia';

export interface TopDesignSlot {
  id: string;
  type?: 'note' | 'community';
  title: string;
  image?: string;
  code?: string | { html?: string; css?: string; js?: string };
}

function buildTopDesignDoc(code: TopDesignSlot['code']): string {
  if (!code) return '';
  if (typeof code === 'string') {
    const raw =
      code.includes('<html') || code.includes('<!DOCTYPE')
        ? code
        : `<!DOCTYPE html><html><body style="margin:0;overflow:hidden;background:transparent;">${code}</body></html>`;
    return injectPreviewHelper(raw, SILENT_THUMBNAIL_GUARD_SCRIPT);
  }
  return buildSilentThumbnailDoc(code.html || '', code.css || '', code.js || '');
}

interface HomeRightWidgetsProps {
  notesCount: number;
  activityHeatmap: number[];
  topDesigns: (TopDesignSlot | null)[];
  onCreateInspiredNote: (label: string) => void;
  onNavigateToProject: (project: TopDesignSlot) => void;
  onEditTopDesignSlot: (index: number) => void;
}

const INSPIRATION_ITEMS = [
  { label: 'Neon UI Component', icon: '✨' },
  { label: 'Glassmorphism Card', icon: '🫧' },
  { label: 'SVG Wave Animation', icon: '🌊' },
];

export function HomeRightWidgets({
  notesCount,
  activityHeatmap,
  topDesigns,
  onCreateInspiredNote,
  onNavigateToProject,
  onEditTopDesignSlot,
}: HomeRightWidgetsProps) {
  return (
    <aside className="space-y-5">
      <div className="rounded-3xl border border-indigo-500/15 bg-gradient-to-br from-indigo-500/[0.07] to-purple-500/[0.02] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-black uppercase tracking-[0.18em] text-zinc-300 flex items-center gap-2">
            <Trophy size={13} className="text-amber-400" /> Top 5 Designs
          </h3>
          <span className="text-[10px] font-medium text-zinc-500">Curated by you</span>
        </div>
        <div className="grid grid-cols-5 gap-2.5">
          {topDesigns.map((p, i) => (
            <div key={i} className="relative group aspect-square">
              {p ? (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigateToProject(p)}
                    title={p.title}
                    className="w-full h-full rounded-xl ring-1 ring-indigo-400/30 bg-[#0B0D17] overflow-hidden hover:ring-cyan-400 transition-all shadow-md block"
                  >
                    {p.image ? (
                      <img src={p.image} alt={p.title} className="w-full h-full object-cover" />
                    ) : p.code ? (
                      <div className="w-full h-full pointer-events-none select-none origin-top-left" style={{ transform: 'scale(0.14)', width: '400px', height: '400px' }}>
                        <iframe title={p.title} sandbox={PREVIEW_SANDBOX} srcDoc={buildTopDesignDoc(p.code)} className="w-full h-full border-none bg-transparent" />
                      </div>
                    ) : (
                      <div className="w-full h-full bg-indigo-600/80 flex items-center justify-center text-xs font-black text-white">
                        {p.title.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={e => { e.stopPropagation(); onEditTopDesignSlot(i); }}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-white text-zinc-900 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
                    title="Edit slot"
                  >
                    <Settings size={10} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onEditTopDesignSlot(i)}
                  title="Pin a design"
                  className="w-full h-full rounded-xl border border-dashed border-white/15 bg-white/[0.02] flex items-center justify-center text-zinc-500 hover:text-white hover:border-indigo-400/50 hover:bg-indigo-500/10 transition-all"
                >
                  <Plus size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-3xl border border-white/[0.07] bg-white/[0.025] p-5 space-y-3">
        <h3 className="text-[11px] font-black uppercase tracking-[0.18em] text-zinc-400 flex items-center gap-2">
          <Sparkles size={13} className="text-purple-400" /> Need Inspiration?
        </h3>
        <div className="space-y-2">
          {INSPIRATION_ITEMS.map(item => (
            <button
              key={item.label}
              type="button"
              onClick={() => onCreateInspiredNote(item.label)}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] hover:bg-white/[0.06] hover:border-purple-400/30 text-left transition-all group"
            >
              <span className="text-base">{item.icon}</span>
              <span className="text-xs font-semibold text-zinc-300 group-hover:text-white transition-colors">{item.label}</span>
              <ArrowUpRight size={13} className="ml-auto text-zinc-600 group-hover:text-purple-300 transition-colors" />
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-3xl border border-white/[0.07] bg-white/[0.025] p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-black uppercase tracking-[0.18em] text-zinc-400 flex items-center gap-2">
            <History size={13} className="text-cyan-400" /> Activity
          </h3>
          <span className="text-[11px] font-bold text-cyan-400">{notesCount} notes</span>
        </div>
        <div className="grid grid-cols-7 gap-2">
          {activityHeatmap.map((value, i) => (
            <div
              key={i}
              className={cn(
                'aspect-square rounded-md transition-colors',
                value > 0.8
                  ? 'bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.45)]'
                  : value > 0.55
                    ? 'bg-cyan-500/45'
                    : 'bg-white/[0.06]',
              )}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}
