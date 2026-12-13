import React from 'react';
import {
  ArrowUpRight,
  Code,
  Download,
  FileText,
  FolderOpen,
  Plus,
  Share2,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { Category, Note } from '../types';
import { cn } from '../lib/utils';
import { HomeRightWidgets, TopDesignSlot } from './HomeWidgets';
import RecentNotesGrid from './RecentNotesGrid';

interface CommunityPreviewPost {
  photoURL?: string;
}

interface HomeDashboardProps {
  notes: Note[];
  categories: Category[];
  communityPosts: CommunityPreviewPost[];
  activityHeatmap: number[];
  topDesigns: (TopDesignSlot | null)[];
  onMouseMove: (e: React.MouseEvent) => void;
  onCreateNote: () => void;
  onCreateCodeNote: () => void;
  onOpenTemplates: () => void;
  onOpenCommunity: (tab: 'trending' | 'challenges') => void;
  onOpenBackup: () => void;
  onSelectNote: (id: string) => void;
  onReorderNotes: (reordered: Note[]) => void;
  onRenameNote: (id: string, title: string) => void;
  onDuplicateNote: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onMoveNote: (id: string, categoryId: string | undefined) => void;
  onTogglePinNote: (id: string) => void;
  onCreateInspiredNote: (label: string) => void;
  onNavigateToProject: (project: TopDesignSlot) => void;
  onEditTopDesignSlot: (index: number) => void;
}

const ACTION_THEMES = {
  cyan: {
    card: 'hover:border-cyan-400/40 hover:shadow-cyan-500/10',
    icon: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
    glow: 'from-cyan-500/15',
  },
  purple: {
    card: 'hover:border-purple-400/40 hover:shadow-purple-500/10',
    icon: 'bg-purple-500/15 text-purple-300 border-purple-500/25',
    glow: 'from-purple-500/15',
  },
  indigo: {
    card: 'hover:border-indigo-400/40 hover:shadow-indigo-500/10',
    icon: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/25',
    glow: 'from-indigo-500/15',
  },
  emerald: {
    card: 'hover:border-emerald-400/40 hover:shadow-emerald-500/10',
    icon: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
    glow: 'from-emerald-500/15',
  },
} as const;

export default function HomeDashboard({
  notes,
  categories,
  communityPosts,
  activityHeatmap,
  topDesigns,
  onMouseMove,
  onCreateNote,
  onCreateCodeNote,
  onOpenTemplates,
  onOpenCommunity,
  onOpenBackup,
  onSelectNote,
  onReorderNotes,
  onRenameNote,
  onDuplicateNote,
  onDeleteNote,
  onMoveNote,
  onTogglePinNote,
  onCreateInspiredNote,
  onNavigateToProject,
  onEditTopDesignSlot,
}: HomeDashboardProps) {
  const sharedCount = notes.filter(n => n.isShared).length;
  const actions = [
    { icon: <Code size={18} />, title: 'Code Editor', desc: 'HTML, CSS & JS with live preview', onClick: onCreateCodeNote, color: 'cyan' as const },
    { icon: <FileText size={18} />, title: 'Rich Text', desc: 'Formatted notes & checklists', onClick: onCreateNote, color: 'purple' as const },
    { icon: <Users size={18} />, title: 'Community', desc: 'Explore & share live creations', onClick: () => onOpenCommunity('trending'), color: 'indigo' as const },
    { icon: <Download size={18} />, title: 'Backup', desc: 'Export or import your vault', onClick: onOpenBackup, color: 'emerald' as const },
  ];

  const stats = [
    { label: 'Notes', value: notes.length, icon: <FileText size={15} className="text-cyan-400" /> },
    { label: 'Categories', value: categories.length, icon: <FolderOpen size={15} className="text-purple-400" /> },
    { label: 'Shared', value: sharedCount, icon: <Share2 size={15} className="text-indigo-400" /> },
  ];

  return (
    <div
      onMouseMove={onMouseMove}
      className="flex-1 min-h-0 hidden md:flex flex-col items-center bg-[#090A0F] relative overflow-y-auto overflow-x-hidden px-6 lg:px-10 py-8 lg:py-10 text-left"
    >
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute top-[-12%] left-[12%] w-[520px] h-[520px] bg-cyan-500/[0.08] rounded-full blur-[130px] animate-fluid-1" />
        <div className="absolute bottom-[-12%] right-[6%] w-[460px] h-[460px] bg-purple-500/[0.09] rounded-full blur-[120px] animate-fluid-2" />
      </div>

      <div className="relative z-10 w-full max-w-6xl shrink-0 space-y-8 pb-16">
        {/* TOP BENTO: HERO + CHALLENGE & STATS */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div className="xl:col-span-8 relative rounded-3xl border border-white/[0.08] bg-gradient-to-br from-white/[0.045] via-white/[0.015] to-transparent p-7 lg:p-9 overflow-hidden flex flex-col justify-between shadow-2xl shadow-black/30">
            <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-500/15 blur-3xl" />
            <div className="space-y-5 relative z-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/20 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                Vault Active
              </div>
              <h1 className="text-4xl lg:text-6xl font-black text-white tracking-tight leading-[1.02]">
                Imagine.{' '}
                <span className="bg-gradient-to-r from-cyan-400 via-sky-400 to-purple-400 bg-clip-text text-transparent">
                  Code.
                </span>{' '}
                Create.
              </h1>
              <p className="text-sm lg:text-[15px] text-zinc-400 max-w-xl leading-relaxed">
                Build notes, interactive HTML/CSS/JS experiments and visual designs in one workspace — with live preview and instant cloud sync.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-7 relative z-10">
              <button
                type="button"
                onClick={onCreateNote}
                className="group relative inline-flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold text-xs uppercase tracking-[0.16em] hover:brightness-110 active:scale-[0.98] transition-all shadow-lg shadow-cyan-500/25"
              >
                <Plus size={16} className="group-hover:rotate-90 transition-transform duration-300" />
                <span>Create new note</span>
              </button>
              <button
                type="button"
                onClick={onOpenTemplates}
                className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-2xl bg-white/[0.04] border border-white/10 text-zinc-200 font-bold text-xs uppercase tracking-[0.16em] hover:bg-white/[0.08] hover:border-white/20 transition-all"
              >
                <Sparkles size={15} className="text-purple-400" />
                <span>From template</span>
              </button>
            </div>
          </div>

          <div className="xl:col-span-4 flex flex-col gap-4">
            <button
              type="button"
              onClick={() => onOpenCommunity('challenges')}
              className="group relative flex-1 rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.12] via-[#0E101A] to-[#0B0D17] p-5 text-left hover:border-amber-400/50 transition-all shadow-xl shadow-amber-500/5 flex flex-col justify-between overflow-hidden"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/25 group-hover:scale-105 transition-transform">
                  <Trophy className="text-white" size={20} />
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/25 text-[10px] font-black uppercase tracking-widest text-amber-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  Live Challenge
                </span>
              </div>
              <div className="pt-4 space-y-1">
                <h2 className="text-xl font-black text-white tracking-tight">
                  Neon Pulse <span className="text-amber-400">#01</span>
                </h2>
                <p className="text-xs text-zinc-400">Submit your best creation to the community showcase</p>
              </div>
              <div className="flex items-center justify-between pt-4 mt-2 border-t border-white/[0.06]">
                <div className="flex -space-x-2">
                  {communityPosts.slice(0, 3).map((p, i) => (
                    <div key={i} className="w-7 h-7 rounded-full border-2 border-[#0B0D17] bg-zinc-800 overflow-hidden">
                      {p.photoURL ? <img src={p.photoURL} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full bg-indigo-500" />}
                    </div>
                  ))}
                </div>
                <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                  Explore <ArrowUpRight size={13} />
                </span>
              </div>
            </button>

            <div className="grid grid-cols-3 gap-3">
              {stats.map(s => (
                <div key={s.label} className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    {s.icon}
                    <span className="text-lg font-black text-white tabular-nums">{s.value}</span>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{s.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* QUICK ACTIONS ROW */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {actions.map(action => {
            const theme = ACTION_THEMES[action.color];
            return (
              <button
                key={action.title}
                type="button"
                onClick={action.onClick}
                className={cn(
                  'group relative rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/[0.045] hover:shadow-xl overflow-hidden',
                  theme.card,
                )}
              >
                <div className={cn('pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b to-transparent opacity-0 group-hover:opacity-100 transition-opacity', theme.glow)} />
                <div className="relative z-10 flex items-start justify-between mb-4">
                  <div className={cn('w-10 h-10 rounded-xl border flex items-center justify-center', theme.icon)}>
                    {action.icon}
                  </div>
                  <ArrowUpRight size={15} className="text-zinc-600 group-hover:text-white group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>
                <h3 className="relative z-10 text-sm font-bold text-white mb-1">{action.title}</h3>
                <p className="relative z-10 text-xs text-zinc-400 leading-relaxed">{action.desc}</p>
              </button>
            );
          })}
        </section>

        {/* MAIN BENTO: RECENT NOTES (LEFT) + WIDGETS (RIGHT) */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8">
            <RecentNotesGrid
              notes={notes}
              categories={categories}
              onSelectNote={onSelectNote}
              onCreateNote={onCreateNote}
              onReorderNotes={onReorderNotes}
              onRenameNote={onRenameNote}
              onDuplicateNote={onDuplicateNote}
              onDeleteNote={onDeleteNote}
              onMoveNote={onMoveNote}
              onTogglePinNote={onTogglePinNote}
            />
          </div>
          <div className="xl:col-span-4">
            <HomeRightWidgets
              notesCount={notes.length}
              activityHeatmap={activityHeatmap}
              topDesigns={topDesigns}
              onCreateInspiredNote={onCreateInspiredNote}
              onNavigateToProject={onNavigateToProject}
              onEditTopDesignSlot={onEditTopDesignSlot}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
