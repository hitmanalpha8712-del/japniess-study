import type { Timestamp } from 'firebase/firestore';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  studyFocus: string;
  totalFocusMinutes: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StudySession {
  id: string;
  uid: string;
  roomId: string;
  roomTitle: string;
  durationMinutes: number;
  mode: 'focus' | 'short_break' | 'long_break';
  completedAt: Timestamp;
}

export interface JoinedRoomRef {
  uid: string;
  roomId: string;
  title: string;
  subject: string;
  role: 'host' | 'member';
  joinedAt: Timestamp;
}

export interface StudyRoom {
  id: string;
  title: string;
  subject: string;
  hostId: string;
  hostName: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RoomInvite {
  token: string;
  roomId: string;
  title: string;
  subject: string;
  active: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface RoomMember {
  uid: string;
  roomId: string;
  displayName: string;
  photoURL: string;
  role: 'host' | 'member';
  inviteToken: string;
  joinedAt: Timestamp;
}

export interface RoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderPhoto: string;
  text: string;
  kind: 'text' | 'note_ref';
  refTitle: string;
  createdAt: Timestamp | null;
}

export interface StudyNote {
  id: string;
  roomId: string;
  authorId: string;
  authorName: string;
  title: string;
  content: string;
  subjectTag: string;
  pinned: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Flashcard {
  id: string;
  roomId: string;
  authorId: string;
  front: string;
  back: string;
  mastered: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StudyTask {
  id: string;
  roomId: string;
  authorId: string;
  title: string;
  completed: boolean;
  completedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PeerInfo {
  peerId: string;
  uid: string;
  displayName: string;
  photoURL: string;
  inCall: boolean;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
}

export interface TimerState {
  mode: 'focus' | 'short_break' | 'long_break';
  durationSec: number;
  remainingSec: number;
  running: boolean;
  lastTickAt: number;
}

export interface WhiteboardPoint {
  x: number;
  y: number;
}

export interface WhiteboardStroke {
  id: string;
  color: string;
  width: number;
  points: WhiteboardPoint[];
}
