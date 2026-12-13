import React, { useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy } from '@dnd-kit/sortable';
import { Clock, Copy, FolderInput, Image, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import { Category, Note } from '../types';
import { compressCoverImage } from '../lib/utils';
import ContextMenu, { type ContextMenuItem } from './ContextMenu';
import SortableRecentCard from './SortableRecentCard';

interface RecentNotesGridProps {
  notes: Note[];
  categories: Category[];
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onReorderNotes: (reordered: Note[]) => void;
  onRenameNote: (id: string, title: string) => void;
  onDuplicateNote: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onMoveNote: (id: string, categoryId: string | undefined) => void;
  onTogglePinNote: (id: string) => void;
}

export default function RecentNotesGrid({
  notes,
  categories,
  onSelectNote,
  onCreateNote,
  onReorderNotes,
  onRenameNote,
  onDuplicateNote,
  onDeleteNote,
  onMoveNote,
  onTogglePinNote,
}: RecentNotesGridProps) {
  const visible = notes.slice(0, 6);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const [moveMenu, setMoveMenu] = useState<{ x: number; y: number; noteId: string } | null>(null);
  const [coverNoteId, setCoverNoteId] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = visible.findIndex(n => n.id === active.id);
    const newIdx = visible.findIndex(n => n.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    const reorderedVisible = arrayMove(visible, oldIdx, newIdx);
    const rest = notes.slice(6);
    onReorderNotes([...reorderedVisible, ...rest].map((n, i) => ({ ...n, order: i })));
  };

  const openContextMenu = (e: React.MouseEvent, note: Note) => {
    setMoveMenu(null);
    const items: ContextMenuItem[] = [
      {
        label: note.isPinned ? 'Lossa anteckning' : 'Fäst överst',
        icon: <Pin size={14} />,
        onClick: () => onTogglePinNote(note.id),
      },
      {
        label: 'Byt namn',
        icon: <Pencil size={14} />,
        onClick: () => {
          const next = window.prompt('Nytt namn:', note.title);
          if (next !== null) onRenameNote(note.id, next);
        },
      },
      {
        label: 'Duplicera',
        icon: <Copy size={14} />,
        onClick: () => onDuplicateNote(note.id),
      },
      {
        label: 'Byt omslagsbild',
        icon: <Image size={14} />,
        onClick: () => { setCoverNoteId(note.id); coverInputRef.current?.click(); },
      },
      {
        label: 'Flytta till kategori →',
        icon: <FolderInput size={14} />,
        divider: true,
        onClick: () => setMoveMenu({ x: e.clientX, y: e.clientY, noteId: note.id }),
      },
      {
        label: 'Radera (papperskorg)',
        icon: <Trash2 size={14} />,
        danger: true,
        divider: true,
        onClick: () => onDeleteNote(note.id),
      },
    ];
    setCtxMenu({ x: e.clientX, y: e.clientY, items });
  };

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = coverNoteId;
    e.target.value = '';
    setCoverNoteId(null);
    if (!file || !targetId) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const raw = String(reader.result || '');
      const dataUrl = await compressCoverImage(raw, 480, 0.75).catch(() => raw);
      window.dispatchEvent(new CustomEvent('nexnote:coverimage', { detail: { noteId: targetId, dataUrl } }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-xs font-black uppercase tracking-[0.2em] text-zinc-400 flex items-center gap-2">
          <Clock size={14} className="text-cyan-400" /> Recent Notes
        </h2>
        <span className="text-[11px] font-semibold text-zinc-500">
          Drag to reorder · Right-click for menu · {notes.length} total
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
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={visible.map(n => n.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {visible.map(note => (
                <SortableRecentCard key={note.id} note={note} onSelect={onSelectNote} onContextMenu={openContextMenu} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <input ref={coverInputRef} type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" />
      {ctxMenu && <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />}
      {moveMenu && (
        <ContextMenu
          x={moveMenu.x}
          y={moveMenu.y}
          onClose={() => setMoveMenu(null)}
          items={[
            { label: 'Ingen kategori', onClick: () => { onMoveNote(moveMenu.noteId, undefined); setMoveMenu(null); } },
            ...categories.map(cat => ({
              label: cat.name,
              icon: <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: cat.color }} />,
              onClick: () => { onMoveNote(moveMenu.noteId, cat.id); setMoveMenu(null); },
            })),
          ]}
        />
      )}
    </section>
  );
}
