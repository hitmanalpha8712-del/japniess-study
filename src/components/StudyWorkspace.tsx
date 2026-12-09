import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BookOpen,
  Copy,
  Check,
  Plus,
  Link2,
  LogOut,
  Play,
  Pause,
  RotateCcw,
  Sun,
  Moon,
  Users,
  Menu,
  X,
  Phone,
  FileText,
  Layers,
  ListTodo,
  PenTool,
  Clock,
  Lock,
  ShieldCheck,
  RefreshCw,
  UserX,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, signOutUser } from '../lib/firebase';
import {
  buildInviteUrl,
  createStudyRoom,
  joinStudyRoomByInvite,
  leaveStudyRoom,
  logFocusSession,
  parseInviteInput,
  removeRoomMember,
  rotateRoomInvite,
  seedStarterStudyContent,
  setRoomInviteActive,
} from '../lib/firestoreActions';
import { useRoomRealtime } from '../hooks/useRoomRealtime';
import type {
  Flashcard,
  JoinedRoomRef,
  RoomInvite,
  RoomMember,
  RoomMessage,
  StudyNote,
  StudyRoom,
  StudyTask,
  TimerState,
  UserProfile,
} from '../types/study';
import type { PendingInvite } from '../App';
import { BrandLogo } from './BrandLogo';
import { StudyNotesPanel } from './StudyNotesPanel';
import { FlashcardsPanel } from './FlashcardsPanel';
import { TasksPanel } from './TasksPanel';
import { WhiteboardPanel } from './WhiteboardPanel';
import { CallChatPanel } from './CallChatPanel';
import { PWAInstallButton } from './PWAInstallButton';

interface StudyWorkspaceProps {
  user: User;
  pendingInvite: PendingInvite | null;
  onClearPendingInvite: () => void;
}

type StudyTab = 'notes' | 'flashcards' | 'tasks' | 'whiteboard';
type MobilePane = 'study' | 'call_chat';

function playCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.08, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.6);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function StudyWorkspace({
  user,
  pendingInvite,
  onClearPendingInvite,
}: StudyWorkspaceProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [joinedRooms, setJoinedRooms] = useState<JoinedRoomRef[]>([]);
  const [roomsLoaded, setRoomsLoaded] = useState(false);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);

  const [activeRoom, setActiveRoom] = useState<StudyRoom | null>(null);
  const [invites, setInvites] = useState<RoomInvite[]>([]);
  const [invitesLoaded, setInvitesLoaded] = useState(false);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);

  const [studyTab, setStudyTab] = useState<StudyTab>('notes');
  const [mobilePane, setMobilePane] = useState<MobilePane>('study');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [inviteBannerError, setInviteBannerError] = useState<string | null>(null);

  // Modals for Create Room, Open Invite Link, and Host Invite Management
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRoomTitle, setNewRoomTitle] = useState('');
  const [newRoomSubject, setNewRoomSubject] = useState('JLPT N5 · Japanese');
  const [creatingRoom, setCreatingRoom] = useState(false);

  const [showOpenInviteModal, setShowOpenInviteModal] = useState(false);
  const [inviteLinkInput, setInviteLinkInput] = useState('');
  const [openInviteError, setOpenInviteError] = useState<string | null>(null);
  const [openingInvite, setOpeningInvite] = useState(false);

  const [showInviteManagerModal, setShowInviteManagerModal] = useState(false);
  const [updatingInvite, setUpdatingInvite] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = window.localStorage.getItem('nihongomanabi_theme');
    return saved === 'dark';
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      window.localStorage.setItem('nihongomanabi_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      window.localStorage.setItem('nihongomanabi_theme', 'light');
    }
  }, [darkMode]);

  const autoProvisionedRef = useRef(false);
  const handledInviteRef = useRef<string | null>(null);
  const autoRotatedLegacyRef = useRef<string | null>(null);

  const handleTimerComplete = useCallback(
    (mode: TimerState['mode'], durationMinutes: number) => {
      playCompletionChime();
      if (activeRoomId && activeRoom) {
        void logFocusSession(user, activeRoomId, activeRoom.title, durationMinutes, mode);
      }
    },
    [activeRoom, activeRoomId, user],
  );

  const realtime = useRoomRealtime({
    roomId: activeRoomId,
    user,
    onTimerComplete: handleTimerComplete,
  });

  // Subscribe to user profile
  useEffect(() => {
    const path = `users/${user.uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, path),
    );
    return unsubscribe;
  }, [user.uid]);

  // Subscribe to user's joined rooms
  useEffect(() => {
    const path = `users/${user.uid}/joinedRooms`;
    const q = query(
      collection(db, 'users', user.uid, 'joinedRooms'),
      where('uid', '==', user.uid),
      limit(30),
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as JoinedRoomRef);
        list.sort((a, b) => (b.joinedAt?.toMillis() ?? 0) - (a.joinedAt?.toMillis() ?? 0));
        setJoinedRooms(list);
        setRoomsLoaded(true);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path),
    );
    return unsubscribe;
  }, [user.uid]);

  // Handle pending invite link (?room=...&invite=...) or auto-provision starter Japanese study room
  useEffect(() => {
    if (!roomsLoaded) return;

    if (pendingInvite) {
      const key = `${pendingInvite.roomId}:${pendingInvite.inviteToken}`;
      if (handledInviteRef.current !== key) {
        handledInviteRef.current = key;
        void (async () => {
          const result = await joinStudyRoomByInvite(
            user,
            pendingInvite.roomId,
            pendingInvite.inviteToken,
          );
          if (result.ok) {
            setActiveRoomId(result.roomId);
            setInviteBannerError(null);
          } else {
            setInviteBannerError(result.error);
          }
          onClearPendingInvite();
        })();
      }
      return;
    }

    if (joinedRooms.length === 0 && !autoProvisionedRef.current) {
      autoProvisionedRef.current = true;
      void (async () => {
        const createdId = await createStudyRoom(
          user,
          'Nihongo Study Room',
          'JLPT N5 · Japanese',
        );
        await seedStarterStudyContent(user, createdId);
        setActiveRoomId(createdId);
      })();
      return;
    }

    if (!activeRoomId && joinedRooms.length > 0) {
      setActiveRoomId(joinedRooms[0].roomId);
    } else if (
      activeRoomId &&
      joinedRooms.length > 0 &&
      !joinedRooms.some((r) => r.roomId === activeRoomId)
    ) {
      setActiveRoomId(joinedRooms[0].roomId);
    }
  }, [activeRoomId, joinedRooms, onClearPendingInvite, pendingInvite, roomsLoaded, user]);

  // Subscribe to active room details & subcollections
  useEffect(() => {
    if (!activeRoomId) {
      setActiveRoom(null);
      setMembers([]);
      setMessages([]);
      setNotes([]);
      setCards([]);
      setTasks([]);
      return;
    }

    const unsubRoom = onSnapshot(
      doc(db, 'rooms', activeRoomId),
      (snap) => {
        setActiveRoom(snap.exists() ? (snap.data() as StudyRoom) : null);
      },
      (error) => {
        // If member was removed by host, gracefully leave room reference
        if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
          setActiveRoom(null);
          return;
        }
        handleFirestoreError(error, OperationType.GET, `rooms/${activeRoomId}`);
      },
    );

    const unsubMembers = onSnapshot(
      query(
        collection(db, 'rooms', activeRoomId, 'members'),
        where('roomId', '==', activeRoomId),
        limit(50),
      ),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as RoomMember));
      },
      (error) => {
        if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
          setMembers([]);
          return;
        }
        handleFirestoreError(error, OperationType.LIST, `rooms/${activeRoomId}/members`);
      },
    );

    const unsubMessages = onSnapshot(
      query(
        collection(db, 'rooms', activeRoomId, 'messages'),
        where('roomId', '==', activeRoomId),
        orderBy('createdAt', 'asc'),
        limit(80),
      ),
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as RoomMessage));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `rooms/${activeRoomId}/messages`),
    );

    const unsubNotes = onSnapshot(
      query(
        collection(db, 'rooms', activeRoomId, 'notes'),
        where('roomId', '==', activeRoomId),
        limit(50),
      ),
      (snap) => {
        setNotes(snap.docs.map((d) => d.data() as StudyNote));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `rooms/${activeRoomId}/notes`),
    );

    const unsubCards = onSnapshot(
      query(
        collection(db, 'rooms', activeRoomId, 'flashcards'),
        where('roomId', '==', activeRoomId),
        limit(60),
      ),
      (snap) => {
        setCards(snap.docs.map((d) => d.data() as Flashcard));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `rooms/${activeRoomId}/flashcards`),
    );

    const unsubTasks = onSnapshot(
      query(
        collection(db, 'rooms', activeRoomId, 'tasks'),
        where('roomId', '==', activeRoomId),
        limit(60),
      ),
      (snap) => {
        setTasks(snap.docs.map((d) => d.data() as StudyTask));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `rooms/${activeRoomId}/tasks`),
    );

    return () => {
      unsubRoom();
      unsubMembers();
      unsubMessages();
      unsubNotes();
      unsubCards();
      unsubTasks();
    };
  }, [activeRoomId]);

  const isHost = activeRoom?.hostId === user.uid;

  // Subscribe to room invites ONLY if the current user is the room host
  useEffect(() => {
    if (!activeRoomId || !isHost) {
      setInvites([]);
      setInvitesLoaded(false);
      return;
    }

    const path = `rooms/${activeRoomId}/invites`;
    const q = query(
      collection(db, 'rooms', activeRoomId, 'invites'),
      where('roomId', '==', activeRoomId),
      limit(10),
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setInvites(snap.docs.map((d) => d.data() as RoomInvite));
        setInvitesLoaded(true);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path),
    );
    return unsubscribe;
  }, [activeRoomId, isHost]);

  // Ensure host's room always has at least one invite document
  useEffect(() => {
    if (!activeRoomId || !activeRoom || !isHost || !invitesLoaded) return;
    if (invites.length === 0 && autoRotatedLegacyRef.current !== activeRoomId) {
      autoRotatedLegacyRef.current = activeRoomId;
      void rotateRoomInvite(user, activeRoomId, activeRoom.title, activeRoom.subject);
    }
  }, [activeRoom, activeRoomId, invites.length, invitesLoaded, isHost, user]);

  const currentInvite = invites[0] || null;
  const inviteUrl =
    activeRoomId && currentInvite ? buildInviteUrl(activeRoomId, currentInvite.token) : '';

  const handleCopyInviteLink = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2200);
    } catch {
      setShowInviteManagerModal(true);
    }
  };

  const handleRotateInvite = async () => {
    if (!activeRoomId || !activeRoom || updatingInvite) return;
    setUpdatingInvite(true);
    try {
      await rotateRoomInvite(
        user,
        activeRoomId,
        activeRoom.title,
        activeRoom.subject,
        currentInvite?.token,
      );
      setCopiedInvite(false);
    } finally {
      setUpdatingInvite(false);
    }
  };

  const handleToggleInviteActive = async () => {
    if (!activeRoomId || !currentInvite || updatingInvite) return;
    setUpdatingInvite(true);
    try {
      await setRoomInviteActive(activeRoomId, currentInvite.token, !currentInvite.active);
    } finally {
      setUpdatingInvite(false);
    }
  };

  const handleCreateRoomSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newRoomTitle.trim() || creatingRoom) return;
    setCreatingRoom(true);
    try {
      const roomId = await createStudyRoom(
        user,
        newRoomTitle,
        newRoomSubject || 'Japanese',
      );
      await seedStarterStudyContent(user, roomId);
      setActiveRoomId(roomId);
      setNewRoomTitle('');
      setNewRoomSubject('JLPT N5 · Japanese');
      setShowCreateModal(false);
      setSidebarOpen(false);
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleOpenInviteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteLinkInput.trim() || openingInvite) return;
    setOpenInviteError(null);
    const parsed = parseInviteInput(inviteLinkInput);
    if (!parsed) {
      setOpenInviteError('Please paste the full private invite link sent by the room host.');
      return;
    }

    setOpeningInvite(true);
    try {
      const result = await joinStudyRoomByInvite(user, parsed.roomId, parsed.inviteToken);
      if (!result.ok) {
        setOpenInviteError(result.error);
        return;
      }
      setActiveRoomId(result.roomId);
      setInviteLinkInput('');
      setShowOpenInviteModal(false);
      setSidebarOpen(false);
    } finally {
      setOpeningInvite(false);
    }
  };

  const handleLeaveCurrentRoom = async () => {
    if (!activeRoomId || joinedRooms.length <= 1) return;
    const targetId = activeRoomId;
    const nextRoom = joinedRooms.find((r) => r.roomId !== targetId);
    setActiveRoomId(nextRoom?.roomId ?? null);
    await leaveStudyRoom(user, targetId);
  };

  const inCallPeersCount = realtime.peers.filter((p) => p.inCall).length;

  const sidebarContent = (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800">
      <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <BrandLogo size="sm" />
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Room Actions */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-700 text-white transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          New Room
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenInviteError(null);
            setShowOpenInviteModal(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <Link2 className="w-3.5 h-3.5" />
          Open Link
        </button>
      </div>

      {/* Joined Rooms List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-5">
        <div>
          <p className="px-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500 mb-2">
            Private Study Rooms
          </p>
          <div className="space-y-1">
            {joinedRooms.map((room) => {
              const active = room.roomId === activeRoomId;
              return (
                <button
                  key={room.roomId}
                  type="button"
                  onClick={() => {
                    setActiveRoomId(room.roomId);
                    setSidebarOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="text-sm font-medium truncate">{room.title}</div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    <span className="truncate">{room.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{room.role === 'host' ? 'Host' : 'Invited'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Online & Room Members */}
        <div>
          <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-slate-400 dark:text-slate-500 mb-2">
            <span>Invited Members</span>
            <span className="tabular-nums">{members.length}</span>
          </div>
          <ul className="space-y-1.5">
            {members.map((member) => {
              const livePeer = realtime.peers.find((p) => p.uid === member.uid);
              const isOnline = Boolean(livePeer);
              const isInCall = Boolean(livePeer?.inCall);

              return (
                <li
                  key={member.uid}
                  className="px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {member.photoURL ? (
                      <img
                        src={member.photoURL}
                        alt={member.displayName}
                        referrerPolicy="no-referrer"
                        className="w-6 h-6 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-semibold flex items-center justify-center shrink-0">
                        {member.displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span className="truncate text-slate-700 dark:text-slate-200 font-medium">
                      {member.uid === user.uid ? `${member.displayName} (You)` : member.displayName}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[11px] ${
                        isInCall
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : isOnline
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {isInCall ? 'In Call' : isOnline ? 'Online' : 'Offline'}
                    </span>

                    {isHost && member.uid !== user.uid && activeRoomId && (
                      <button
                        type="button"
                        onClick={() => void removeRoomMember(activeRoomId, member.uid)}
                        title={`Remove ${member.displayName}`}
                        aria-label={`Remove ${member.displayName}`}
                        className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                      >
                        <UserX className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* User Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-sky-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {(user.displayName || 'S').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {user.displayName || 'Student'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {profile?.totalFocusMinutes ?? 0} focus mins logged
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void signOutUser()}
            aria-label="Sign out"
            title="Sign out"
            className="p-2 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-full">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content + Call/Chat Split */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Room Header */}
        <header className="px-4 lg:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open rooms menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <h1 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeRoom?.title || 'Loading Room...'}
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">{activeRoom?.subject || 'Japanese'}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="w-3 h-3" />
                  {realtime.peers.length} online
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isHost && currentInvite ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  disabled={!currentInvite.active}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Private Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-sky-600" />
                      <span>{currentInvite.active ? 'Copy Invite Link' : 'Invites Paused'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowInviteManagerModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                  <span>Manage Link</span>
                </button>
              </>
            ) : (
              activeRoom && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Invite Only</span>
                </span>
              )
            )}

            {joinedRooms.length > 1 && !isHost && (
              <button
                type="button"
                onClick={() => void handleLeaveCurrentRoom()}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-600 transition-colors whitespace-nowrap"
              >
                Leave
              </button>
            )}

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light desk mode' : 'Night study mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {inviteBannerError && (
          <div
            role="alert"
            className="px-4 lg:px-6 py-2.5 bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300 shrink-0"
          >
            <span>{inviteBannerError}</span>
            <button
              type="button"
              onClick={() => setInviteBannerError(null)}
              className="font-medium underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Mobile Pane Switcher (Study vs Chat & Call) */}
        <div className="lg:hidden px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobilePane('study')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
              mobilePane === 'study'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Study Desk
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('call_chat')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
              mobilePane === 'call_chat'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            Chat &amp; Call {inCallPeersCount > 0 ? `(${inCallPeersCount})` : ''}
          </button>
        </div>

        {/* Workspace Grid */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* Center Study Stage */}
          <main
            className={`flex-1 min-w-0 flex flex-col min-h-0 ${
              mobilePane === 'study' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Synced Focus Timer + Study Tabs Bar */}
            <div className="px-4 lg:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
              {/* Study Mode Tabs */}
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-x-auto">
                {(
                  [
                    { id: 'notes', label: 'Notes', icon: FileText },
                    { id: 'flashcards', label: 'Flashcards', icon: Layers },
                    { id: 'tasks', label: 'Tasks', icon: ListTodo },
                    { id: 'whiteboard', label: 'Whiteboard', icon: PenTool },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = studyTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStudyTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Synced Room Timer */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                  {(
                    [
                      { id: 'focus', label: 'Focus' },
                      { id: 'short_break', label: 'Break' },
                      { id: 'long_break', label: 'Long' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => realtime.timerAction('set_mode', m.id)}
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                        realtime.timer.mode === m.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70">
                  <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatTimer(realtime.timer.remainingSec)}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      realtime.timerAction(realtime.timer.running ? 'pause' : 'start')
                    }
                    aria-label={realtime.timer.running ? 'Pause timer' : 'Start timer'}
                    className="p-1 rounded bg-sky-600 hover:bg-sky-700 text-white transition-colors"
                  >
                    {realtime.timer.running ? (
                      <Pause className="w-3 h-3" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => realtime.timerAction('reset')}
                    aria-label="Reset timer"
                    className="p-1 rounded text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Active Study Surface */}
            <div className="flex-1 min-h-0 overflow-hidden bg-slate-50 dark:bg-slate-950">
              {activeRoomId ? (
                <>
                  {studyTab === 'notes' && (
                    <StudyNotesPanel
                      roomId={activeRoomId}
                      user={user}
                      notes={notes}
                      isHost={isHost}
                    />
                  )}
                  {studyTab === 'flashcards' && (
                    <FlashcardsPanel
                      roomId={activeRoomId}
                      user={user}
                      cards={cards}
                      isHost={isHost}
                    />
                  )}
                  {studyTab === 'tasks' && (
                    <TasksPanel
                      roomId={activeRoomId}
                      user={user}
                      tasks={tasks}
                      isHost={isHost}
                    />
                  )}
                  {studyTab === 'whiteboard' && (
                    <WhiteboardPanel
                      strokes={realtime.strokes}
                      onEmitStroke={realtime.emitStroke}
                      onClearBoard={realtime.clearBoard}
                    />
                  )}
                </>
              ) : (
                <div className="h-full flex items-center justify-center p-8 text-sm text-slate-500">
                  Preparing your Japanese study room...
                </div>
              )}
            </div>
          </main>

          {/* Right Call & Chat Panel */}
          <aside
            className={`w-full lg:w-[380px] xl:w-[400px] shrink-0 border-l border-slate-200 dark:border-slate-800 min-h-0 ${
              mobilePane === 'call_chat' ? 'flex-1 flex flex-col' : 'hidden lg:flex lg:flex-col'
            }`}
          >
            {activeRoomId && (
              <CallChatPanel
                roomId={activeRoomId}
                user={user}
                isHost={isHost}
                peers={realtime.peers}
                myPeerId={realtime.myPeerId}
                messages={messages}
                typingNames={realtime.typingNames}
                inCall={realtime.inCall}
                audioEnabled={realtime.audioEnabled}
                videoEnabled={realtime.videoEnabled}
                screenSharing={realtime.screenSharing}
                callError={realtime.callError}
                localStream={realtime.localStream}
                remoteStreams={realtime.remoteStreams}
                onJoinCall={realtime.joinCall}
                onLeaveCall={realtime.leaveCall}
                onToggleMic={realtime.toggleMic}
                onToggleCamera={realtime.toggleCamera}
                onToggleScreenShare={realtime.toggleScreenShare}
                onTyping={realtime.sendTyping}
              />
            )}
          </aside>
        </div>
      </div>

      {/* Create Room Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Create Private Study Room
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateRoomSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Room Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={newRoomTitle}
                  onChange={(e) => setNewRoomTitle(e.target.value)}
                  placeholder="e.g., JLPT N5 Kanji & Speaking"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Focus Topic
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={newRoomSubject}
                  onChange={(e) => setNewRoomSubject(e.target.value)}
                  placeholder="e.g., Hiragana, JLPT N4, Genki I"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                This room is private by default. Only people you send the invite link to can join.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingRoom || !newRoomTitle.trim()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white"
                >
                  {creatingRoom ? 'Creating...' : 'Create Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Open Private Invite Link Modal */}
      {showOpenInviteModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Open Private Invite Link
              </h2>
              <button
                type="button"
                onClick={() => setShowOpenInviteModal(false)}
                aria-label="Close dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleOpenInviteSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Paste Invite Link
                </label>
                <input
                  type="text"
                  required
                  value={inviteLinkInput}
                  onChange={(e) => setInviteLinkInput(e.target.value)}
                  placeholder="https://.../?room=NIHON-...&invite=inv_..."
                  className="w-full px-3 py-2 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {openInviteError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {openInviteError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowOpenInviteModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={openingInvite || !inviteLinkInput.trim()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white"
                >
                  {openingInvite ? 'Verifying...' : 'Enter Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Host Private Invite Manager Modal */}
      {showInviteManagerModal && isHost && currentInvite && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Manage Private Invite Link
              </h2>
              <button
                type="button"
                onClick={() => setShowInviteManagerModal(false)}
                aria-label="Close dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              Only people you send this secret link to can join{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {activeRoom?.title}
              </span>
              . You can pause invites or generate a new link at any time to block older links.
            </p>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between gap-2 mb-4">
              <code className="font-mono text-xs text-slate-700 dark:text-slate-200 truncate">
                {inviteUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyInviteLink()}
                disabled={!currentInvite.active}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white shrink-0"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedInvite ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => void handleToggleInviteActive()}
                disabled={updatingInvite}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  currentInvite.active
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{currentInvite.active ? 'Pause Invite Link' : 'Resume Invite Link'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleRotateInvite()}
                disabled={updatingInvite}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset Link (Invalidate Old)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
