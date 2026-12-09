import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Plus, Pin, Trash2, Share2, Save, FileText, Search } from 'lucide-react';
import type { StudyNote } from '../types/study';
import {
  createStudyNote,
  deleteStudyNote,
  sendRoomMessage,
  updateStudyNote,
} from '../lib/firestoreActions';

interface StudyNotesPanelProps {
  roomId: string;
  user: User;
  notes: StudyNote[];
  isHost: boolean;
}

export function StudyNotesPanel({ roomId, user, notes, isHost }: StudyNotesPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [title, setTitle] = useState('');
  const [subjectTag, setSubjectTag] = useState('');
  const [content, setContent] = useState('');
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const filteredNotes = notes.filter((note) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      note.title.toLowerCase().includes(q) ||
      note.content.toLowerCase().includes(q) ||
      note.subjectTag.toLowerCase().includes(q)
    );
  });

  const sortedNotes = [...filteredNotes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aTime = a.updatedAt?.toMillis() ?? 0;
    const bTime = b.updatedAt?.toMillis() ?? 0;
    return bTime - aTime;
  });

  const selectedNote = notes.find((n) => n.id === selectedId) || null;

  useEffect(() => {
    if (!selectedId && sortedNotes.length > 0) {
      setSelectedId(sortedNotes[0].id);
    } else if (selectedId && !notes.some((n) => n.id === selectedId)) {
      setSelectedId(sortedNotes[0]?.id ?? null);
    }
  }, [notes, selectedId, sortedNotes]);

  useEffect(() => {
    if (selectedNote) {
      setTitle(selectedNote.title);
      setSubjectTag(selectedNote.subjectTag);
      setContent(selectedNote.content);
      setPinned(selectedNote.pinned);
      setStatusMessage(null);
    } else {
      setTitle('');
      setSubjectTag('');
      setContent('');
      setPinned(false);
    }
  }, [selectedNote?.id]);

  const handleCreateNote = async () => {
    setSaving(true);
    try {
      const newId = await createStudyNote(
        user,
        roomId,
        'New Study Note',
        '',
        'Notes',
      );
      setSelectedId(newId);
      setStatusMessage('Created note');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!selectedNote) return;
    setSaving(true);
    try {
      await updateStudyNote(roomId, selectedNote.id, {
        title,
        content,
        subjectTag,
        pinned,
      });
      setStatusMessage('Saved');
      window.setTimeout(() => setStatusMessage(null), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async () => {
    if (!selectedNote) return;
    const nextPinned = !pinned;
    setPinned(nextPinned);
    await updateStudyNote(roomId, selectedNote.id, {
      title,
      content,
      subjectTag,
      pinned: nextPinned,
    });
  };

  const handleShareToChat = async () => {
    if (!selectedNote) return;
    const summary = content.trim().slice(0, 180) || 'Shared a study note with the room.';
    await sendRoomMessage(user, roomId, summary, 'note_ref', title || selectedNote.title);
    setStatusMessage('Shared in chat');
    window.setTimeout(() => setStatusMessage(null), 2000);
  };

  const handleDelete = async (note: StudyNote) => {
    await deleteStudyNote(roomId, note.id);
    if (selectedId === note.id) {
      setSelectedId(null);
    }
  };

  return (
    <div className="h-full grid grid-cols-1 md:grid-cols-12 min-h-[460px]">
      {/* Notes List Column */}
      <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter notes..."
              aria-label="Filter notes"
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleCreateNote()}
            disabled={saving}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-sky-600 hover:bg-sky-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {sortedNotes.length === 0 ? (
            <div className="p-6 text-center">
              <FileText className="w-7 h-7 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                {searchQuery ? 'No matching notes.' : 'No study notes yet in this room.'}
              </p>
              {!searchQuery && (
                <button
                  type="button"
                  onClick={() => void handleCreateNote()}
                  className="text-xs font-medium text-sky-600 hover:text-sky-700"
                >
                  Create your first note
                </button>
              )}
            </div>
          ) : (
            sortedNotes.map((note) => {
              const active = note.id === selectedId;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => setSelectedId(note.id)}
                  className={`w-full text-left px-3.5 py-3 transition-colors ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {note.title}
                    </span>
                    {note.pinned && (
                      <Pin className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{note.subjectTag || 'General'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{note.authorName}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Note Editor Column */}
      <div className="md:col-span-8 flex flex-col">
        {selectedNote ? (
          <>
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>By {selectedNote.authorName}</span>
                {statusMessage && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      {statusMessage}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleTogglePin()}
                  title={pinned ? 'Unpin note' : 'Pin note'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    pinned
                      ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span>{pinned ? 'Pinned' : 'Pin'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareToChat()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share in Chat</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-sky-600 hover:bg-sky-700 text-white transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save'}</span>
                </button>

                {(selectedNote.authorId === user.uid || isHost) && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedNote)}
                    aria-label="Delete note"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 flex-1 flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  placeholder="Note title..."
                  aria-label="Note title"
                  className="flex-1 font-display text-lg font-semibold bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={subjectTag}
                  onChange={(e) => setSubjectTag(e.target.value)}
                  maxLength={40}
                  placeholder="Topic (e.g. Physics)"
                  aria-label="Subject tag"
                  className="sm:w-40 px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={8000}
                placeholder="Write lecture notes, key formulas, or questions for your study group..."
                aria-label="Note content"
                className="flex-1 min-h-[280px] w-full resize-none bg-transparent text-sm leading-relaxed text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <FileText className="w-9 h-9 text-slate-300 dark:text-slate-700 mb-3" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Select or create a study note
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 max-w-xs">
              Everyone in this room can read, edit, and share notes to the chat.
            </p>
            <button
              type="button"
              onClick={() => void handleCreateNote()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-700 text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New Study Note
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
