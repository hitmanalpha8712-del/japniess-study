import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  Send,
  FileText,
  Trash2,
} from 'lucide-react';
import type { PeerInfo, RoomMessage } from '../types/study';
import { sendRoomMessage } from '../lib/firestoreActions';
import { deleteDoc, doc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

interface CallChatPanelProps {
  roomId: string;
  user: User;
  isHost: boolean;
  peers: PeerInfo[];
  myPeerId: string;
  messages: RoomMessage[];
  typingNames: string[];
  inCall: boolean;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  callError: string | null;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  onJoinCall: (opts: { video: boolean }) => Promise<void>;
  onLeaveCall: () => void;
  onToggleMic: () => void;
  onToggleCamera: () => Promise<void>;
  onToggleScreenShare: () => Promise<void>;
  onTyping: (typing: boolean) => void;
}

function StreamTile({
  stream,
  muted,
  mirrored,
  displayName,
  photoURL,
  audioEnabled,
  videoEnabled,
  isSelf,
}: {
  stream: MediaStream | null;
  muted: boolean;
  mirrored?: boolean;
  displayName: string;
  photoURL: string;
  audioEnabled: boolean;
  videoEnabled: boolean;
  isSelf?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasVideoTrack = Boolean(stream && stream.getVideoTracks().length > 0 && videoEnabled);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
    if (audioRef.current && stream && !muted) {
      audioRef.current.srcObject = stream;
    }
  }, [stream, muted, hasVideoTrack]);

  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-900 border border-slate-800 flex items-center justify-center">
      {!muted && stream && <audio ref={audioRef} autoPlay playsInline />}

      {hasVideoTrack ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className={`w-full h-full object-cover ${mirrored ? '-scale-x-100' : ''}`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 p-3">
          {photoURL ? (
            <img
              src={photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover border border-slate-700"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-sky-700 text-white text-xs font-semibold flex items-center justify-center">
              {initials || 'ST'}
            </div>
          )}
          <span className="text-xs text-slate-300 font-medium">Audio Connected</span>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-white truncate">
          {isSelf ? `${displayName} (You)` : displayName}
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-200 shrink-0">
          {audioEnabled ? (
            <Mic className="w-3 h-3 text-emerald-400" />
          ) : (
            <MicOff className="w-3 h-3 text-red-400" />
          )}
        </span>
      </div>
    </div>
  );
}

export function CallChatPanel({
  roomId,
  user,
  isHost,
  peers,
  myPeerId,
  messages,
  typingNames,
  inCall,
  audioEnabled,
  videoEnabled,
  screenSharing,
  callError,
  localStream,
  remoteStreams,
  onJoinCall,
  onLeaveCall,
  onToggleMic,
  onToggleCamera,
  onToggleScreenShare,
  onTyping,
}: CallChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const remoteInCallPeers = peers.filter(
    (p) => p.peerId !== myPeerId && p.inCall,
  );
  const totalInCall = (inCall ? 1 : 0) + remoteInCallPeers.length;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleInputChange = (val: string) => {
    setText(val);
    onTyping(Boolean(val.trim()));
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      onTyping(false);
    }, 1800);
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    const draft = text;
    setText('');
    onTyping(false);
    setSending(true);
    try {
      await sendRoomMessage(user, roomId, draft);
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    const path = `rooms/${roomId}/messages/${msgId}`;
    try {
      await deleteDoc(doc(db, 'rooms', roomId, 'messages', msgId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900">
      {/* Call Dock */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Voice &amp; Video Call
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {totalInCall === 0
                ? 'Ready to start a call'
                : `${totalInCall} ${totalInCall === 1 ? 'person' : 'people'} in call`}
            </p>
          </div>
        </div>

        {callError && (
          <p role="alert" className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2 mb-3">
            {callError}
          </p>
        )}

        {!inCall ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void onJoinCall({ video: false })}
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              Voice Call
            </button>
            <button
              type="button"
              onClick={() => void onJoinCall({ video: true })}
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 text-white transition-colors whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5" />
              Video Call
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              className={`grid gap-2 ${
                remoteInCallPeers.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              <StreamTile
                stream={localStream}
                muted
                mirrored={!screenSharing}
                displayName={user.displayName || 'You'}
                photoURL={user.photoURL || ''}
                audioEnabled={audioEnabled}
                videoEnabled={videoEnabled || screenSharing}
                isSelf
              />

              {remoteInCallPeers.map((peer) => (
                <StreamTile
                  key={peer.peerId}
                  stream={remoteStreams[peer.peerId] || null}
                  muted={false}
                  displayName={peer.displayName}
                  photoURL={peer.photoURL}
                  audioEnabled={peer.audioEnabled}
                  videoEnabled={peer.videoEnabled || peer.screenSharing}
                />
              ))}
            </div>

            {remoteInCallPeers.length === 0 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                Connected · Send your private invite link so invited partners can join this call.
              </p>
            )}

            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onToggleMic}
                aria-label={audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
                title={audioEnabled ? 'Mute' : 'Unmute'}
                className={`p-2.5 rounded-lg border transition-colors ${
                  audioEnabled
                    ? 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    : 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
                }`}
              >
                {audioEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => void onToggleCamera()}
                aria-label={videoEnabled ? 'Turn off camera' : 'Turn on camera'}
                title={videoEnabled ? 'Camera Off' : 'Camera On'}
                className={`p-2.5 rounded-lg border transition-colors ${
                  videoEnabled
                    ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {videoEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => void onToggleScreenShare()}
                aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
                title={screenSharing ? 'Stop Share' : 'Share Screen'}
                className={`p-2.5 rounded-lg border transition-colors ${
                  screenSharing
                    ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <MonitorUp className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onLeaveCall}
                aria-label="Leave call"
                title="End Call"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors whitespace-nowrap"
              >
                <PhoneOff className="w-4 h-4" />
                <span>End</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Room Chat */}
      <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Room Chat
        </h2>
        <span className="text-xs text-slate-400 tabular-nums">{messages.length} messages</span>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-[220px]">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-8">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No messages yet
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Say salam, ask a question, or share a study note below.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderId === user.uid;
            const timeLabel = msg.createdAt
              ? msg.createdAt.toDate().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Sending';

            return (
              <div
                key={msg.id}
                className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {isMine ? 'You' : msg.senderName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{timeLabel}</span>
                  {(isMine || isHost) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteMessage(msg.id)}
                      aria-label="Delete message"
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-red-600 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2 text-sm leading-relaxed ${
                    isMine
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {msg.kind === 'note_ref' && msg.refTitle && (
                    <div
                      className={`flex items-center gap-1.5 text-xs font-semibold mb-1 pb-1 border-b ${
                        isMine
                          ? 'border-sky-500 text-sky-100'
                          : 'border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{msg.refTitle}</span>
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {typingNames.length > 0 && (
        <div className="px-4 py-1 text-[11px] text-slate-500 dark:text-slate-400">
          {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing...
        </div>
      )}

      <form
        onSubmit={(e) => void handleSend(e)}
        className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => handleInputChange(e.target.value)}
          maxLength={2000}
          placeholder="Message your study room..."
          aria-label="Chat message"
          className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          aria-label="Send message"
          className="p-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white transition-colors shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
