import React from 'react';
import { format } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Code, GripVertical, Pin } from 'lucide-react';
import { Note } from '../types';
import { cn, PREVIEW_SANDBOX } from '../lib/utils';
import { buildSilentThumbnailDoc } from '../lib/previewMedia';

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

interface SortableRecentCardProps {
  note: Note;
  onSelect: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, note: Note) => void;
}

export default function SortableRecentCard({ note, onSelect, onContextMenu }: SortableRecentCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: note.id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 40 : undefined,
  };
  const hasCode = !!(note.code?.html || note.code?.css || note.code?.js);
  const excerpt = stripAndDecodePreview(note.content || '');
  const thumbImg = note.coverImage || note.attachments?.find(a => a.type.startsWith('image/'))?.data;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(note.id)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(note.id); } }}
      onContextMenu={e => { e.preventDefault(); onContextMenu(e, note); }}
      className={cn(
        'group relative text-left rounded-2xl border bg-white/[0.025] p-4 transition-all duration-200 shadow-lg shadow-black/20 flex gap-3.5 items-start select-none cursor-grab active:cursor-grabbing',
        isDragging
          ? 'opacity-80 scale-[1.02] border-cyan-400/60 ring-2 ring-cyan-400/30 shadow-cyan-500/20'
          : 'border-white/[0.07] hover:bg-white/[0.05] hover:border-cyan-400/30 hover:-translate-y-0.5',
      )}
    >
      {(thumbImg || hasCode) && (
        <div className="w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-zinc-900 border border-white/10 shadow-inner">
          {thumbImg ? (
            <img src={thumbImg} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none" />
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
          <div className="flex items-center gap-1.5 min-w-0">
            {note.isPinned && <Pin size={11} className="text-cyan-400 fill-cyan-400 shrink-0" />}
            <h3 className="text-sm font-bold text-white truncate group-hover:text-cyan-300 transition-colors">
              {note.title || 'Untitled note'}
            </h3>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] font-semibold text-zinc-500">
              {format(note.updatedAt, 'MMM d', { locale: enUS })}
            </span>
            <GripVertical size={13} className="text-zinc-600 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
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
    </div>
  );
}
