import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { format } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { Plus, Trash2, Download, File as FileIcon, X, Code, Play, Clock, Copy, Check, ClipboardCopy, Sparkles, Package, Zap, Globe, Trophy, History, MousePointer2, User, TrendingUp, Settings, Edit2, Loader2, FileText, Share2, FolderOpen, Users } from 'lucide-react';
import { Note, Attachment, Category } from './types';
import { cn, buildPreviewSrcDoc, compressCoverImage, handleFirestoreError, OperationType, parseNoteCode, parseStoredJson, PREVIEW_SANDBOX } from './lib/utils';
import {
  injectPreviewHelper,
  PREVIEW_MEDIA_CONTROLLER_SCRIPT,
  PreviewPlaybackState,
  SILENT_THUMBNAIL_GUARD_SCRIPT,
} from './lib/previewMedia';
import {
  decodeStoredNoteCode,
  deleteExtraCodeChunks,
  getSaveNoteErrorMessage,
  trimHistoryJson,
  utf8ByteLength,
  writeCodePayloadToFirestore,
} from './lib/noteStorage';
import { PlaybackControls } from './components/CodePreviewPlayer';
import html2canvasAssetUrl from 'html2canvas/dist/html2canvas.min.js?url';
import { auth, db, storage, signInWithGoogle, logout, completeGoogleRedirect, getAuthErrorMessage } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection, doc, setDoc, deleteDoc, onSnapshot,
  query, where, getDocs
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import Sidebar from './components/Sidebar';
import NoteHeader from './components/NoteHeader';
import AttachmentList from './components/AttachmentList';
import ConfirmDialog from './components/ConfirmDialog';
import ShareModal from './components/ShareModal';
import MobileBottomNav from './components/MobileBottomNav';
import StarryBackground from './components/StarryBackground';
import LoginShowcase from './components/LoginShowcase';

// Heavy views, editors and modals are split into their own chunks and loaded on demand.
const RichEditor = lazy(() => import('./components/RichEditor'));
const CodeEditor = lazy(() => import('./components/CodeEditor'));
const SharedNote = lazy(() => import('./components/SharedNote'));
const CommunityView = lazy(() => import('./components/CommunityView'));
const PrivacyPolicy = lazy(() => import('./components/PrivacyPolicy'));
const UserProfilePage = lazy(() => import('./components/UserProfilePage'));
const AIModal = lazy(() => import('./components/AIModal'));
const ExportModal = lazy(() => import('./components/ExportModal'));
const AnimationEditor = lazy(() => import('./components/AnimationEditor'));
const JamSession = lazy(() => import('./components/JamSession'));
const DesignAIModal = lazy(() => import('./components/DesignAIModal'));
const ProjectPickerModal = lazy(() => import('./components/ProjectPickerModal'));
const TrashModal = lazy(() => import('./components/TrashModal'));
const ShortcutsModal = lazy(() => import('./components/ShortcutsModal'));
const BackupModal = lazy(() => import('./components/BackupModal'));
const TemplatePickerModal = lazy(() => import('./components/TemplatePickerModal'));
const LockModal = lazy(() => import('./components/LockModal'));
const CalendarView = lazy(() => import('./components/CalendarView'));
const RealTimeCollaborate = lazy(() => import('./components/RealTimeCollaborate'));

function decodeContent(raw: string): string {
  if (!raw) return '';
  if (raw.startsWith('<!DOCTYPE') || raw.startsWith('<html')) return raw;
  let d = raw.replace(/<p>([\s\S]*?)<\/p>/g, '$1\n');
  d = d.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
       .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&nbsp;/g,' ');
  d = d.replace(/<a[^>]*>(.*?)<\/a>/g,'$1');
  return d.trim();
}
import { useToast } from './hooks/useToast';

let html2canvasSourceCache: Promise<string> | null = null;
function loadHtml2canvasSource() {
  if (!html2canvasSourceCache) {
    html2canvasSourceCache = fetch(new URL(html2canvasAssetUrl, window.location.href)).then(r => {
      if (!r.ok) throw new Error('Screenshot library missing');
      return r.text();
    });
  }
  return html2canvasSourceCache;
}

function codeFingerprint(code?: Note['code'] | null) {
  if (!code) return '';
  return `${code.html || ''}||${code.css || ''}||${code.js || ''}`;
}

function hasPreviewCode(code?: Note['code'] | null) {
  return !!(code && [code.html, code.css, code.js].some(part => (part || '').trim()));
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;

/** Neutral placeholder while a lazily loaded view or editor chunk is fetched. */
function LazyPanelFallback() {
  return (
    <div className="flex w-full items-center justify-center py-8 text-zinc-500">
      <Loader2 size={16} className="animate-spin" />
    </div>
  );
}

interface ConfirmState {
  open: boolean; title: string; message: string; danger?: boolean; confirmLabel?: string; onConfirm: () => void;
}

export default function App() {
  const isDark = true;
  const [user, setUser] = useState<any>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [showPinnedOnly, setShowPinnedOnly] = useState(false);
  const [isTitleCopied, setIsTitleCopied] = useState(false);
  const [isContentCopied, setIsContentCopied] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [activeCodeTab, setActiveCodeTab] = useState<'html' | 'css' | 'js' | 'preview'>('html');
  const [previewPlayback, setPreviewPlayback] = useState<{
    noteId: string | null;
    status: PreviewPlaybackState;
    runNonce: number;
  }>({ noteId: null, status: 'stopped', runNonce: 0 });
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showCommunity, setShowCommunity] = useState(false);
  const [communityTab, setCommunityTab] = useState<'trending' | 'challenges'>('trending');
  const [showProfile, setShowProfile] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [guestSecondsLeft, setGuestSecondsLeft] = useState(60);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const guestTimerRef = useRef<any>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [communityPosts, setCommunityPosts] = useState<any[]>([]);
  const [isCodeCopied, setIsCodeCopied] = useState(false);
  const [isCodeExpanded, setIsCodeExpanded] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState>({ open: false, title: '', message: '', onConfirm: () => {} });
  const [showAiModal, setShowAiModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showAnimationEditor, setShowAnimationEditor] = useState(false);
  const [showJamSession, setShowJamSession] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [showDesignAi, setShowDesignAi] = useState(false);
  const [designAiPrompt, setDesignAiPrompt] = useState('');
  const [topDesigns, setTopDesigns] = useState<any[]>(Array(5).fill(null));
  const [showProjectPicker, setShowProjectPicker] = useState(false);
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const [trash, setTrash] = useState<Note[]>([]);
  const [showTrash, setShowTrash] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showCollaborate, setShowCollaborate] = useState(false);
  const [showLockModal, setShowLockModal] = useState(false);
  const [lockPassword, setLockPassword] = useState('');
  const [lockingNoteId, setLockingNoteId] = useState<string | null>(null);
  const [communityPostId, setCommunityPostId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const activeNoteIdRef = useRef<string | null>(null);
  const autoCoverTimerRef = useRef<number | null>(null);
  const lastCoverFingerprintRef = useRef<Record<string, string>>({});
  const captureInFlightRef = useRef(false);
  const saveTimeoutRef = useRef<Record<string, any>>({});
  const saveChainRef = useRef<Record<string, Promise<void>>>({});
  const noteDraftsRef = useRef<Record<string, Note>>({});
  const pendingCategoriesRef = useRef<Record<string, Category>>({});
  const noteChunkCountsRef = useRef<Record<string, number>>({});
  const decodedCodeCacheRef = useRef<Record<string, { versionKey: string; code: NonNullable<Note['code']> }>>({});
  const decodingInFlightRef = useRef<Record<string, string>>({});
  const notesRef = useRef<Note[]>([]);
  const hasSeenWelcomeRef = useRef(false);
  const { addToast } = useToast();
  // Stable pseudo-random pattern for the activity heatmap; regenerating it on every render made it flicker while typing.
  const activityHeatmap = useMemo(() => Array.from({ length: 35 }, () => Math.random()), []);
  notesRef.current = notes;
  activeNoteIdRef.current = activeNoteId;

  const shareId = new URLSearchParams(window.location.search).get('share');
  if (shareId) return (
    <Suspense fallback={<LazyPanelFallback />}>
      <SharedNote shareId={shareId} />
    </Suspense>
  );

  const activeNote = notes.find(n => n.id === activeNoteId);
  const plainText = activeNote?.content ? activeNote.content.replace(/<[^>]*>/g, ' ') : '';
  const wordCount = plainText.split(/\s+/).filter(Boolean).length;
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  const previewStatus: PreviewPlaybackState =
    previewPlayback.noteId === activeNoteId ? previewPlayback.status : 'stopped';
  const previewRunNonce =
    previewPlayback.noteId === activeNoteId ? previewPlayback.runNonce : 0;
  const isPreviewStopped = previewStatus === 'stopped';

  const previewDoc = React.useMemo(() => {
    const note = (activeNoteId && noteDraftsRef.current[activeNoteId]) || activeNote;
    if (note?.code && hasPreviewCode(note.code)) {
      return buildPreviewSrcDoc(note.code.html || '', note.code.css || '', note.code.js || '', true);
    }
    return '';
  }, [activeNoteId, activeNote?.code?.html, activeNote?.code?.css, activeNote?.code?.js]);

  const effectivePreviewDoc = React.useMemo(() => {
    if (!previewDoc) return '';
    return isPreviewStopped
      ? injectPreviewHelper(previewDoc, SILENT_THUMBNAIL_GUARD_SCRIPT)
      : injectPreviewHelper(previewDoc, PREVIEW_MEDIA_CONTROLLER_SCRIPT);
  }, [previewDoc, isPreviewStopped]);

  const handlePreviewPlay = () => {
    if (previewStatus === 'paused') {
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'nexnote-preview-control', action: 'play' },
        '*'
      );
      setPreviewPlayback(prev => ({ ...prev, noteId: activeNoteId, status: 'playing' }));
      return;
    }
    setPreviewPlayback(prev => ({
      noteId: activeNoteId,
      status: 'playing',
      runNonce: (prev.noteId === activeNoteId ? prev.runNonce : 0) + 1,
    }));
  };

  const handlePreviewPause = () => {
    if (previewStatus !== 'playing') return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'nexnote-preview-control', action: 'pause' },
      '*'
    );
    setPreviewPlayback(prev => ({ ...prev, noteId: activeNoteId, status: 'paused' }));
  };

  const handlePreviewStop = () => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'nexnote-preview-control', action: 'stop' },
      '*'
    );
    setPreviewPlayback(prev => ({ ...prev, noteId: activeNoteId, status: 'stopped' }));
  };

  useEffect(() => {
    let cancelled = false;
    const unsub = onAuthStateChanged(auth, u => {
      if (cancelled) return;
      setUser(u);
      if (u) {
        setIsGuest(false);
        setAuthError(null);
      }
      setIsAuthReady(true);
    });
    // Finish same-origin redirect if present. Never surface stale redirect noise.
    completeGoogleRedirect()
      .then(result => {
        if (!cancelled && result?.user) {
          setUser(result.user);
          setIsGuest(false);
          setAuthError(null);
        }
      })
      .catch(() => {
        /* ignored — incomplete redirects must not block the login screen */
      });
    return () => {
      cancelled = true;
      unsub();
      if (signInTimeoutRef.current) clearTimeout(signInTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isAuthReady || !user) { setNotes([]); setIsLoading(false); return; }
    if (user.isGuest) { setIsLoading(false); return; }
    setIsLoading(true);
    const q = query(collection(db, 'notes'), where('uid', '==', user.uid));
    const unsub = onSnapshot(q, snapshot => {
      const chunksByParent = new Map<string, Map<number, string>>();
      for (const d of snapshot.docs) {
        const data = d.data();
        if (data.isCodeChunk === true && typeof data.parentNoteId === 'string' && typeof data.chunkIndex === 'number') {
          let map = chunksByParent.get(data.parentNoteId);
          if (!map) {
            map = new Map<number, string>();
            chunksByParent.set(data.parentNoteId, map);
          }
          map.set(data.chunkIndex, typeof data.data === 'string' ? data.data : '');
        }
      }

      const pendingDecodes: { id: string; payload: string; encoding: 'gzip-base64' | 'utf8'; versionKey: string }[] = [];
      const loaded: Note[] = [];

      for (const d of snapshot.docs) {
        const data = d.data();
        if (data.isCodeChunk === true) continue;

        const chunkCount = typeof data.codeChunkCount === 'number' ? data.codeChunkCount : 0;
        noteChunkCountsRef.current[d.id] = chunkCount;

        let resolvedCode = parseNoteCode(data.code);
        if (!resolvedCode) {
          let payload = typeof data.codeGz === 'string' ? data.codeGz : '';
          let encoding: 'gzip-base64' | 'utf8' = data.codeEncoding === 'utf8' ? 'utf8' : 'gzip-base64';
          if (!payload && chunkCount > 0) {
            const chunkMap = chunksByParent.get(d.id);
            if (chunkMap && chunkMap.size >= chunkCount) {
              const parts: string[] = [];
              let complete = true;
              for (let i = 0; i < chunkCount; i++) {
                const part = chunkMap.get(i);
                if (part === undefined) { complete = false; break; }
                parts.push(part);
              }
              if (complete) payload = parts.join('');
            }
          } else if (payload) {
            encoding = 'gzip-base64';
          }

          if (payload) {
            const versionKey = `${data.updatedAt || 0}:${encoding}:${payload.length}`;
            if (encoding === 'utf8') {
              resolvedCode = parseNoteCode(payload);
            } else if (decodedCodeCacheRef.current[d.id]?.versionKey === versionKey) {
              resolvedCode = decodedCodeCacheRef.current[d.id].code;
            } else {
              pendingDecodes.push({ id: d.id, payload, encoding, versionKey });
            }
          }
        }

        loaded.push({
          id: d.id, uid: data.uid,
          title: typeof data.title === 'string' ? data.title : '',
          content: typeof data.content === 'string' ? data.content : '',
          attachments: parseStoredJson<Attachment[]>(data.attachments, []),
          code: resolvedCode,
          coverImage: data.coverImage, isPinned: data.isPinned || false,
          tags: data.tags || [], categoryId: data.categoryId,
          isShared: data.isShared || false, shareId: data.shareId,
          history: parseStoredJson<Note['history']>(data.history, []),
          order: data.order ?? 0,
          createdAt: data.createdAt, updatedAt: data.updatedAt,
        });
      }

      setNotes(prev => {
        const serverIds = new Set(loaded.map(n => n.id));
        const merged = loaded.map(serverNote => {
          const prevNote = prev.find(n => n.id === serverNote.id);
          const local = noteDraftsRef.current[serverNote.id] || prevNote;
          if (local && local.updatedAt > serverNote.updatedAt) {
            const localEmpty = !local.code?.html && !local.code?.css && !local.code?.js;
            const serverHasCode = !!(serverNote.code?.html || serverNote.code?.css || serverNote.code?.js);
            if (localEmpty && serverHasCode) {
              delete noteDraftsRef.current[serverNote.id];
              return serverNote;
            }
            return local;
          }
          if (noteDraftsRef.current[serverNote.id] && noteDraftsRef.current[serverNote.id].updatedAt <= serverNote.updatedAt) {
            delete noteDraftsRef.current[serverNote.id];
          }
          if (!serverNote.code && prevNote?.code && pendingDecodes.some(item => item.id === serverNote.id)) {
            return { ...serverNote, code: prevNote.code };
          }
          return serverNote;
        });
        for (const local of prev) {
          if (!serverIds.has(local.id) && noteDraftsRef.current[local.id] && !merged.some(n => n.id === local.id)) {
            merged.push(local);
          }
        }
        for (const [id, draft] of Object.entries(noteDraftsRef.current)) {
          if (!serverIds.has(id) && !merged.some(n => n.id === id)) {
            merged.push(draft);
          }
        }
        const activeNotes = merged.filter(n => !n.isDeleted);
        const trashed = merged.filter(n => n.isDeleted).sort((a, b) => (b.deletedAt || b.updatedAt) - (a.deletedAt || a.updatedAt));
        setTrash(trashed);

        // Välkomstanteckning för nya användare (endast en gång per användare)
        if (!user.isGuest && !hasSeenWelcomeRef.current && activeNotes.length === 0 && trashed.length === 0) {
          hasSeenWelcomeRef.current = true;
          const welcome: Note = {
            id: uuidv4(), uid: user.uid, title: 'Welcome to NexNote 👋',
            content: '<p>This is your first note.</p><p>Try out:<ul><li>Writing in the rich text editor below</li><li>Coding in the HTML/CSS/JS window with a live preview</li><li>Adding tags, attachments and a cover image</li><li>Sharing the note with a public link</li></ul></p>',
            attachments: [], tags: ['welcome'], order: 0,
            createdAt: Date.now(), updatedAt: Date.now(),
          };
          noteDraftsRef.current[welcome.id] = welcome;
          setNotes(prev => [welcome, ...prev]);
          handleSave(welcome).catch(() => {});
        }

        return activeNotes.sort((a, b) => {
          if (a.isPinned && !b.isPinned) return -1;
          if (!a.isPinned && b.isPinned) return 1;
          return b.updatedAt - a.updatedAt;
        });
      });

      for (const item of pendingDecodes) {
        if (decodingInFlightRef.current[item.id] === item.versionKey) continue;
        decodingInFlightRef.current[item.id] = item.versionKey;
        void decodeStoredNoteCode(item.payload, item.encoding)
          .then(loadedCode => {
            if (!loadedCode) return;
            decodedCodeCacheRef.current[item.id] = { versionKey: item.versionKey, code: loadedCode };
            setNotes(prev => prev.map(n => (n.id === item.id && !noteDraftsRef.current[item.id] ? { ...n, code: loadedCode } : n)));
            setTrash(prev => prev.map(n => (n.id === item.id ? { ...n, code: loadedCode } : n)));
          })
          .catch(error => {
            delete decodingInFlightRef.current[item.id];
            handleFirestoreError(error, OperationType.GET, `notes/${item.id}/codeGz`);
          });
      }
      setIsLoading(false);
    }, err => { handleFirestoreError(err, OperationType.LIST, 'notes'); setIsLoading(false); });
    return () => unsub();
  }, [user, isAuthReady]);

  useEffect(() => {
    if (!isAuthReady || !user || user.isGuest) { setCategories([]); return; }
    const q = query(collection(db, 'categories'), where('uid', '==', user.uid));
    const unsub = onSnapshot(q, snapshot => {
      const loaded: Category[] = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Category));
      const serverIds = new Set(loaded.map(c => c.id));
      Object.keys(pendingCategoriesRef.current).forEach(id => {
        if (serverIds.has(id)) delete pendingCategoriesRef.current[id];
      });
      const pending = Object.values(pendingCategoriesRef.current);
      setCategories([...loaded, ...pending].sort((a, b) => a.order - b.order));
    }, err => handleFirestoreError(err, OperationType.LIST, 'categories'));
    return () => unsub();
  }, [user, isAuthReady]);

  useEffect(() => {
    if (!isAuthReady) return;
    const q = query(collection(db, 'community'));
    const unsub = onSnapshot(q, snap => {
      const loaded = snap.docs.map(d => {
        const data = d.data();
        let createdAt = Date.now();
        if (data.createdAt) {
          if (typeof data.createdAt === 'number') createdAt = data.createdAt;
          else if (data.createdAt.toDate) createdAt = data.createdAt.toDate().getTime();
        }
        return {
          id: d.id, ...data, createdAt,
          likes: Array.isArray(data.likes) ? data.likes : [],
          title: typeof data.title === 'string' ? data.title : '',
          displayName: typeof data.displayName === 'string' ? data.displayName : 'Anonym',
        };
      });
      setCommunityPosts(loaded);
    });
    return () => unsub();
  }, [isAuthReady]);

  useEffect(() => {
    const saved = localStorage.getItem(`topDesigns_${user?.uid}`);
    const parsed = saved ? parseStoredJson<unknown>(saved, null) : null;
    setTopDesigns(Array.isArray(parsed) && parsed.length === 5 ? parsed : Array(5).fill(null));
  }, [user?.uid]);

  const handleSelectProject = (project: any) => {
    if (activeSlot === null) return;
    const newTop = [...topDesigns];
    newTop[activeSlot] = project;
    setTopDesigns(newTop);
    localStorage.setItem(`topDesigns_${user?.uid}`, JSON.stringify(newTop));
    setShowProjectPicker(false);
  };

  const handleRemoveProject = () => {
    if (activeSlot === null) return;
    const newTop = [...topDesigns];
    newTop[activeSlot] = null;
    setTopDesigns(newTop);
    localStorage.setItem(`topDesigns_${user?.uid}`, JSON.stringify(newTop));
  };

  const handleNavigateToProject = (p: any) => {
    if (p.type === 'note') {
       setActiveNoteId(p.id);
    } else {
       setCommunityPostId(p.id);
       setCommunityTab('trending');
       setShowCommunity(true);
    }
  };

  // Guest timer
  useEffect(() => {
    if (!isGuest) return;
    setGuestSecondsLeft(60);
    let s = 60;
    guestTimerRef.current = setInterval(() => {
      s--;
      setGuestSecondsLeft(s);
      if (s <= 0) {
        clearInterval(guestTimerRef.current);
        setIsGuest(false);
        setUser(null);
        setNotes([]);
      }
    }, 1000);
    return () => clearInterval(guestTimerRef.current);
  }, [isGuest]);

  const enterGuestMode = () => {
    setIsGuest(true);
    setUser({ uid: 'guest', displayName: 'Guest', email: 'guest@nexnote.app', isGuest: true });
  };

  const signInTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setAuthError(null);
    setIsSigningIn(true);
    
    // Safety timeout — never leave user stuck in signing-in state
    if (signInTimeoutRef.current) clearTimeout(signInTimeoutRef.current);
    signInTimeoutRef.current = setTimeout(() => {
      setIsSigningIn(false);
      setAuthError('Sign-in took too long. Please try again.');
    }, 30000);

    try {
      await signInWithGoogle();
    } catch (error) {
      setAuthError(getAuthErrorMessage(error));
    } finally {
      if (signInTimeoutRef.current) {
        clearTimeout(signInTimeoutRef.current);
        signInTimeoutRef.current = null;
      }
      setIsSigningIn(false);
    }
  };

  const exitGuestMode = () => {
    clearInterval(guestTimerRef.current);
    setIsGuest(false);
    setUser(null);
    setNotes([]);
  };

  const handleLogout = async () => {
    if (isGuest) {
      exitGuestMode();
      return;
    }
    await flushPendingSaves();
    noteDraftsRef.current = {};
    noteChunkCountsRef.current = {};
    decodedCodeCacheRef.current = {};
    decodingInFlightRef.current = {};
    setActiveNoteId(null);
    await logout();
  };

  useEffect(() => {
    const onPageHide = () => { void flushPendingSaves(); };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, []);

  // Online/offline detection
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Reminder checker — fires toast when a reminder is due
  useEffect(() => {
    if (!user || user.isGuest) return;
    const interval = setInterval(() => {
      const now = Date.now();
      notes.forEach(n => {
        if (n.reminderAt && !n.reminderDone && n.reminderAt <= now) {
          addToast(`Reminder: ${n.title || 'Note'}`, 'info');
          markReminderDone(n.id);
        }
      });
    }, 30000);
    return () => clearInterval(interval);
  }, [user, notes, addToast]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') { e.preventDefault(); createNote(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); handleManualSave(); }
      if ((e.ctrlKey || e.metaKey) && e.key === '/') { e.preventDefault(); setShowShortcuts(true); }
      if (e.key === '?') { setShowShortcuts(true); }
      if (e.key === 'Escape') { setActiveNoteId(null); setShowHistory(false); setShowShare(false); setShowShortcuts(false); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [user, activeNoteId, notes]);

  const writeNoteToFirestore = async (note: Note) => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    const now = Date.now();
    const noteData: Record<string, unknown> = {
      uid,
      title: note.title || '',
      content: note.content || '',
      isPinned: note.isPinned || false,
      tags: note.tags || [],
      isShared: note.isShared || false,
      order: note.order ?? 0,
      createdAt: note.createdAt || now,
      updatedAt: note.updatedAt || now,
      isDeleted: note.isDeleted || false,
      deletedAt: note.deletedAt || null,
      attachments: JSON.stringify(note.attachments || []),
    };
    if (note.categoryId) noteData.categoryId = note.categoryId;
    if (note.shareId) noteData.shareId = note.shareId;
    if (note.coverImage) {
      if (note.coverImage.startsWith('data:') && utf8ByteLength(note.coverImage) > 120_000) {
        try {
          noteData.coverImage = await compressCoverImage(note.coverImage, 480, 0.7);
        } catch {
          noteData.coverImage = note.coverImage;
        }
      } else {
        noteData.coverImage = note.coverImage;
      }
    }
    const trimmedHistory = trimHistoryJson(note.history);
    if (trimmedHistory) noteData.history = trimmedHistory;

    const otherFieldsBytes = utf8ByteLength(JSON.stringify(noteData));
    const prevChunkCount = noteChunkCountsRef.current[note.id] || 0;
    const newChunkCount = await writeCodePayloadToFirestore({
      uid,
      note,
      noteData,
      otherFieldsBytes,
      prevChunkCount,
    });
    await setDoc(doc(db, 'notes', note.id), noteData);
    noteChunkCountsRef.current[note.id] = newChunkCount;
  };

  const enqueueSave = async (note: Note) => {
    noteDraftsRef.current[note.id] = note;
    const run = async () => {
      const latest = noteDraftsRef.current[note.id]
        || notesRef.current.find(n => n.id === note.id);
      if (!latest) return;
      await writeNoteToFirestore(latest);
    };
    const chained = (saveChainRef.current[note.id] || Promise.resolve())
      .catch(() => undefined)
      .then(run);
    saveChainRef.current[note.id] = chained.catch(() => undefined);
    await chained;
  };

  const handleSave = async (note: Note) => {
    if (saveTimeoutRef.current[note.id]) {
      clearTimeout(saveTimeoutRef.current[note.id]);
      delete saveTimeoutRef.current[note.id];
    }
    await enqueueSave(note);
  };

  const flushPendingSaves = async () => {
    const ids = Object.keys(saveTimeoutRef.current);
    ids.forEach(id => {
      clearTimeout(saveTimeoutRef.current[id]);
      delete saveTimeoutRef.current[id];
    });
    const toFlush = new Set([...ids, ...Object.keys(noteDraftsRef.current)]);
    await Promise.all(
      [...toFlush].map(id => {
        const note = noteDraftsRef.current[id] || notesRef.current.find(n => n.id === id);
        return note
          ? enqueueSave(note).catch(error => {
              handleFirestoreError(error, OperationType.WRITE, `notes/${id}`);
            })
          : Promise.resolve();
      })
    );
  };

  const handleManualSave = async () => {
    if (!activeNoteId) return;
    if (isGuest || !auth.currentUser) {
      if (isGuest) {
        setIsSaved(true);
        setTimeout(() => setIsSaved(false), 2000);
      } else {
        addToast('You need to be signed in to save.', 'error');
      }
      return;
    }
    let note = noteDraftsRef.current[activeNoteId] || notesRef.current.find(n => n.id === activeNoteId);
    if (!note) {
      addToast('Could not find the note to save.', 'error');
      return;
    }
    if (!note.code && note.content) {
      const rawContent = String(note.content).replace(/<[^>]*>?/gm, (match) => {
        const tag = match.toLowerCase();
        if (tag.startsWith('<p') || tag === '</p>' || tag.startsWith('<div') || tag === '</div>') return '';
        return match;
      }).trim();
      const hasSvg = /<svg/i.test(rawContent);
      const hasHtml = /<html|<!DOCTYPE/i.test(rawContent);
      if (hasSvg || hasHtml) {
        const updatedNote = { ...note, code: { html: rawContent, css: '', js: '' }, content: '', updatedAt: Date.now() };
        note = updatedNote;
        noteDraftsRef.current[note.id] = note;
        setNotes(prev => prev.map(n => n.id === note.id ? note : n));
        setIsCodeExpanded(false);
        setActiveCodeTab('html');
        addToast('Code detected! Moved to preview mode.', 'info');
      }
    }
    setIsSaving(true);
    try {
      await handleSave(note);
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 2000);
    } catch (error) {
      addToast(getSaveNoteErrorMessage(error), 'error');
      handleFirestoreError(error, OperationType.WRITE, `notes/${note.id}`);
    } finally {
      setIsSaving(false);
    }
  };

  const debouncedSave = (note: Note) => {
    noteDraftsRef.current[note.id] = note;
    if (saveTimeoutRef.current[note.id]) clearTimeout(saveTimeoutRef.current[note.id]);
    saveTimeoutRef.current[note.id] = setTimeout(() => {
      delete saveTimeoutRef.current[note.id];
      enqueueSave(note).catch(error => {
        addToast(getSaveNoteErrorMessage(error), 'error');
        handleFirestoreError(error, OperationType.WRITE, `notes/${note.id}`);
      });
    }, 500);
  };

  const createNote = () => {
    if (!user) return;
    const uid = auth.currentUser?.uid || user.uid;
    const n: Note = {
      id: uuidv4(), uid, title: '', content: '', attachments: [],
      categoryId: activeCategoryId || undefined,
      order: notes.length,
      createdAt: Date.now(), updatedAt: Date.now(),
    };
    noteDraftsRef.current[n.id] = n;
    setNotes(prev => [...prev, n]);
    setActiveNoteId(n.id);
    if (!isGuest && auth.currentUser) {
      handleSave(n).catch(error => {
        addToast(getSaveNoteErrorMessage(error), 'error');
        handleFirestoreError(error, OperationType.WRITE, `notes/${n.id}`);
      });
    }
  };

  const updateActiveNote = (updates: Partial<Note>) => {
    if (!activeNoteId || !user) return;
    const note = noteDraftsRef.current[activeNoteId] || notesRef.current.find(n => n.id === activeNoteId);
    if (!note) return;
    const updated = { ...note, ...updates, updatedAt: Date.now() };
    if ('content' in updates && updates.content) {
      const now = Date.now();
      const last = note.history?.[0];
      const timeDiff = last ? now - last.updatedAt : Infinity;
      const charDiff = Math.abs((updates.content?.length || 0) - note.content.length);
      if (timeDiff > 300000 || charDiff > 50) {
        updated.history = [
          { title: note.title, content: note.content, updatedAt: note.updatedAt },
          ...(note.history || []).slice(0, 9),
        ];
      }
    }
    noteDraftsRef.current[updated.id] = updated;
    setNotes(prev => prev.map(n => n.id === updated.id ? updated : n));
    if (isGuest) return;
    debouncedSave(updated);
  };

  /** Marks one specific note's reminder as done (never touches the active-note id). */
  const markReminderDone = (noteId: string) => {
    const note = noteDraftsRef.current[noteId] || notesRef.current.find(n => n.id === noteId);
    if (!note || note.reminderDone) return;
    const updated = { ...note, reminderDone: true, updatedAt: Date.now() };
    noteDraftsRef.current[noteId] = updated;
    setNotes(prev => prev.map(n => (n.id === noteId ? updated : n)));
    if (isGuest || !auth.currentUser) return;
    enqueueSave(updated).catch(error => {
      handleFirestoreError(error, OperationType.WRITE, `notes/${noteId}`);
    });
  };

  const createCategory = async (name: string, color: string) => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      addToast('You need to be signed in to create a category.', 'error');
      return;
    }
    const id = uuidv4();
    const cat: Category = { id, uid, name, color, order: categories.length, createdAt: Date.now() };
    pendingCategoriesRef.current[id] = cat;
    setCategories(prev => [...prev, cat]);
    try {
      await setDoc(doc(db, 'categories', id), cat);
      addToast(`Category "${name}" created.`, 'success');
    } catch (error) {
      delete pendingCategoriesRef.current[id];
      setCategories(prev => prev.filter(c => c.id !== id));
      addToast('Could not create the category.', 'error');
      handleFirestoreError(error, OperationType.CREATE, `categories/${id}`);
    }
  };

  const renameCategory = async (id: string, name: string) => {
    try {
      await setDoc(doc(db, 'categories', id), { name }, { merge: true });
    } catch (error) {
      addToast('Could not rename the category.', 'error');
      handleFirestoreError(error, OperationType.UPDATE, `categories/${id}`);
    }
  };

  const onChangeColor = async (id: string, color: string) => {
    try {
      await setDoc(doc(db, 'categories', id), { color }, { merge: true });
    } catch (error) {
      addToast('Could not update the category.', 'error');
      handleFirestoreError(error, OperationType.UPDATE, `categories/${id}`);
    }
  };

  const deleteCategory = (id: string) => {
    const cat = categories.find(c => c.id === id);
    setConfirm({
      open: true, title: 'Delete category', danger: true, confirmLabel: 'Radera',
      message: `Delete "${cat?.name}"? Notes in this category will not be affected.`,
      onConfirm: async () => {
        setConfirm(c => ({ ...c, open: false }));
        await deleteDoc(doc(db, 'categories', id));
        if (activeCategoryId === id) setActiveCategoryId(null);
        addToast('Category removed.', 'success');
      },
    });
  };

  const enableShare = async () => {
    if (!activeNote) return;
    const shareId = uuidv4();
    updateActiveNote({ isShared: true, shareId });
    addToast('Sharing link enabled.', 'success');
  };

  const disableShare = () => {
    if (!activeNote) return;
    updateActiveNote({ isShared: false, shareId: undefined });
    addToast('Sharing disabled.', 'info');
  };

  const shareUrl = activeNote?.isShared && activeNote.shareId
    ? `${window.location.origin}${window.location.pathname}?share=${activeNote.shareId}`
    : null;

  const handleMouseMove = (e: React.MouseEvent) => {
    const { clientX, clientY } = e;
    const { innerWidth, innerHeight } = window;
    setMousePos({ x: (clientX / innerWidth - 0.5) * 20, y: (clientY / innerHeight - 0.5) * 20 });
  };

  const createInspiredNote = async (prompt: string) => {
    setDesignAiPrompt(prompt);
    setShowDesignAi(true);
  };

  const handleReorderNotes = (reordered: Note[]) => {
    setNotes(prev => {
      const ids = new Set(reordered.map(n => n.id));
      const rest = prev.filter(n => !ids.has(n.id));
      return [...reordered, ...rest];
    });
    reordered.forEach(n => handleSave(n));
  };

  const deleteNote = (id: string) => {
    const noteToDelete = notes.find(n => n.id === id);
    if (!noteToDelete || !user) return;
    setConfirm({
      open: true, title: 'Move to trash', danger: true, confirmLabel: 'Move',
      message: 'The note will be moved to the trash and can be restored later.',
      onConfirm: async () => {
        setConfirm(c => ({ ...c, open: false }));
        try {
          const trashed = { ...noteToDelete, isDeleted: true, deletedAt: Date.now(), updatedAt: Date.now() };
          noteDraftsRef.current[id] = trashed;
          setNotes(prev => prev.filter(n => n.id !== id));
          setTrash(prev => [trashed, ...prev].sort((a, b) => (b.deletedAt || b.updatedAt) - (a.deletedAt || a.updatedAt)));
          if (activeNoteId === id) setActiveNoteId(null);
          await writeNoteToFirestore(trashed);
          addToast('Note moved to the trash.', 'success');
        } catch (err) {
          addToast('Could not move the note to the trash.', 'error');
          handleFirestoreError(err, OperationType.UPDATE, `notes/${id}`);
        }
      },
    });
  };

  const restoreNote = async (id: string) => {
    if (!user) return;
    const note = trash.find(n => n.id === id);
    if (!note) return;
    try {
      const restored = { ...note, isDeleted: false, deletedAt: undefined, updatedAt: Date.now() };
      noteDraftsRef.current[id] = restored;
      setTrash(prev => prev.filter(n => n.id !== id));
      setNotes(prev => [restored, ...prev]);
      if (!activeNoteId) setActiveNoteId(id);
      await writeNoteToFirestore(restored);
      addToast('Note restored.', 'success');
    } catch (err) {
      addToast('Could not restore the note.', 'error');
      handleFirestoreError(err, OperationType.UPDATE, `notes/${id}`);
    }
  };

  const deleteForever = async (id: string) => {
    const noteToDelete = trash.find(n => n.id === id);
    if (!noteToDelete || !user) return;
    setConfirm({
      open: true, title: 'Delete permanently', danger: true, confirmLabel: 'Delete',
      message: 'The note and all its attachments will be permanently deleted. This cannot be undone.',
      onConfirm: async () => {
        setConfirm(c => ({ ...c, open: false }));
        try {
          if (noteToDelete.attachments.length > 0) {
            await Promise.all(noteToDelete.attachments.map(async a => {
              if (a.data.includes('firebasestorage')) {
                try { await deleteObject(ref(storage, `users/${user.uid}/notes/${id}/${a.id}_${a.name}`)); } catch {}
              }
            }));
          }
          await deleteExtraCodeChunks(id, 0, noteChunkCountsRef.current[id] || 0);
          delete noteChunkCountsRef.current[id];
          delete decodedCodeCacheRef.current[id];
          await deleteDoc(doc(db, 'notes', id));
          delete noteDraftsRef.current[id];
          setTrash(prev => prev.filter(n => n.id !== id));
          if (activeNoteId === id) setActiveNoteId(null);
          addToast('Anteckning raderad permanent.', 'success');
        } catch (err) {
          addToast('Kunde inte radera anteckningen.', 'error');
          handleFirestoreError(err, OperationType.DELETE, `notes/${id}`);
        }
      },
    });
  };

  const emptyTrash = async () => {
    if (!user) return;
    setConfirm({
      open: true, title: 'Empty trash', danger: true, confirmLabel: 'Empty',
      message: 'All notes in the trash will be permanently deleted.',
      onConfirm: async () => {
        setConfirm(c => ({ ...c, open: false }));
        try {
          await Promise.all(trash.map(async n => {
            if (n.attachments?.length) {
              await Promise.all(n.attachments.map(async a => {
                if (a.data.includes('firebasestorage')) {
                  try { await deleteObject(ref(storage, `users/${user.uid}/notes/${n.id}/${a.id}_${a.name}`)); } catch { /* already removed */ }
                }
              }));
            }
            await deleteExtraCodeChunks(n.id, 0, noteChunkCountsRef.current[n.id] || 0);
            delete noteChunkCountsRef.current[n.id];
            delete decodedCodeCacheRef.current[n.id];
            await deleteDoc(doc(db, 'notes', n.id));
          }));
          trash.forEach(n => delete noteDraftsRef.current[n.id]);
          setTrash([]);
          addToast('Trash emptied.', 'success');
        } catch (err) {
          addToast('Could not empty the trash.', 'error');
          handleFirestoreError(err, OperationType.DELETE, 'notes/trash');
        }
      },
    });
  };

  const duplicateNote = (note: Note) => {
    if (!user) return;
    const copy: Note = {
      id: uuidv4(), uid: user.uid,
      title: `(Kopia) ${note.title || 'Anteckning'}`,
      content: note.content, attachments: [], categoryId: note.categoryId,
      code: note.code ? { ...note.code } : undefined,
      coverImage: note.coverImage, isPinned: false,
      tags: [...(note.tags || [])],
      order: notes.length,
      createdAt: Date.now(), updatedAt: Date.now(),
    };
    noteDraftsRef.current[copy.id] = copy;
    setNotes(prev => [copy, ...prev]);
    setActiveNoteId(copy.id);
    handleSave(copy).catch(error => {
      addToast('Kunde inte duplicera anteckningen.', 'error');
      handleFirestoreError(error, OperationType.WRITE, `notes/${copy.id}`);
    });
    addToast('Anteckning duplicerad.', 'success');
  };

  const printNote = () => {
    if (!activeNote) return;
    const el = document.createElement('div');
    el.className = 'print-page';
    el.innerHTML = `
      <h1>${escapeHtml(activeNote.title || 'Untitled')}</h1>
      <div class="prose">${activeNote.content}</div>
      ${activeNote.attachments.filter(a => a.type.startsWith('image/')).map(a => `<img src="${a.data}" style="max-width:100%;margin:1rem 0;" alt="${escapeHtml(a.name)}"/>`).join('')}
    `;
    document.body.appendChild(el);
    window.print();
    document.body.removeChild(el);
  };

  const escapeHtml = (text: string) => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

  const downloadNoteAsImage = async () => {
    if (!activeNote) return;
    try {
      const html2canvasSource = await loadHtml2canvasSource();
      const frame = document.createElement('iframe');
      frame.style.cssText = 'display:none;width:720px;height:960px;';
      document.body.appendChild(frame);
      const captureId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const attachmentsHtml = activeNote.attachments.filter(a => a.type.startsWith('image/')).map(a =>
        `<img src="${a.data}" style="max-width:100%;margin:1rem 0;border-radius:8px;" alt="${escapeHtml(a.name)}"/>`
      ).join('');
      const codeHtml = activeNote.code && hasPreviewCode(activeNote.code)
        ? `<details style="margin-top:1.5rem;"><summary style="font-weight:700;">Code preview</summary><iframe src="${'data:text/html;charset=utf-8,' + encodeURIComponent(buildPreviewSrcDoc(activeNote.code.html || '', activeNote.code.css || '', activeNote.code.js || '', false))}" style="width:100%;height:320px;border:none;border-radius:8px;"></iframe></details>`
        : '';
      const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
        body{margin:0;padding:32px;background:#ffffff;color:#1e293b;font-family:'Plus Jakarta Sans',system-ui,sans-serif;}
        h1{font-size:28px;margin:0 0 1rem;line-height:1.3;}
        .content{line-height:1.7;}
        .content p{margin:0.75rem 0;}
      </style></head><body>
        <h1>${escapeHtml(activeNote.title || 'Anteckning')}</h1>
        <div class="content">${activeNote.content}</div>
        ${attachmentsHtml}
        ${codeHtml}
      </body></html>`;
      const win = frame.contentWindow;
      if (!win) throw new Error('Could not open the preview window');
      win.document.open();
      win.document.write(doc + `<script>${html2canvasSource}</script>
        <script>
          window.addEventListener('message', async (ev) => {
            if (!ev.data || ev.data.type !== 'nexnote-capture' || ev.data.captureId !== '${captureId}') return;
            try {
              const canvas = await html2canvas(document.body, { backgroundColor: '#ffffff', scale: 2, logging: false, useCORS: true });
              window.parent.postMessage({ type: 'nexnote-capture-result', captureId: '${captureId}', dataUrl: canvas.toDataURL('image/png', 1.0) }, '*');
            } catch (err) {
              window.parent.postMessage({ type: 'nexnote-capture-result', captureId: '${captureId}', error: String(err && err.message || err) }, '*');
            }
          });
        </script>`);
      win.document.close();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => { window.removeEventListener('message', onMsg); reject(new Error('timeout')); }, 20000);
        const onMsg = (ev: MessageEvent) => {
          if (ev.data?.captureId !== captureId || ev.data?.type !== 'nexnote-capture-result') return;
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          if (ev.data.dataUrl) resolve(ev.data.dataUrl);
          else reject(new Error(ev.data.error || 'Tom bild'));
        };
        window.addEventListener('message', onMsg);
        win.postMessage({ type: 'nexnote-capture', captureId }, '*');
      });
      document.body.removeChild(frame);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${escapeHtml(activeNote.title || 'anteckning').slice(0, 40)}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      addToast('Anteckning nedladdad som bild.', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      addToast(message === 'timeout' ? 'Image rendering took too long.' : 'Could not create the image.', 'error');
    }
  };

  const handleExportNotes = () => {
    if (!user) return;
    const data = {
      exportedAt: Date.now(),
      user: { uid: user.uid, displayName: user.displayName, email: user.email },
      notes: notes.map(n => ({ ...n })),
      trash: trash.map(n => ({ ...n })),
      categories,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexnote-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addToast('Backup downloaded.', 'success');
  };

  const exportNoteAsMarkdown = (note: Note) => {
    const md = [
      `# ${note.title || 'Untitled'}`,
      '',
      `*Exported from NexNote ${new Date().toISOString()}*`,
      '',
      note.content.replace(/<[^>]*>/g, ' ').trim(),
      '',
      note.tags && note.tags.length > 0
        ? `Tags: ${note.tags.map(t => `#${t}`).join(' ')}`
        : '',
      note.code ? `\n---\n\n## Code\n\n\`\`\`html\n${note.code.html}\n\`\`\`\n\n\`\`\`css\n${note.code.css}\n\`\`\`\n\n\`\`\`js\n${note.code.js}\n\`\`\`` : '',
    ].join('\n').trim();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(note.title || 'note').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addToast('Exported as Markdown.', 'success');
  };

  const handleImportNotes = (file: File) => {
    if (!user) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        const notesToImport: Note[] = data.notes || [];
        if (notesToImport.length === 0) { addToast('No notes found in the file.', 'error'); return; }
        let imported = 0;
        for (const n of notesToImport) {
          const importedNote: Note = {
            id: uuidv4(), uid: user.uid,
            title: n.title || 'Imported note',
            content: n.content || '',
            attachments: n.attachments || [],
            categoryId: n.categoryId,
            code: n.code,
            coverImage: n.coverImage,
            tags: n.tags || [],
            order: notes.length + imported,
            createdAt: n.createdAt || Date.now(),
            updatedAt: Date.now(),
          };
          noteDraftsRef.current[importedNote.id] = importedNote;
          await writeNoteToFirestore(importedNote);
          imported++;
        }
        addToast(`${imported} note(s) imported.`, 'success');
      } catch (err) {
        addToast('Could not import the backup.', 'error');
        console.error(err);
      }
    };
    reader.readAsText(file);
  };

  const toggleFocusMode = () => setIsFocusMode(d => {
    const next = !d;
    document.documentElement.classList.toggle('focus-mode', next);
    return next;
  });

  const createFromTemplate = (template: { id: string; title: string; content: string; tags?: string[]; categoryId?: string }) => {
    if (!user) return;
    const n: Note = {
      id: uuidv4(), uid: auth.currentUser?.uid || user.uid, title: template.title, content: template.content,
      attachments: [], tags: template.tags || [], categoryId: template.categoryId || activeCategoryId || undefined,
      order: notes.length, createdAt: Date.now(), updatedAt: Date.now(),
    };
    noteDraftsRef.current[n.id] = n;
    setNotes(prev => [n, ...prev]);
    setActiveNoteId(n.id);
    setShowTemplatePicker(false);
    if (!isGuest && auth.currentUser) handleSave(n).catch(() => {});
    addToast(`Note created from template "${template.title}".`, 'success');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !activeNoteId || !user) return;
    const note = notes.find(n => n.id === activeNoteId);
    if (!note) return;
    const newAttachments: Attachment[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > MAX_FILE_SIZE) { addToast(`${file.name} is too large. Max 5MB.`, 'error'); continue; }
      try {
        const fileId = uuidv4();
        const storageRef = ref(storage, `users/${user.uid}/notes/${activeNoteId}/${fileId}_${file.name}`);
        await uploadBytes(storageRef, file);
        const url = await getDownloadURL(storageRef);
        newAttachments.push({ id: fileId, name: file.name, type: file.type, size: file.size, data: url });
      } catch { addToast(`Could not upload ${file.name}.`, 'error'); }
    }
    if (newAttachments.length > 0) {
      updateActiveNote({ attachments: [...note.attachments, ...newAttachments] });
      addToast(`${newAttachments.length} file(s) uploaded.`, 'success');
    }
    e.target.value = '';
  };

  const removeAttachment = async (attachmentId: string) => {
    const note = notes.find(n => n.id === activeNoteId);
    if (!note || !user) return;
    const a = note.attachments.find(x => x.id === attachmentId);
    if (a?.data.includes('firebasestorage')) {
      try { await deleteObject(ref(storage, `users/${user.uid}/notes/${activeNoteId}/${a.id}_${a.name}`)); } catch {}
    }
    updateActiveNote({ attachments: note.attachments.filter(x => x.id !== attachmentId) });
  };

  const downloadAttachment = (a: Attachment) => {
    const link = document.createElement('a');
    link.href = a.data; link.download = a.name;
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
  };

  const handleCopyCode = async () => {
    const note = notes.find(n => n.id === activeNoteId);
    if (!note?.code) return;
    const combined = `<!-- HTML -->\n${note.code.html}\n\n/* CSS */\n${note.code.css}\n\n// JS\n${note.code.js}`;
    await navigator.clipboard.writeText(combined);
    setIsCodeCopied(true);
    setTimeout(() => setIsCodeCopied(false), 2000);
  };

  const onMoveNote = (noteId: string, categoryId: string | undefined) => {
    const note = notes.find(n => n.id === noteId);
    if (!note) return;
    const updated = { ...note, categoryId, updatedAt: Date.now() };
    setNotes(prev => prev.map(n => n.id === noteId ? updated : n));
    handleSave(updated);
    addToast(categoryId ? 'Note moved.' : 'Category removed from note.', 'success');
  };

  const onRenameNote = (noteId: string, title: string) => {
    const note = notes.find(n => n.id === noteId);
    if (!note) return;
    const updated = { ...note, title, updatedAt: Date.now() };
    setNotes(prev => prev.map(n => n.id === noteId ? updated : n));
    debouncedSave(updated);
  };

  const onMoveManyNotes = (noteIds: string[], categoryId: string | undefined) => {
    noteIds.forEach(id => onMoveNote(id, categoryId));
    addToast(`${noteIds.length} notes moved.`, 'success');
  };

  const onDeleteManyNotes = (noteIds: string[]) => {
    if (!user) return;
    setConfirm({
      open: true, title: 'Flytta till papperskorg', danger: true, confirmLabel: 'Flytta',
      message: `${noteIds.length} anteckning(er) flyttas till papperskorgen.`,
      onConfirm: async () => {
        setConfirm(c => ({ ...c, open: false }));
        try {
          const now = Date.now();
          await Promise.all(noteIds.map(id => {
            const note = notes.find(n => n.id === id);
            if (!note) return Promise.resolve();
            const trashed = { ...note, isDeleted: true, deletedAt: now, updatedAt: now };
            noteDraftsRef.current[id] = trashed;
            return writeNoteToFirestore(trashed);
          }));
          setNotes(prev => prev.filter(n => !noteIds.includes(n.id)));
          setTrash(prev => {
            const moved = noteIds
              .map(id => notes.find(n => n.id === id))
              .filter((n): n is Note => Boolean(n));
            return [...moved, ...prev].sort((a, b) => (b.deletedAt || b.updatedAt) - (a.deletedAt || a.updatedAt));
          });
          if (noteIds.includes(activeNoteId || '')) setActiveNoteId(null);
          addToast(`${noteIds.length} anteckning(er) flyttade till papperskorgen.`, 'success');
        } catch (err) {
          addToast('Kunde inte flytta anteckningarna.', 'error');
          handleFirestoreError(err, OperationType.WRITE, 'notes');
        }
      },
    });
  };

  useEffect(() => {
    const handler = (e: Event) => {
      const { noteId, dataUrl } = (e as CustomEvent).detail;
      const note = notes.find(n => n.id === noteId);
      if (!note) return;
      const updated = { ...note, coverImage: dataUrl, updatedAt: Date.now() };
      setNotes(prev => prev.map(n => n.id === noteId ? updated : n));
      handleSave(updated);
      addToast('Cover image updated.', 'success');
    };
    window.addEventListener('nexnote:coverimage', handler);
    return () => window.removeEventListener('nexnote:coverimage', handler);
  }, [notes]);

  const togglePin = () => { if (!activeNote) return; updateActiveNote({ isPinned: !activeNote.isPinned }); };

  const toggleLock = () => {
    if (!activeNote) return;
    setLockingNoteId(activeNote.id);
    setLockPassword('');
    setShowLockModal(true);
  };

  const handleLockUnlock = (password: string) => {
    if (!activeNote || !lockingNoteId) return;
    if (activeNote.isLocked) {
      // Unlock
      if (activeNote.lockPassword && password === activeNote.lockPassword) {
        updateActiveNote({ isLocked: false, lockPassword: undefined });
        setShowLockModal(false);
        addToast('Note unlocked.', 'success');
      } else {
        addToast('Incorrect password.', 'error');
      }
    } else {
      // Lock
      updateActiveNote({ isLocked: true, lockPassword: password });
      setShowLockModal(false);
      addToast('Note locked.', 'success');
    }
    setLockingNoteId(null);
  };

  const addTag = (tag: string) => {
    if (!activeNote) return;
    const clean = tag.trim().toLowerCase();
    if (!clean || activeNote.tags?.includes(clean)) return;
    updateActiveNote({ tags: [...(activeNote.tags || []), clean] });
    setNewTag('');
  };
  const removeTag = (tag: string) => { if (!activeNote) return; updateActiveNote({ tags: activeNote.tags?.filter(t => t !== tag) }); };
  const restoreVersion = (v: { title: string; content: string }) => {
    if (!activeNote) return;
    updateActiveNote({ title: v.title, content: v.content });
    setShowHistory(false);
    addToast('Version restored.', 'success');
  };
  const toggleCodeEditor = () => {
    const note = notes.find(n => n.id === activeNoteId);
    if (!note) return;
    if (note.code) {
      setConfirm({ open: true, title: 'Remove code', danger: true, message: 'Remove all code?', confirmLabel: 'Ta bort',
        onConfirm: () => { setConfirm(c => ({ ...c, open: false })); updateActiveNote({ code: undefined }); } });
    } else { updateActiveNote({ code: { html: '', css: '', js: '' } }); setActiveCodeTab('html'); }
  };
  const updateCode = (type: 'html' | 'css' | 'js', value: string) => {
    const note = (activeNoteId && noteDraftsRef.current[activeNoteId])
      || notesRef.current.find(n => n.id === activeNoteId);
    if (!note?.code) return;
    updateActiveNote({ code: { ...note.code, [type]: value } });
  };
  const handleCopyTitle = async () => {
    if (!activeNote) return;
    await navigator.clipboard.writeText(activeNote.title);
    setIsTitleCopied(true); setTimeout(() => setIsTitleCopied(false), 2000);
  };
  const handleCopyContent = async () => {
    if (!activeNote) return;
    await navigator.clipboard.writeText(activeNote.content);
    setIsContentCopied(true); setTimeout(() => setIsContentCopied(false), 2000);
  };
  const setNoteCover = (noteId: string, coverImage: string) => {
    const note = noteDraftsRef.current[noteId] || notesRef.current.find(n => n.id === noteId);
    if (!note) return;
    const updated = { ...note, coverImage, updatedAt: Date.now() };
    noteDraftsRef.current[noteId] = updated;
    setNotes(prev => prev.map(n => n.id === noteId ? updated : n));
    if (isGuest || !auth.currentUser) return;
    enqueueSave(updated).catch(error => {
      addToast(getSaveNoteErrorMessage(error), 'error');
      handleFirestoreError(error, OperationType.WRITE, `notes/${noteId}`);
    });
  };

  const persistCoverImage = async (noteId: string, dataUrl: string) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return dataUrl;
    const blob = await (await fetch(dataUrl)).blob();
    const storageRef = ref(storage, `users/${uid}/notes/${noteId}/cover.jpg`);
    await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
    return getDownloadURL(storageRef);
  };

  const capturePreview = async (opts?: { silent?: boolean; noteId?: string | null }) => {
    const silent = opts?.silent ?? false;
    const noteId = opts?.noteId ?? activeNoteIdRef.current;
    const iframe = iframeRef.current;
    const note = (noteId && (noteDraftsRef.current[noteId] || notesRef.current.find(n => n.id === noteId))) || null;
    if (!iframe || !noteId || !note || !hasPreviewCode(note.code)) {
      if (!silent) addToast('Could not find the preview.', 'error');
      return;
    }
    const fingerprint = codeFingerprint(note.code);
    if (silent && lastCoverFingerprintRef.current[noteId] === fingerprint) return;
    if (captureInFlightRef.current) return;

    captureInFlightRef.current = true;
    try {
      await new Promise(r => setTimeout(r, 80));
      if (activeNoteIdRef.current !== noteId) return;
      const win = iframe.contentWindow;
      if (!win) throw new Error('Preview is not ready');

      const html2canvasSource = await loadHtml2canvasSource();
      const captureId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          window.removeEventListener('message', onMsg);
          reject(new Error('timeout'));
        }, 15000);
        function onMsg(event: MessageEvent) {
          const data = event.data;
          if (!data || data.captureId !== captureId) return;
          if (data.type === 'nexnote-capture-pong') return;
          if (data.type !== 'nexnote-capture-result') return;
          window.clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          if (data.dataUrl) resolve(data.dataUrl);
          else reject(new Error(data.error || 'Empty image'));
        }
        window.addEventListener('message', onMsg);
        const payload = {
          type: 'nexnote-capture',
          captureId,
          html2canvasSource,
          width: iframe.clientWidth || 800,
          height: iframe.clientHeight || 350,
        };
        win.postMessage({ type: 'nexnote-capture-ping', captureId }, '*');
        win.postMessage(payload, '*');
        window.setTimeout(() => {
          if (activeNoteIdRef.current === noteId) win.postMessage(payload, '*');
        }, 300);
      });
      if (activeNoteIdRef.current !== noteId) return;
      if (!dataUrl || dataUrl === 'data:,') throw new Error('Empty image');
      const compressed = await compressCoverImage(dataUrl);
      if (activeNoteIdRef.current !== noteId) return;
      setNoteCover(noteId, compressed);
      lastCoverFingerprintRef.current[noteId] = fingerprint;
      try {
        const stored = await persistCoverImage(noteId, compressed);
        if (stored !== compressed && activeNoteIdRef.current === noteId) {
          setNoteCover(noteId, stored);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `notes/${noteId}/cover`);
      }
      if (!silent) addToast('Cover image saved.', 'success');
    } catch (error) {
      if (silent) return;
      const message = error instanceof Error ? error.message : String(error);
      addToast(message === 'timeout'
        ? 'Could not take screenshot. Reload the note and try again.'
        : `Could not take screenshot. ${message}`, 'error');
    } finally {
      captureInFlightRef.current = false;
    }
  };

  const scheduleAutoCover = () => {
    if (autoCoverTimerRef.current) window.clearTimeout(autoCoverTimerRef.current);
    const noteId = activeNoteIdRef.current;
    autoCoverTimerRef.current = window.setTimeout(() => {
      void capturePreview({ silent: true, noteId });
    }, 1100);
  };

  if (!isAuthReady) return <div className="flex h-screen w-full items-center justify-center bg-zinc-50 dark:bg-zinc-950 text-zinc-500">Loading...</div>;

  if (!user) {
    return (
      <div className="flex flex-col md:flex-row h-screen w-full bg-[#0B0D17]">
        <div className="hidden md:flex md:w-1/2 relative bg-[#0B0D17] overflow-hidden">
          <LoginShowcase />
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-8 md:p-16 lg:p-24 relative overflow-hidden bg-[#0B0D17]/30 backdrop-blur-sm">
            <div className="w-full max-w-sm text-center z-10">
               <img src="./logoandtext2.png" alt="NexNote" className="mx-auto mb-12 w-64" />
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isSigningIn}
                className="group w-full py-4 px-6 bg-white/10 border border-white/20 rounded-2xl flex items-center justify-center gap-4 text-white font-semibold transition-all duration-300 hover:border-blue-400/50 hover:shadow-[0_0_30px_rgba(59,130,246,0.35)] relative overflow-hidden ring-1 ring-white/10 disabled:opacity-70 disabled:cursor-wait"
              >
                <div className="w-8 h-8 flex items-center justify-center bg-white/20 rounded-lg">
                  {isSigningIn ? (
                    <Loader2 size={20} className="animate-spin text-blue-500" />
                  ) : (
                  <svg width="20" height="20" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                    <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24s8.955,20,20,20s20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"/>
                    <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"/>
                    <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"/>
                    <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z"/>
                  </svg>
                  )}
                </div>
                <span>{isSigningIn ? 'Opening Google...' : 'Sign in with Google'}</span>
                <div className="absolute inset-0 bg-blue-500/5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"></div>
              </button>
              {authError && (
                <p className="mt-3 text-sm text-red-400 font-medium">{authError}</p>
              )}
              <button
                onClick={enterGuestMode}
                className="w-full mt-3 py-4 px-6 bg-zinc-800 border border-zinc-700 rounded-2xl flex items-center justify-center gap-3 text-zinc-300 font-medium transition-all duration-300 hover:bg-zinc-700 hover:border-zinc-600"
              >
                <span>👁</span>
                <span>Guest Mode</span>
                <span className="text-xs text-zinc-500 ml-1">(1 min demo)</span>
              </button>
              <div className="mt-24">
                <p className="text-sm text-zinc-500 font-medium tracking-wide">
                  By signing in you accept our{' '}
                  <button onClick={() => setShowPrivacy(true)} className="underline hover:text-cyan-400 transition-colors decoration-white/30 underline-offset-4">
                    privacy policy
                  </button>
                </p>
              </div>
           </div>
        </div>
        {showPrivacy && (
          <Suspense fallback={null}>
            <PrivacyPolicy onClose={() => setShowPrivacy(false)} />
          </Suspense>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-[var(--bg-deep)] font-sans overflow-hidden relative" style={{ color: 'var(--text-primary)' }}>
      <StarryBackground />

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed top-0 left-0 right-0 z-[9999] flex items-center justify-center px-4 py-2 bg-amber-600/90 backdrop-blur-sm text-white text-sm font-medium shadow-lg border-b border-amber-400/50">
          <span>⚠️</span>
          <span className="ml-2">You are offline — the app is running in cache mode. Changes will sync when you are back online.</span>
        </div>
      )}

      {/* Guest Mode Timer Banner */}
      {isGuest && (
        <div className="fixed top-0 left-0 right-0 z-[9999] flex items-center justify-center gap-4 px-4 py-2 bg-amber-500/90 backdrop-blur-sm text-white text-sm font-medium shadow-lg border-b border-amber-400/50">
          <div className="flex items-center gap-2">
            <span>👁️</span>
            <span className="font-bold">Guest Mode</span>
            <span className="text-white/70">(Demo)</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock size={14} className="text-white" />
            <span className="font-mono">
              {guestSecondsLeft > 0 ? `Auto logout in ${guestSecondsLeft}s` : 'Time is up!'}
            </span>
          </div>
          <button onClick={exitGuestMode} className="px-3 py-1 bg-white/20 hover:bg-white/30 rounded text-xs font-bold transition-colors">
            Sign out
          </button>
        </div>
      )}
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-cyan-600/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-purple-600/5 rounded-full blur-[120px] pointer-events-none" />

      <Sidebar
        notes={notes} activeNoteId={activeNoteId} searchQuery={searchQuery}
        onSearchChange={setSearchQuery} onSelectNote={setActiveNoteId}
        onCreateNote={createNote} onDeleteNote={deleteNote}
        onLogout={handleLogout} onImageClick={setSelectedImage}
        onReorderNotes={handleReorderNotes}
        categories={categories} activeCategoryId={activeCategoryId}
        onSelectCategory={setActiveCategoryId}
        onCreateCategory={createCategory} onRenameCategory={renameCategory} onDeleteCategory={deleteCategory}
        onMoveNote={onMoveNote} onMoveManyNotes={onMoveManyNotes}
        onDeleteManyNotes={onDeleteManyNotes}
        onRenameNote={onRenameNote} onDuplicateNote={(id) => { const n = notes.find(x => x.id === id); if (n) duplicateNote(n); }}
        onChangeColor={onChangeColor}
        onOpenCommunity={() => { setCommunityTab('trending'); setShowCommunity(true); }}
        onOpenProfile={() => setShowProfile(true)}
        onOpenPrivacy={() => setShowPrivacy(true)}
        onOpenCalendar={() => setShowCalendar(true)}
        onOpenTrash={() => setShowTrash(true)}
        trashCount={trash.length}
        onGoHome={() => setActiveNoteId(null)}
        allPosts={communityPosts}
        user={user}
        isLoading={isLoading}
        isGuest={isGuest}
        activeTag={activeTag}
        onSelectTag={setActiveTag}
        showPinnedOnly={showPinnedOnly}
        onTogglePinnedOnly={() => setShowPinnedOnly(!showPinnedOnly)}
      />

      <div className={cn(
        'flex-1 min-h-0 flex flex-col h-full bg-transparent relative transition-all duration-500 ease-in-out w-full',
        !activeNoteId ? 'translate-x-full md:translate-x-0 hidden md:flex' : 'translate-x-0 flex'
      )}>
        {activeNote ? (
          <>
            <NoteHeader
              note={activeNote} showHistory={showHistory}
              categories={categories} isSaving={isSaving} isSaved={isSaved}
              onBack={() => setActiveNoteId(null)} onTogglePin={togglePin}
              onToggleHistory={() => setShowHistory(s => !s)}
              onImageClick={() => imageInputRef.current?.click()}
              onFileClick={() => fileInputRef.current?.click()}
              onToggleCode={toggleCodeEditor}
              onShare={() => setShowShare(true)}
              onSave={handleManualSave}
              onCategoryChange={categoryId => updateActiveNote({ categoryId })}
              onPrint={printNote}
              onDuplicate={() => activeNote && duplicateNote(activeNote)}
              onToggleFocus={toggleFocusMode}
              onDownloadImage={downloadNoteAsImage}
              isFocusMode={isFocusMode}
              wordCount={wordCount}
              readingTime={readingTime}
              onSetReminder={(reminderAt) => {
                if (!activeNote) return;
                updateActiveNote({ reminderAt: reminderAt ?? undefined, reminderDone: false });
              }}
              onToggleLock={toggleLock}
            />

            <input type="file" ref={imageInputRef} onChange={handleFileUpload} className="hidden" accept="image/*" multiple />
            <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" multiple />

            <div className="flex-1 overflow-y-auto p-4 md:p-8 lg:px-12 max-w-5xl mx-auto w-full flex flex-col relative no-scrollbar">
              {showHistory && (
                <div className="absolute right-4 top-4 w-80 glass-panel border border-white/10 rounded-2xl shadow-2xl z-30 flex flex-col max-h-[80%] overflow-hidden">
                  <div className="p-4 border-b border-white/5 flex items-center justify-between bg-white/5">
                    <div className="flex items-center gap-2">
                      <Clock size={14} />
                      <span className="text-xs font-black uppercase tracking-widest text-slate-400">History ({activeNote.history?.length || 0})</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => {
                        if (!activeNote) return;
                        const manualVersion = { title: activeNote.title, content: activeNote.content, updatedAt: Date.now() };
                        updateActiveNote({ history: [manualVersion, ...(activeNote.history || [])].slice(0, 10) });
                        setShowHistory(false);
                        addToast('Version skapad.', 'success');
                      }} className="text-[10px] text-cyan-400 font-bold hover:text-cyan-300 flex items-center gap-1">
                        <Plus size={12} /> Ny version
                      </button>
                      <button onClick={() => setShowHistory(false)} className="text-slate-500 hover:text-white"><X size={16} /></button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-2 no-scrollbar">
                    {(!activeNote.history || activeNote.history.length === 0) ? (
                      <div className="flex flex-col items-center justify-center py-12 text-xs text-slate-600 font-medium italic space-y-2">
                        <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center mb-2"><Clock size={16} /></div>
                        <div>No saved versions yet</div>
                        <div className="text-[10px] text-zinc-500">Versions are saved automatically on major changes</div>
                      </div>
                    ) : activeNote.history.map((v, i) => (
                      <div key={i} className="p-3 rounded-xl border border-white/5 hover:bg-white/5 group transition-colors cursor-pointer" onClick={() => restoreVersion(v)}>
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="text-[10px] text-cyan-400 font-black tracking-widest uppercase">{format(v.updatedAt, 'MMM d, HH:mm', { locale: enUS })}</div>
                          <span className="text-[10px] text-zinc-500 font-bold">v.{i + 1}</span>
                        </div>
                        <div className="text-xs font-semibold truncate mb-1 text-slate-200">{v.title || 'Untitled'}</div>
                        <div className="text-[9px] text-zinc-500 mt-1">{v.content.replace(/<[^>]*>/g, '').slice(0, 80)}{v.content.replace(/<[^>]*>/g, '').length > 80 ? '...' : ''}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="relative pl-0 flex-1 flex flex-col">
                <div className="relative flex items-start group mb-6">
                  <button onClick={handleCopyTitle} className="absolute -left-12 top-1.5 p-2 text-slate-600 hover:text-white opacity-0 group-hover:opacity-100 transition-all rounded-xl hover:bg-white/5">
                    {isTitleCopied ? <Check size={20} className="text-cyan-400" /> : <Copy size={20} />}
                  </button>
                  <input
                    type="text" value={activeNote.title}
                    onChange={e => updateActiveNote({ title: e.target.value })}
                    placeholder="Title of your creation"
                    className="w-full text-4xl md:text-5xl font-black text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] border-none outline-none bg-transparent tracking-tighter"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 mb-8 text-sm">
                  {activeNote.tags?.map(tag => (
                    <span key={tag} className="flex items-center gap-2 px-3 py-1 bg-cyan-400/10 text-cyan-400 rounded-full text-[11px] font-bold border border-cyan-400/20">
                      {tag}
                      <button onClick={() => removeTag(tag)} className="hover:text-white"><X size={12} /></button>
                    </span>
                  ))}
                  <div className="flex items-center gap-2 px-3 py-1 bg-white/5 text-slate-500 rounded-full border border-white/5">
                    <Plus size={12} />
                    <input
                      type="text" placeholder="Add tag..." value={newTag}
                      onChange={e => setNewTag(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && addTag(newTag)}
                      className="bg-transparent border-none outline-none text-[11px] font-bold placeholder:text-slate-700 w-24 focus:w-32 transition-all"
                    />
                  </div>
                </div>

                {activeNote.code && (
                  <div className="mb-8 flex flex-col gap-4">
                    <div className="glass-panel border border-white/10 rounded-2xl overflow-hidden shadow-xl bg-white flex flex-col">
                      <div className="flex items-center justify-between bg-zinc-900 px-4 py-2 border-b border-white/5">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                          <Play size={14} className="text-purple-400" /> Live Preview
                        </span>
                        <PlaybackControls
                          status={previewStatus}
                          onPlay={handlePreviewPlay}
                          onPause={handlePreviewPause}
                          onStop={handlePreviewStop}
                        />
                      </div>
                      <div className="h-[350px] bg-white relative">
                        {effectivePreviewDoc && (
                          <iframe
                            key={`${activeNoteId || 'preview'}-${isPreviewStopped ? 'static' : `run-${previewRunNonce}`}`}
                            ref={iframeRef}
                            title="Preview"
                            srcDoc={effectivePreviewDoc}
                            onLoad={scheduleAutoCover}
                            className={cn('w-full h-full border-none', isPreviewStopped && 'pointer-events-none')}
                            sandbox={PREVIEW_SANDBOX}
                          />
                        )}
                      </div>
                    </div>

                    <div className="glass-panel border border-white/10 rounded-2xl overflow-hidden shadow-xl flex flex-col">
                      <div className="flex items-center justify-between bg-white/5 px-2 border-b border-white/5">
                        <div className="flex items-center">
                          {isCodeExpanded ? (
                            (['html', 'css', 'js'] as const).map(tab => (
                              <button key={tab} onClick={() => setActiveCodeTab(tab)}
                                className={cn('px-6 py-4 text-[10px] font-black uppercase tracking-[0.2em] transition-all border-b-2 whitespace-nowrap',
                                  activeCodeTab === tab ? 'border-cyan-400 text-cyan-400 bg-cyan-400/5' : 'border-transparent text-slate-500 hover:text-slate-300'
                                )}>{tab}</button>
                            ))
                          ) : (
                            <div className="px-4 py-3 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-400 flex items-center gap-2">
                              <Code size={14} /> Code Snippet (HTML)
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 mr-2">
                          {isCodeExpanded && (
                            <button onClick={handleCopyCode} className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-white glass-card rounded-lg hover:neon-border-cyan transition-all">
                              {isCodeCopied ? <Check size={12} className="text-cyan-400" /> : <ClipboardCopy size={12} />}
                              {isCodeCopied ? 'Copied!' : 'Copy'}
                            </button>
                          )}
                          <button onClick={() => { setIsCodeExpanded(!isCodeExpanded); if (!isCodeExpanded && activeCodeTab === 'preview') setActiveCodeTab('html'); }} className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest text-cyan-400 hover:bg-cyan-400/10 rounded-full border border-cyan-400/20 transition-all">
                              {isCodeExpanded ? 'Hide Code' : 'Show More Code'}
                            </button>
                            {isCodeExpanded && (
                              <>
                                <button onClick={() => setShowAiModal(true)} className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-white bg-gradient-to-r from-cyan-500 to-blue-600 rounded-lg shadow-lg shadow-cyan-500/20 hover:scale-105 active:scale-95 transition-all">
                                  <Sparkles size={12} /> AI Assist
                                </button>
                                <button onClick={() => setShowExportModal(true)} className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-zinc-300 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 hover:text-white transition-all">
                                  <Package size={12} /> Pro Export
                                </button>
                                <button onClick={() => setShowAnimationEditor(true)} className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-purple-400 bg-purple-400/5 border border-purple-500/20 rounded-lg hover:bg-purple-500/10 transition-all">
                                  <Zap size={12} /> Motion
                                </button>
                                <button onClick={() => setShowJamSession(true)} className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-400 bg-emerald-400/5 border border-emerald-500/20 rounded-lg hover:bg-emerald-500/10 transition-all">
                                  <Globe size={12} /> Jam
                                </button>
                                <button onClick={() => activeNote && exportNoteAsMarkdown(activeNote)} className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-indigo-400 bg-indigo-400/5 border border-indigo-500/20 rounded-lg hover:bg-indigo-500/10 transition-all">
                                  <FileText size={12} /> Markdown
                                </button>
                                <button onClick={() => { setShowCollaborate(true); }} className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-purple-400 bg-purple-400/5 border border-purple-500/20 rounded-lg hover:bg-purple-500/10 transition-all">
                                  <User size={12} /> Samarbete
                                </button>
                              </>
                            )}
                          <button onClick={toggleCodeEditor} className="p-2 text-slate-500 hover:text-red-400 transition-colors"><X size={18} /></button>
                        </div>
                      </div>
                      
                      <div className={cn('bg-[#0E111C] relative transition-all duration-300', isCodeExpanded ? 'h-[500px]' : 'h-[120px]')}>
                        {(!isCodeExpanded || activeCodeTab !== 'preview') && (
                          <Suspense fallback={<LazyPanelFallback />}>
                            <CodeEditor 
                              key={`${activeNoteId}-${isCodeExpanded ? activeCodeTab : 'snippet'}`} 
                              value={isCodeExpanded ? (activeCodeTab === 'preview' ? '' : (activeNote.code[activeCodeTab] || '')) : (activeNote.code.html || '')} 
                              language={isCodeExpanded ? (activeCodeTab === 'preview' ? 'html' : activeCodeTab) : 'html'} 
                              onChange={val => updateCode(isCodeExpanded ? (activeCodeTab === 'preview' ? 'html' : activeCodeTab) : 'html', val)} 
                            />
                          </Suspense>
                        )}
                        {!isCodeExpanded && (
                          <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0E111C] to-transparent pointer-events-none" />
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="relative flex-1 flex flex-col group min-h-[400px]">
                  <button onClick={handleCopyContent} className="absolute -left-12 top-0 p-2 text-slate-600 hover:text-[var(--text-primary)] opacity-0 group-hover:opacity-100 transition-all rounded-xl hover:bg-[var(--bg-panel-hover)] z-10">
                    {isContentCopied ? <Check size={18} className="text-cyan-400" /> : <Copy size={18} />}
                  </button>
                  <Suspense fallback={<LazyPanelFallback />}>
                    <RichEditor content={activeNote.content} onChange={val => updateActiveNote({ content: val })} isDark={isDark} />
                  </Suspense>
                </div>

                <AttachmentList attachments={activeNote.attachments} onDownload={downloadAttachment} onRemove={removeAttachment} onImageClick={setSelectedImage} />
              </div>
            </div>
          </>
        ) : (
          <div
            onMouseMove={handleMouseMove}
            className="flex-1 min-h-0 flex flex-col items-center justify-start py-12 px-8 hidden md:flex text-center bg-[#090A0F] relative overflow-y-auto overflow-x-hidden"
          >

             {/* Animated Background Orbs */}
             <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
               <div className="absolute top-[-10%] left-[-10%] w-[600px] h-[600px] bg-cyan-500/10 rounded-full blur-[120px] animate-fluid-1" />
               <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-purple-500/10 rounded-full blur-[100px] animate-fluid-2" />
               <div className="absolute top-[30%] left-[50%] w-[300px] h-[300px] bg-indigo-500/10 rounded-full blur-[80px] animate-float" />
             </div>

             <div className="relative z-10 w-full max-w-6xl shrink-0 pb-12 flex flex-col items-center">
                
                {/* 1. Global Challenge Widget (Top Spotlight) */}
                <button 
                  onClick={() => { setCommunityTab('challenges'); setShowCommunity(true); }}
                  className="group relative mb-12 p-1 rounded-3xl overflow-hidden hover:scale-105 transition-all shadow-2xl active:scale-95"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-yellow-500/20 via-amber-500/10 to-yellow-500/20 animate-pulse" />
                  <div className="relative bg-[#0B0D17] border border-yellow-500/20 rounded-3xl px-8 py-5 flex items-center gap-6">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-yellow-500 to-amber-600 flex items-center justify-center shadow-lg shadow-yellow-500/30 group-hover:rotate-6 transition-transform">
                      <Trophy className="text-white" size={24} />
                    </div>
                    <div className="text-left">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-black uppercase tracking-widest text-yellow-500">Live Challenge</span>
                        <div className="w-1.5 h-1.5 rounded-full bg-yellow-500 animate-pulse" />
                      </div>
                      <h3 className="text-xl font-black text-white italic tracking-tight">Neon Pulse <span className="text-yellow-400">#01</span></h3>
                      <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mt-1">Submit your design for a chance to win</p>
                    </div>
                    <div className="ml-auto flex -space-x-3">
                       {communityPosts.slice(0, 3).map((p, i) => (
                         <div key={i} className="w-8 h-8 rounded-full border-2 border-[#0B0D17] bg-zinc-800 overflow-hidden shadow-xl">
                            {p.photoURL ? <img src={p.photoURL} alt="" /> : <div className="w-full h-full bg-indigo-500" />}
                         </div>
                       ))}
                    </div>
                  </div>
                </button>

                {/* HERO SECTION */}
                <div className="flex flex-col lg:flex-row items-center lg:items-start justify-between w-full gap-8 px-4 lg:px-0">
                  
                  {/* LEFT: Hero Content */}
                  <div className="flex-1 flex flex-col items-center lg:text-left lg:items-start">
                    <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/5 border border-white/10 rounded-full text-[10px] font-black uppercase tracking-widest text-cyan-400 mb-6">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                      <span>Vault Active</span>
                    </div>
                    
                    <h1 className="text-5xl md:text-7xl font-black text-[var(--text-primary)] tracking-tighter mb-4 leading-none italic">
                      Imagine.<br />
                      <span className="bg-gradient-to-r from-cyan-400 to-purple-500 bg-clip-text text-transparent">Code.</span> Create.
                    </h1>
                    <p className="text-[var(--text-secondary)] text-base font-medium max-w-lg leading-relaxed mb-8 lg:mb-0">
                      Build beautiful notes, code snippets and designs. All in one place — with live preview and cloud sync.
                    </p>

                    <div className="flex flex-wrap gap-3 justify-center lg:justify-start mt-2">
                      <button
                        onClick={createNote}
                        className="group relative flex items-center gap-3 px-8 py-4 bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-black text-xs uppercase tracking-widest rounded-2xl hover:scale-105 active:scale-95 transition-all shadow-xl shadow-cyan-500/25 overflow-hidden"
                      >
                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
                        <Plus size={18} className="group-hover:rotate-90 transition-transform duration-300" />
                        <span className="relative z-10">Create new note</span>
                      </button>
                      <button
                        onClick={() => setShowTemplatePicker(true)}
                        className="group relative flex items-center gap-3 px-8 py-4 bg-white/5 border border-white/10 text-zinc-300 font-black text-xs uppercase tracking-widest rounded-2xl hover:bg-white/10 hover:text-white transition-all overflow-hidden"
                      >
                        <Sparkles size={18} className="group-hover:rotate-12 transition-transform duration-500" />
                        <span className="relative z-10">New from template</span>
                      </button>
                    </div>
                  </div>

                  {/* RIGHT: Quick Stats */}
                  <div className="hidden lg:flex flex-col gap-4">
                    <StatCard label="Notes" value={notes.length} icon={<FileText size={16} className="text-cyan-400" />} />
                    <StatCard label="Categories" value={categories.length} icon={<FolderOpen size={16} className="text-purple-400" />} />
                    <StatCard label="Shared" value={notes.filter(n => n.isShared).length} icon={<Share2 size={16} className="text-indigo-400" />} />
                  </div>
                </div>

                {/* GLOBAL CHALLENGE */}
                <button
                  onClick={() => { setCommunityTab('challenges'); setShowCommunity(true); }}
                  className="w-full lg:w-auto group relative mb-8 p-6 rounded-3xl overflow-hidden border border-yellow-500/20 bg-[#0B0D17]/50 backdrop-blur-sm hover:border-yellow-500/40 transition-all shadow-[0_0_40px_rgba(245,158,11,0.15)]"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-yellow-500/10 via-transparent to-yellow-500/10 animate-pulse" />
                  <div className="relative flex flex-col lg:flex-row items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-yellow-500 to-amber-600 flex items-center justify-center shadow-lg shadow-yellow-500/30 group-hover:rotate-6 transition-transform">
                        <Trophy className="text-white" size={20} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[10px] font-black uppercase tracking-widest text-yellow-400">Live Challenge</span>
                          <div className="w-1.5 h-1.5 rounded-full bg-yellow-500 animate-pulse" />
                        </div>
                        <h3 className="text-xl font-black text-white italic tracking-tight">Neon Pulse <span className="text-yellow-400">#01</span></h3>
                        <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mt-1">Submit your design to win</p>
                      </div>
                    </div>
                    <div className="flex -space-x-2">
                      {communityPosts.slice(0, 3).map((p, i) => (
                        <div key={i} className="w-8 h-8 rounded-full border-2 border-[#0B0D17] bg-zinc-800 overflow-hidden shadow-xl">
                          {p.photoURL ? <img src={p.photoURL} alt="" /> : <div className="w-full h-full bg-indigo-500" />}
                        </div>
                      ))}
                    </div>
                  </div>
                </button>

                {/* MAIN ACTION GRID */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 w-full max-w-4xl">
                  <QuickActionCard
                    icon={<Code size={20} />}
                    title="Code Editor"
                    desc="HTML, CSS and JS with live preview"
                    onClick={() => { createNote(); setActiveCodeTab('html'); }}
                    color="cyan"
                  />
                  <QuickActionCard
                    icon={<FileText size={20} />}
                    title="Rich Text"
                    desc="Write formatted notes with the Tiptap editor"
                    onClick={createNote}
                    color="purple"
                  />
                  <QuickActionCard
                    icon={<Users size={20} />}
                    title="Community"
                    desc="Discover and share projects with others"
                    onClick={() => setShowCommunity(true)}
                    color="indigo"
                  />
                  <QuickActionCard
                    icon={<Download size={20} />}
                    title="Backup"
                    desc="Export and import all your notes"
                    onClick={() => setShowBackup(true)}
                    color="emerald"
                  />
                </div>

                {/* RECENT NOTES */}
                {notes.length > 0 && (
                  <div className="w-full max-w-6xl">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-xs font-black uppercase tracking-widest text-zinc-500 flex items-center gap-2">
                        <Clock size={12} /> Recent notes
                      </h3>
                      <button onClick={() => setActiveNoteId(null)} className="text-[10px] text-cyan-400 font-bold hover:text-cyan-300 transition-colors">
                        View all
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {notes.slice(0, 6).map(note => (
                        <div
                          key={note.id}
                          onClick={() => setActiveNoteId(note.id)}
                          className="group p-4 rounded-2xl border border-white/10 bg-white/3 hover:bg-white/5 hover:border-white/20 transition-all cursor-pointer"
                        >
                          <div className="flex items-center justify-between mb-2">
                            <h4 className="text-sm font-bold text-white truncate">{note.title || 'Untitled'}</h4>
                            <span className="text-[10px] text-zinc-500">{format(note.updatedAt, 'MMM d', { locale: enUS })}</span>
                          </div>
                          <p className="text-[11px] text-zinc-400 line-clamp-2 mb-3">{note.content.replace(/<[^>]*>/g, '') || 'Tom anteckning...'}</p>
                          <div className="flex items-center gap-1">
                            {(note.tags || []).slice(0, 2).map(tag => (
                              <span key={tag} className="px-2 py-0.5 bg-cyan-400/10 text-cyan-400 rounded-full text-[10px] font-bold border border-cyan-400/20">{tag}</span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* RIGHT COLUMN WIDGETS (Mobile hidden) */}
                <div className="hidden lg:flex lg:w-96 flex-col gap-6">
                  
                  {/* Activity Heatmap */}
                  <div className="glass-panel p-6 rounded-[32px] border-white/5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-[10px] uppercase font-black tracking-widest text-zinc-500 flex items-center gap-2">
                        <History size={12} /> Aktivitet
                      </h4>
                      <span className="text-[10px] font-bold text-cyan-400">{notes.length} anteckningar</span>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {activityHeatmap.map((value, i) => (
                        <div key={i} className={cn(
                           "w-3.5 h-3.5 rounded-[3px] transition-colors",
                           value > 0.6 ? (value > 0.8 ? 'bg-cyan-500 shadow-[0_0_8px_rgba(0,242,255,0.4)]' : 'bg-cyan-500/50') : 'bg-zinc-800'
                        )} />
                      ))}
                    </div>
                  </div>

                  {/* AI Inspiration */}
                  <div className="space-y-3">
                    <h4 className="text-[10px] uppercase font-black tracking-widest text-zinc-500">Need inspiration?</h4>
                    <div className="grid grid-cols-1 gap-2">
                      {[
                        { label: 'Neon UI Component', icon: '✨', prompt: 'a futuristic neon button with glow' },
                        { label: 'Glassmorphism Card', icon: '🫧', prompt: 'a frosted glass card layout' },
                        { label: 'SVG Wave Animation', icon: '🌊', prompt: 'flowing animated ocean waves' }
                      ].map((item, i) => (
                        <button
                          key={i}
                          onClick={() => createInspiredNote(item.label)}
                          className="w-full flex items-center gap-3 p-3 bg-white/2 border border-white/5 hover:bg-white/5 hover:border-white/10 rounded-2xl text-left transition-all group"
                        >
                           <span className="text-xl">{item.icon}</span>
                           <span className="text-xs font-bold text-zinc-400 group-hover:text-white transition-colors">{item.label}</span>
                           <Sparkles size={12} className="ml-auto text-zinc-600 opacity-0 group-hover:opacity-100 transition-all" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Top 5 Designs */}
                  <div className="p-5 bg-indigo-500/5 border border-indigo-500/10 rounded-[32px] space-y-4 shadow-xl">
                    <div className="flex items-center justify-between">
                      <h4 className="text-[10px] uppercase font-black tracking-widest text-zinc-500 flex items-center gap-2">
                        <Trophy size={12} className="text-yellow-500"/> Top 5 Designs
                      </h4>
                      <span className="text-[9px] font-bold text-zinc-600 italic">Curated by you</span>
                    </div>
                    <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                      {topDesigns.map((p, i) => (
                        <div key={i} className="relative group shrink-0">
                          {p ? (
                            <div className="relative">
                              <div
                                onClick={() => handleNavigateToProject(p)}
                                className="w-12 h-12 rounded-2xl ring-2 ring-indigo-500/30 bg-[#0B0D17] overflow-hidden cursor-pointer hover:ring-indigo-500 transition-all shadow-lg relative z-0"
                              >
                                {p.code ? (
                                  <div className="w-full h-full pointer-events-none select-none origin-top-left" style={{ transform: 'scale(0.12)', width: '400px', height: '400px' }}>
                                    <iframe
                                      title="preview"
                                      sandbox={PREVIEW_SANDBOX}
                                      srcDoc={(() => {
                                        let rawDoc = '';
                                        if (typeof p.code === 'string') {
                                          const decoded = decodeContent(p.code);
                                          rawDoc = (decoded.includes('<html') || decoded.includes('<!DOCTYPE'))
                                            ? decoded
                                            : `<!DOCTYPE html><html><body style="margin:0;overflow:hidden;background:transparent;">${decoded}</body></html>`;
                                        } else {
                                          rawDoc = `<!DOCTYPE html><html><head><style>${p.code.css || ''}</style></head><body style="margin:0;overflow:hidden;background:transparent;">${p.code.html || ''}<script>${p.code.js || ''}<\/script></body></html>`;
                                        }
                                        return injectPreviewHelper(rawDoc, SILENT_THUMBNAIL_GUARD_SCRIPT);
                                      })()}
                                      className="w-full h-full border-none bg-transparent"
                                    />
                                  </div>
                                ) : p.image ? (
                                  <img src={p.image} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full bg-indigo-600 flex items-center justify-center text-xs font-black text-white italic">{p.title.charAt(0)}</div>
                                )}
                              </div>
                              <button
                                onClick={(e) => { e.stopPropagation(); setActiveSlot(i); setShowProjectPicker(true); }}
                                className="absolute -top-1 -right-1 w-5 h-5 bg-white text-black rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all z-10 hover:scale-110 shadow-lg"
                                title="Redigera plats"
                              >
                                <Settings size={10} />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => { setActiveSlot(i); setShowProjectPicker(true); }}
                              className="w-12 h-12 rounded-2xl border-2 border-dashed border-white/10 flex items-center justify-center text-zinc-600 hover:text-white hover:border-indigo-500/50 hover:bg-indigo-500/5 transition-all"
                            >
                              <Plus size={18} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
             </div>
          </div>
        )}
      </div>

      <Suspense fallback={null}>
      {selectedImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 sm:p-8" onClick={() => setSelectedImage(null)}>
          <button className="absolute top-4 right-4 p-2 text-white/70 hover:text-white bg-black/50 hover:bg-black/80 rounded-full transition-all" onClick={e => { e.stopPropagation(); setSelectedImage(null); }}>
            <X size={24} />
          </button>
          <img src={selectedImage} alt="Full size" className="max-w-full max-h-full object-contain rounded-lg shadow-2xl" onClick={e => e.stopPropagation()} />
        </div>
      )}

      {showShare && activeNote && (
        <ShareModal
          noteTitle={activeNote.title}
          isShared={activeNote.isShared || false}
          shareUrl={shareUrl}
          onEnable={enableShare}
          onDisable={disableShare}
          onClose={() => setShowShare(false)}
        />
      )}

      {showCommunity && (
        <CommunityView
          user={user}
          userNotes={notes}
          onClose={() => { setShowCommunity(false); setCommunityPostId(null); }}
          isDark={isDark}
          initialTab={communityTab}
          initialPostId={communityPostId}
          isGuest={isGuest}
        />
      )}

      <ProjectPickerModal
        isOpen={showProjectPicker}
        onClose={() => setShowProjectPicker(false)}
        notes={notes}
        communityPosts={communityPosts}
        onSelect={handleSelectProject}
        onRemove={handleRemoveProject}
        currentProject={activeSlot !== null ? topDesigns[activeSlot] : null}
      />

      {showProfile && user && (
        <UserProfilePage
          uid={user.uid}
          currentUser={user}
          allPosts={communityPosts}
          onClose={() => setShowProfile(false)}
        />
      )}

      {showPrivacy && <PrivacyPolicy onClose={() => setShowPrivacy(false)} />}

      {/* Mobile bottom navigation */}
      <MobileBottomNav
        activeNoteId={activeNoteId}
        searchQuery={searchQuery}
        onGoHome={() => setActiveNoteId(null)}
        onCreateNote={createNote}
        onSearch={() => {
          const input = document.getElementById('nexnote-search') as HTMLInputElement | null;
          if (input) input.focus();
        }}
        onCommunity={() => setShowCommunity(true)}
        onProfile={() => setShowProfile(true)}
      />

      <ConfirmDialog
        open={confirm.open} title={confirm.title} message={confirm.message}
        danger={confirm.danger} confirmLabel={confirm.confirmLabel || 'Bekräfta'}
        onConfirm={confirm.onConfirm} onCancel={() => setConfirm(c => ({ ...c, open: false }))}
      />

      <LockModal
        open={showLockModal}
        onClose={() => { setShowLockModal(false); setLockingNoteId(null); }}
        isLocked={activeNote?.isLocked || false}
        password={lockPassword}
        setPassword={setLockPassword}
        onUnlock={p => handleLockUnlock(p)}
        onSetLock={p => handleLockUnlock(p)}
      />

      <CalendarView
        open={showCalendar}
        onClose={() => setShowCalendar(false)}
        notes={notes}
        onSelectNote={(id) => { setActiveNoteId(id); setShowCalendar(false); }}
      />

      <RealTimeCollaborate
        open={showCollaborate}
        note={activeNote ?? null}
        user={user}
        onContentChange={(content) => {
          if (activeNote) {
            updateActiveNote({ content });
          }
        }}
        onClose={() => setShowCollaborate(false)}
        isDark={isDark}
      />

      {showAiModal && (
        <AIModal 
          isDark={isDark} 
          onClose={() => setShowAiModal(false)} 
          onInsert={(newCode) => {
            const note = notes.find(n => n.id === activeNoteId);
            if (note) {
              updateActiveNote({ 
                code: { 
                  html: (note.code?.html || '') + '\n' + newCode.html,
                  css: (note.code?.css || '') + '\n' + newCode.css,
                  js: (note.code?.js || '') + '\n' + newCode.js
                } 
              });
              setActiveCodeTab('html');
            }
          }} 
        />
      )}

      {showExportModal && activeNote?.code && (
        <ExportModal 
          title={activeNote.title} 
          code={activeNote.code} 
          onClose={() => setShowExportModal(false)} 
        />
      )}

      {showAnimationEditor && activeNote?.code && (
        <AnimationEditor
          onClose={() => setShowAnimationEditor(false)}
          currentCode={activeNote.code!}
          onUpdate={(newCss) => updateActiveNote({ code: { ...activeNote.code!, css: newCss } })}
        />
      )}

      {showJamSession && activeNote?.code && (
        <JamSession
          noteId={activeNote.id}
          user={user}
          currentCode={activeNote.code}
          onUpdate={(newCode) => updateActiveNote({ code: newCode })}
          onClose={() => setShowJamSession(false)}
        />
      )}

      <DesignAIModal
        isOpen={showDesignAi}
        onClose={() => setShowDesignAi(false)}
        initialPrompt={designAiPrompt}
        isDark={isDark}
        onInsert={(code) => {
          const uid = auth.currentUser?.uid || user?.uid;
          if (!uid) return;
          const created: Note = {
            id: uuidv4(), uid,
            title: designAiPrompt || 'AI-design', content: '',
            attachments: [],
            code: { html: code.html, css: code.css, js: code.js },
            order: notes.length, createdAt: Date.now(), updatedAt: Date.now(),
          };
          noteDraftsRef.current[created.id] = created;
          setNotes(prev => [created, ...prev]);
          setActiveNoteId(created.id);
          if (!isGuest && auth.currentUser) {
            handleSave(created).catch(() => addToast('Kunde inte spara AI-designen.', 'error'));
          }
        }}
      />

      {showTrash && (
        <TrashModal
          open={showTrash}
          trash={trash}
          onClose={() => setShowTrash(false)}
          onRestore={restoreNote}
          onDeleteForever={deleteForever}
          onEmpty={emptyTrash}
        />
      )}

      {showShortcuts && (
        <ShortcutsModal
          open={showShortcuts}
          onClose={() => setShowShortcuts(false)}
          isDark={isDark}
        />
      )}

      {showBackup && (
        <BackupModal
          open={showBackup}
          onClose={() => setShowBackup(false)}
          onExport={handleExportNotes}
          onImport={handleImportNotes}
        />
      )}

      {showTemplatePicker && (
        <TemplatePickerModal
          open={showTemplatePicker}
          onClose={() => setShowTemplatePicker(false)}
          onSelect={createFromTemplate}
        />
      )}
      </Suspense>

    </div>
  );
}

/* --- Home Page Widget Components --- */

function StatCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="p-4 rounded-2xl border border-white/10 bg-white/3 backdrop-blur-sm">
      <div className="flex items-center justify-between mb-2">
        <div className="w-8 h-8 rounded-xl bg-cyan-500/10 flex items-center justify-center text-cyan-400">
          {icon}
        </div>
        <span className="text-[10px] text-zinc-500 font-bold">↗</span>
      </div>
      <div className="text-2xl font-black text-white">{value}</div>
      <div className="text-[10px] text-zinc-500 uppercase tracking-widest">{label}</div>
    </div>
  );
}

function QuickActionCard({ icon, title, desc, onClick, color }: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  onClick: () => void;
  color: 'cyan' | 'purple' | 'indigo' | 'emerald';
}) {
  const colorConfigs: Record<string, { bg: string; border: string; text: string; hover: string; shadow: string }> = {
    cyan: { bg: 'bg-cyan-500/10', border: 'border-cyan-500/20', text: 'text-cyan-400', hover: 'hover:bg-cyan-500/20', shadow: 'shadow-[0_0_30px_rgba(6,182,212,0.15)]' },
    purple: { bg: 'bg-purple-500/10', border: 'border-purple-500/20', text: 'text-purple-400', hover: 'hover:bg-purple-500/20', shadow: 'shadow-[0_0_30px_rgba(168,85,247,0.15)]' },
    indigo: { bg: 'bg-indigo-500/10', border: 'border-indigo-500/20', text: 'text-indigo-400', hover: 'hover:bg-indigo-500/20', shadow: 'shadow-[0_0_30px_rgba(79,70,229,0.15)]' },
    emerald: { bg: 'bg-emerald-500/10', border: 'border-emerald-500/20', text: 'text-emerald-400', hover: 'hover:bg-emerald-500/20', shadow: 'shadow-[0_0_30px_rgba(16,185,129,0.15)]' },
  };
  const c = colorConfigs[color];

  return (
    <button
      onClick={onClick}
      className={cn(
        'group relative flex flex-col gap-3 p-5 rounded-2xl border transition-all duration-300 cursor-pointer overflow-hidden',
        c.bg, c.border, c.shadow,
        'hover:border-white/20 hover:bg-white/5'
      )}
    >
      <div className="relative z-10">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-2 bg-white/5 border border-white/10">
          <span className={c.text}>{icon}</span>
        </div>
        <h3 className="text-sm font-bold text-white group-hover:text-cyan-400 transition-colors">{title}</h3>
        <p className="text-[11px] text-zinc-500 leading-relaxed">{desc}</p>
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-transparent via-white/0 to-white/5 opacity-0 group-hover:opacity-100 transition-opacity" />
    </button>
  );
}
