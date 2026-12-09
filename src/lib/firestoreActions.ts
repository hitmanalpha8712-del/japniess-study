import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `NIHON-${code}`;
}

export function generateInviteToken(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let token = 'inv_';
  for (let i = 0; i < bytes.length; i++) {
    token += alphabet[bytes[i] % alphabet.length];
  }
  return token;
}

export function sanitizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
}

export function sanitizeInviteToken(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function parseInviteInput(
  raw: string,
): { roomId: string; inviteToken: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = trimmed.startsWith('http')
      ? new URL(trimmed)
      : new URL(trimmed.startsWith('?') ? `https://example.com${trimmed}` : `https://example.com/?${trimmed}`);
    const room = sanitizeRoomCode(url.searchParams.get('room') || '');
    const invite = sanitizeInviteToken(url.searchParams.get('invite') || '');
    if (room.length >= 4 && invite.length >= 12) {
      return { roomId: room, inviteToken: invite };
    }
  } catch {
    return null;
  }
  return null;
}

export function buildInviteUrl(roomId: string, inviteToken: string): string {
  return `${window.location.origin}/?room=${encodeURIComponent(roomId)}&invite=${encodeURIComponent(inviteToken)}`;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');
  const displayName = (user.displayName || 'Student').trim().slice(0, 80) || 'Student';
  const photoURL = (user.photoURL || '').trim().slice(0, 500);
  const email = (user.email || '').trim().slice(0, 150);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const batch = writeBatch(db);
      batch.set(userRef, {
        uid: user.uid,
        displayName,
        photoURL,
        studyFocus: 'Japanese (JLPT N5)',
        totalFocusMinutes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(privateRef, {
        uid: user.uid,
        email,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(userRef, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function createStudyRoom(
  user: User,
  title: string,
  subject: string,
): Promise<string> {
  const roomId = generateRoomCode();
  const inviteToken = generateInviteToken();
  const cleanTitle = title.trim().slice(0, 100) || 'Nihongo Study Room';
  const cleanSubject = subject.trim().slice(0, 60) || 'Japanese';
  const hostName = (user.displayName || 'Student').trim().slice(0, 80) || 'Student';
  const photoURL = (user.photoURL || '').trim().slice(0, 500);

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomId), {
    id: roomId,
    title: cleanTitle,
    subject: cleanSubject,
    hostId: user.uid,
    hostName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'rooms', roomId, 'invites', inviteToken), {
    token: inviteToken,
    roomId,
    title: cleanTitle,
    subject: cleanSubject,
    active: true,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'rooms', roomId, 'members', user.uid), {
    uid: user.uid,
    roomId,
    displayName: hostName,
    photoURL,
    role: 'host',
    inviteToken: '',
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', user.uid, 'joinedRooms', roomId), {
    uid: user.uid,
    roomId,
    title: cleanTitle,
    subject: cleanSubject,
    role: 'host',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return roomId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}`);
  }
}

export async function joinStudyRoomByInvite(
  user: User,
  rawRoomId: string,
  rawInviteToken: string,
): Promise<{ ok: true; roomId: string; title: string } | { ok: false; error: string }> {
  const roomId = sanitizeRoomCode(rawRoomId);
  const inviteToken = sanitizeInviteToken(rawInviteToken);
  if (roomId.length < 4 || inviteToken.length < 12) {
    return { ok: false, error: 'That invite link is incomplete or invalid.' };
  }

  const inviteRef = doc(db, 'rooms', roomId, 'invites', inviteToken);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch {
    return { ok: false, error: 'Invite link could not be verified.' };
  }

  if (!inviteSnap.exists()) {
    return { ok: false, error: 'This invite link is invalid or has been revoked by the host.' };
  }

  const inviteData = inviteSnap.data();
  if (inviteData.active !== true) {
    return { ok: false, error: 'This invite link has been paused by the room host.' };
  }

  const displayName = (user.displayName || 'Student').trim().slice(0, 80) || 'Student';
  const photoURL = (user.photoURL || '').trim().slice(0, 500);
  const title = String(inviteData.title || 'Japanese Study Room').slice(0, 100);
  const subject = String(inviteData.subject || 'Japanese').slice(0, 60);

  const memberRef = doc(db, 'rooms', roomId, 'members', user.uid);
  const joinedRef = doc(db, 'users', user.uid, 'joinedRooms', roomId);

  try {
    const joinedSnap = await getDoc(joinedRef);
    const existingMemberSnap = joinedSnap.exists() ? await getDoc(memberRef) : null;

    const batch = writeBatch(db);
    if (!existingMemberSnap || !existingMemberSnap.exists()) {
      batch.set(memberRef, {
        uid: user.uid,
        roomId,
        displayName,
        photoURL,
        role: 'member',
        inviteToken,
        joinedAt: serverTimestamp(),
      });
    } else {
      batch.update(memberRef, {
        displayName,
        photoURL,
      });
    }

    if (!joinedSnap.exists()) {
      batch.set(joinedRef, {
        uid: user.uid,
        roomId,
        title,
        subject,
        role: 'member',
        joinedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { ok: true, roomId, title };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}/members/${user.uid}`);
  }
}

export async function rotateRoomInvite(
  user: User,
  roomId: string,
  title: string,
  subject: string,
  oldToken?: string,
): Promise<string> {
  const nextToken = generateInviteToken();
  const batch = writeBatch(db);

  if (oldToken) {
    batch.delete(doc(db, 'rooms', roomId, 'invites', oldToken));
  }

  batch.set(doc(db, 'rooms', roomId, 'invites', nextToken), {
    token: nextToken,
    roomId,
    title: title.trim().slice(0, 100) || 'Nihongo Study Room',
    subject: subject.trim().slice(0, 60) || 'Japanese',
    active: true,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return nextToken;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}/invites/${nextToken}`);
  }
}

export async function setRoomInviteActive(
  roomId: string,
  token: string,
  active: boolean,
): Promise<void> {
  const path = `rooms/${roomId}/invites/${token}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'invites', token), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeRoomMember(roomId: string, memberUid: string): Promise<void> {
  const path = `rooms/${roomId}/members/${memberUid}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'members', memberUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function leaveStudyRoom(user: User, roomId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'rooms', roomId, 'members', user.uid));
  batch.delete(doc(db, 'users', user.uid, 'joinedRooms', roomId));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}/members/${user.uid}`);
  }
}

export async function sendRoomMessage(
  user: User,
  roomId: string,
  text: string,
  kind: 'text' | 'note_ref' = 'text',
  refTitle = '',
): Promise<void> {
  const cleanText = text.trim().slice(0, 2000);
  if (!cleanText) return;
  const messageId = makeId('msg');
  const senderName = (user.displayName || 'Student').trim().slice(0, 80) || 'Student';
  const senderPhoto = (user.photoURL || '').trim().slice(0, 500);
  const path = `rooms/${roomId}/messages/${messageId}`;
  try {
    await setDoc(doc(db, 'rooms', roomId, 'messages', messageId), {
      id: messageId,
      roomId,
      senderId: user.uid,
      senderName,
      senderPhoto,
      text: cleanText,
      kind,
      refTitle: refTitle.trim().slice(0, 140),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createStudyNote(
  user: User,
  roomId: string,
  title: string,
  content: string,
  subjectTag: string,
): Promise<string> {
  const noteId = makeId('note');
  const authorName = (user.displayName || 'Student').trim().slice(0, 80) || 'Student';
  const path = `rooms/${roomId}/notes/${noteId}`;
  try {
    await setDoc(doc(db, 'rooms', roomId, 'notes', noteId), {
      id: noteId,
      roomId,
      authorId: user.uid,
      authorName,
      title: title.trim().slice(0, 140) || 'Untitled Note',
      content: content.slice(0, 8000),
      subjectTag: subjectTag.trim().slice(0, 40) || 'Japanese',
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return noteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudyNote(
  roomId: string,
  noteId: string,
  updates: { title: string; content: string; subjectTag: string; pinned: boolean },
): Promise<void> {
  const path = `rooms/${roomId}/notes/${noteId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'notes', noteId), {
      title: updates.title.trim().slice(0, 140) || 'Untitled Note',
      content: updates.content.slice(0, 8000),
      subjectTag: updates.subjectTag.trim().slice(0, 40) || 'Japanese',
      pinned: updates.pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyNote(roomId: string, noteId: string): Promise<void> {
  const path = `rooms/${roomId}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFlashcard(
  user: User,
  roomId: string,
  front: string,
  back: string,
): Promise<void> {
  const cleanFront = front.trim().slice(0, 500);
  const cleanBack = back.trim().slice(0, 1000);
  if (!cleanFront || !cleanBack) return;
  const cardId = makeId('card');
  const path = `rooms/${roomId}/flashcards/${cardId}`;
  try {
    await setDoc(doc(db, 'rooms', roomId, 'flashcards', cardId), {
      id: cardId,
      roomId,
      authorId: user.uid,
      front: cleanFront,
      back: cleanBack,
      mastered: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleFlashcardMastered(
  roomId: string,
  cardId: string,
  mastered: boolean,
): Promise<void> {
  const path = `rooms/${roomId}/flashcards/${cardId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'flashcards', cardId), {
      mastered,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFlashcard(roomId: string, cardId: string): Promise<void> {
  const path = `rooms/${roomId}/flashcards/${cardId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'flashcards', cardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createStudyTask(
  user: User,
  roomId: string,
  title: string,
): Promise<void> {
  const cleanTitle = title.trim().slice(0, 200);
  if (!cleanTitle) return;
  const taskId = makeId('task');
  const path = `rooms/${roomId}/tasks/${taskId}`;
  try {
    await setDoc(doc(db, 'rooms', roomId, 'tasks', taskId), {
      id: taskId,
      roomId,
      authorId: user.uid,
      title: cleanTitle,
      completed: false,
      completedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleStudyTask(
  user: User,
  roomId: string,
  taskId: string,
  completed: boolean,
): Promise<void> {
  const path = `rooms/${roomId}/tasks/${taskId}`;
  const completedBy = completed ? (user.displayName || 'Student').trim().slice(0, 80) : '';
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'tasks', taskId), {
      completed,
      completedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyTask(roomId: string, taskId: string): Promise<void> {
  const path = `rooms/${roomId}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function logFocusSession(
  user: User,
  roomId: string,
  roomTitle: string,
  durationMinutes: number,
  mode: 'focus' | 'short_break' | 'long_break',
): Promise<void> {
  const safeMinutes = Math.max(1, Math.min(240, Math.round(durationMinutes)));
  const sessionId = makeId('ses');
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', user.uid, 'sessions', sessionId), {
    uid: user.uid,
    roomId,
    roomTitle: roomTitle.trim().slice(0, 100) || 'Nihongo Study Room',
    durationMinutes: safeMinutes,
    mode,
    completedAt: serverTimestamp(),
  });
  if (mode === 'focus') {
    batch.update(doc(db, 'users', user.uid), {
      totalFocusMinutes: increment(safeMinutes),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/sessions/${sessionId}`);
  }
}

export async function seedStarterStudyContent(user: User, roomId: string): Promise<void> {
  const noteId = makeId('note');
  const cardId1 = makeId('card');
  const cardId2 = makeId('card');
  const cardId3 = makeId('card');
  const taskId = makeId('task');
  const authorName = (user.displayName || 'Student').trim().slice(0, 80) || 'Student';

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomId, 'notes', noteId), {
    id: noteId,
    roomId,
    authorId: user.uid,
    authorName,
    title: 'JLPT N5 Starter — Greetings & Kana Essentials',
    content:
      'Essential Japanese phrases for your first study session:\n\n• おはようございます (Ohayou gozaimasu) — Good morning\n• こんにちは (Konnichiwa) — Hello / Good afternoon\n• ありがとうございます (Arigatou gozaimasu) — Thank you very much\n• 日本語を勉強しています (Nihongo o benkyou shite imasu) — I am studying Japanese\n\nPrivate Room Access:\nOnly people you send your private invite link to can enter this room.',
    subjectTag: 'JLPT N5',
    pinned: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'rooms', roomId, 'flashcards', cardId1), {
    id: cardId1,
    roomId,
    authorId: user.uid,
    front: '日本語 (にほんご)',
    back: 'Nihongo — Japanese language',
    mastered: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'rooms', roomId, 'flashcards', cardId2), {
    id: cardId2,
    roomId,
    authorId: user.uid,
    front: '勉強する (べんきょうする)',
    back: 'Benkyou suru — To study',
    mastered: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'rooms', roomId, 'flashcards', cardId3), {
    id: cardId3,
    roomId,
    authorId: user.uid,
    front: 'よろしくお願いします',
    back: 'Yoroshiku onegaishimasu — Nice to meet you / Please treat me kindly',
    mastered: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'rooms', roomId, 'tasks', taskId), {
    id: taskId,
    roomId,
    authorId: user.uid,
    title: 'Practice Hiragana あ–そ rows on whiteboard & speaking call',
    completed: false,
    completedBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}/notes/${noteId}`);
  }
}

export { collection };
