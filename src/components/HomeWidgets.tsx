import React from 'react';
import { format } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { ArrowUpRight, Clock, Code, History, Plus, Settings, Sparkles, Trophy } from 'lucide-react';
import { Note } from '../types';
import { cn, PREVIEW_SANDBOX } from '../lib/utils';
import { buildSilentThumbnailDoc, injectPreviewHelper, SILENT_THUMBNAIL_GUARD_SCRIPT } from '../lib/previewMedia';

export interface TopDesignSlot {
  id: string;
  type?: 'note' | 'community';
  title: string;
  image?: string;
  code?: string | { html?: string; css?: string; js?: string };
}

function stripAndDecodePreview(html: string): string {
  const plain = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  if (plain.startsWith('<svg') || plain.startsWith('<!DOCTYPE') || plain.startsWith('<html')) {
    return 'Interactive HTML / SVG code snippet';
  }
  return plain;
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

interface RecentNotesSectionProps {
  notes: Note[];
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
}

export function RecentNotesSection({ notes, onSelectNote, onCreateNote }: RecentNotesSectionProps) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-black uppercase tracking-[0.2em] text-zinc-400 flex items-center gap-2">
          <Clock size={14} className="text-cyan-400" /> Recent Notes
        </h2>
        <span className="text-[11px] font-semibold text-zinc-500">
          {notes.length} {notes.length === 1 ? 'note' : 'notes'} total
        </span>
      </div>

      {notes.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/10 bg-white/[0.02] p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-zinc-300">No notes yet</p>
          <p className="text-xs text-zinc-500">Create your first note or code snippet to see it here.</p>
          <button
            onClick={onCreateNote}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-xs font-bold hover:bg-cyan-500/25 transition-all"
          >
            <Plus size={14} /> Create note
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {notes.slice(0, 6).map(note => {
            const hasCode = !!(note.code?.html || note.code?.css || note.code?.js);
            const excerpt = stripAndDecodePreview(note.content || '');
            const thumbImg = note.coverImage || note.attachments?.find(a => a.type.startsWith('image/'))?.data;
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => onSelectNote(note.id)}
                className="group text-left rounded-2xl border border-white/[0.07] bg-white/[0.025] hover:bg-white/[0.05] hover:border-cyan-400/30 p-4 transition-all duration-200 hover:-translate-y-0.5 shadow-lg shadow-black/20 flex gap-3.5 items-start"
              >
                {(thumbImg || hasCode) && (
                  <div className="w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-zinc-900 border border-white/10 shadow-inner">
                    {thumbImg ? (
                      <img src={thumbImg} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                    ) : (
                      <iframe
                        title=""
                        srcDoc={buildSilentThumbnailDoc(note.code?.html || '', note.code?.css || '', note.code?.js || '')}
                        sandbox={PREVIEW_SANDBOX}
                        className="w-full h-full border-none pointer-events-none scale-[0.25] origin-top-left"
                        style={{ width: '400%', height: '400%' }}
                        tabIndex={-1}
                      />
                    )}
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white truncate group-hover:text-cyan-300 transition-colors">
                      {note.title || 'Untitled note'}
                    </h3>
                    <span className="text-[10px] font-semibold text-zinc-500 shrink-0">
                      {format(note.updatedAt, 'MMM d', { locale: enUS })}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                    {excerpt || (hasCode ? 'Interactive code project' : 'Empty note...')}
                  </p>
                  <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                    {hasCode && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 text-[10px] font-bold">
                        <Code size={10} /> Code
                      </span>
                    )}
                    {(note.tags || []).slice(0, 2).map(tag => (
                      <span key={tag} className="px-2 py-0.5 rounded-md bg-white/[0.05] text-zinc-300 border border-white/[0.08] text-[10px] font-semibold">
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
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
