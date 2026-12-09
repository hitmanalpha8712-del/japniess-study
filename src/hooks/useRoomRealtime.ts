import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { PeerInfo, TimerState, WhiteboardStroke } from '../types/study';

interface UseRoomRealtimeOptions {
  roomId: string | null;
  user: User | null;
  onTimerComplete?: (mode: TimerState['mode'], durationMinutes: number) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const DEFAULT_TIMER: TimerState = {
  mode: 'focus',
  durationSec: 25 * 60,
  remainingSec: 25 * 60,
  running: false,
  lastTickAt: Date.now(),
};

export function useRoomRealtime({ roomId, user, onTimerComplete }: UseRoomRealtimeOptions) {
  const peerIdRef = useRef<string>(
    `${user?.uid || 'anon'}_${Math.random().toString(36).slice(2, 8)}`,
  );
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const [wsConnected, setWsConnected] = useState(false);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [typingPeers, setTypingPeers] = useState<Record<string, string>>({});
  const [timer, setTimer] = useState<TimerState>(DEFAULT_TIMER);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([]);

  // WebRTC call state
  const [inCall, setInCall] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const inCallRef = useRef(false);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const onTimerCompleteRef = useRef(onTimerComplete);
  onTimerCompleteRef.current = onTimerComplete;
  const completedFlagRef = useRef(false);

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const cleanupPeerConnection = useCallback((remotePeerId: string) => {
    const pc = peerConnectionsRef.current.get(remotePeerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peerConnectionsRef.current.delete(remotePeerId);
    }
    pendingIceRef.current.delete(remotePeerId);
    setRemoteStreams((prev) => {
      if (!(remotePeerId in prev)) return prev;
      const next = { ...prev };
      delete next[remotePeerId];
      return next;
    });
  }, []);

  const stopAllMedia = useCallback(() => {
    peerConnectionsRef.current.forEach((_, id) => cleanupPeerConnection(id));
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    cameraStreamRef.current = null;
    screenStreamRef.current = null;
    inCallRef.current = false;
    setLocalStream(null);
    setInCall(false);
    setVideoEnabled(false);
    setScreenSharing(false);
    setRemoteStreams({});
  }, [cleanupPeerConnection]);

  const createPeerConnection = useCallback(
    (remotePeerId: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionsRef.current.set(remotePeerId, pc);

      const currentStream = localStreamRef.current;
      if (currentStream) {
        currentStream.getTracks().forEach((track) => {
          pc.addTrack(track, currentStream);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'webrtc:ice',
            targetPeerId: remotePeerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (stream) {
          setRemoteStreams((prev) => ({
            ...prev,
            [remotePeerId]: stream,
          }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeerConnection(remotePeerId);
        }
      };

      return pc;
    },
    [cleanupPeerConnection, sendWs],
  );

  const flushPendingIce = useCallback(async (remotePeerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(remotePeerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(remotePeerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  // Connect & maintain WebSocket room session
  useEffect(() => {
    if (!roomId || !user) {
      stopAllMedia();
      setPeers([]);
      setStrokes([]);
      setWsConnected(false);
      return;
    }

    peerIdRef.current = `${user.uid}_${Math.random().toString(36).slice(2, 8)}`;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) {
          ws.close();
          return;
        }
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomId,
            peerId: peerIdRef.current,
            uid: user.uid,
            displayName: user.displayName || 'Student',
            photoURL: user.photoURL || '',
          }),
        );
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type;

        if (type === 'room:init') {
          setPeers(Array.isArray(msg.peers) ? (msg.peers as PeerInfo[]) : []);
          if (msg.timer) {
            const incomingTimer = msg.timer as TimerState;
            setTimer(incomingTimer);
            completedFlagRef.current = incomingTimer.remainingSec === 0;
          }
          if (Array.isArray(msg.strokes)) {
            setStrokes(msg.strokes as WhiteboardStroke[]);
          }
        } else if (type === 'presence:state') {
          setPeers(Array.isArray(msg.peers) ? (msg.peers as PeerInfo[]) : []);
        } else if (type === 'timer:state' && msg.timer) {
          const incomingTimer = msg.timer as TimerState;
          setTimer(incomingTimer);
          completedFlagRef.current = incomingTimer.remainingSec === 0;
        } else if (type === 'board:stroke' && msg.stroke) {
          const incomingStroke = msg.stroke as WhiteboardStroke;
          setStrokes((prev) =>
            prev.some((s) => s.id === incomingStroke.id) ? prev : [...prev, incomingStroke],
          );
        } else if (type === 'board:clear') {
          setStrokes([]);
        } else if (type === 'typing:start') {
          const pId = String(msg.peerId || '');
          const name = String(msg.displayName || 'Someone');
          if (pId) {
            setTypingPeers((prev) => ({ ...prev, [pId]: name }));
          }
        } else if (type === 'typing:stop') {
          const pId = String(msg.peerId || '');
          if (pId) {
            setTypingPeers((prev) => {
              if (!(pId in prev)) return prev;
              const next = { ...prev };
              delete next[pId];
              return next;
            });
          }
        } else if (type === 'call:peer_joined') {
          const joinedPeer = msg.peer as PeerInfo | undefined;
          if (!joinedPeer || !inCallRef.current || joinedPeer.peerId === peerIdRef.current) return;
          const pc = createPeerConnection(joinedPeer.peerId);
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'webrtc:offer',
              targetPeerId: joinedPeer.peerId,
              sdp: offer,
            });
          } catch {
            // Ignore transient negotiation error
          }
        } else if (type === 'call:peer_left') {
          const leftPeerId = String(msg.peerId || '');
          if (leftPeerId) {
            cleanupPeerConnection(leftPeerId);
          }
        } else if (type === 'webrtc:offer') {
          const fromPeerId = String(msg.fromPeerId || '');
          const sdp = msg.sdp as RTCSessionDescriptionInit | undefined;
          if (!fromPeerId || !sdp || !inCallRef.current) return;
          const pc = createPeerConnection(fromPeerId);
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingIce(fromPeerId, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({
              type: 'webrtc:answer',
              targetPeerId: fromPeerId,
              sdp: answer,
            });
          } catch {
            // Ignore transient negotiation error
          }
        } else if (type === 'webrtc:answer') {
          const fromPeerId = String(msg.fromPeerId || '');
          const sdp = msg.sdp as RTCSessionDescriptionInit | undefined;
          const pc = peerConnectionsRef.current.get(fromPeerId);
          if (!pc || !sdp) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingIce(fromPeerId, pc);
          } catch {
            // Ignore transient negotiation error
          }
        } else if (type === 'webrtc:ice') {
          const fromPeerId = String(msg.fromPeerId || '');
          const candidate = msg.candidate as RTCIceCandidateInit | undefined;
          if (!fromPeerId || !candidate) return;
          const pc = peerConnectionsRef.current.get(fromPeerId);
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {
              // Ignore stale ICE
            }
          } else {
            const existingQueue = pendingIceRef.current.get(fromPeerId) || [];
            existingQueue.push(candidate);
            pendingIceRef.current.set(fromPeerId, existingQueue);
          }
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!unmounted) {
          reconnectTimerRef.current = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    const pingInterval = window.setInterval(() => {
      sendWs({ type: 'ping' });
    }, 25000);

    return () => {
      unmounted = true;
      window.clearInterval(pingInterval);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      stopAllMedia();
      setTypingPeers({});
    };
  }, [
    cleanupPeerConnection,
    createPeerConnection,
    flushPendingIce,
    roomId,
    sendWs,
    stopAllMedia,
    user,
  ]);

  // Local smooth timer countdown
  useEffect(() => {
    if (!timer.running) return;
    const interval = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev.running) return prev;
        if (prev.remainingSec <= 1) {
          if (!completedFlagRef.current) {
            completedFlagRef.current = true;
            onTimerCompleteRef.current?.(prev.mode, Math.max(1, Math.round(prev.durationSec / 60)));
          }
          return { ...prev, remainingSec: 0, running: false };
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timer.running]);

  const joinCall = useCallback(
    async ({ video }: { video: boolean }) => {
      setCallError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCallError('Your browser does not support voice or video calling here.');
        return;
      }

      let stream: MediaStream;
      let actualVideo = video;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: video ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        });
      } catch {
        if (video) {
          // Graceful fallback to audio-only if camera isn't available
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            actualVideo = false;
            setCallError('Camera unavailable — joined with microphone audio.');
          } catch {
            setCallError('Microphone access was blocked. Allow microphone permission to join the call.');
            return;
          }
        } else {
          setCallError('Microphone access was blocked. Allow microphone permission to join the call.');
          return;
        }
      }

      cameraStreamRef.current = stream;
      localStreamRef.current = stream;
      inCallRef.current = true;
      setLocalStream(stream);
      setInCall(true);
      setAudioEnabled(true);
      setVideoEnabled(actualVideo);
      setScreenSharing(false);

      sendWs({
        type: 'call:join',
        audioEnabled: true,
        videoEnabled: actualVideo,
      });
    },
    [sendWs],
  );

  const leaveCall = useCallback(() => {
    sendWs({ type: 'call:leave' });
    stopAllMedia();
    setCallError(null);
  }, [sendWs, stopAllMedia]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextEnabled = !audioEnabled;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = nextEnabled;
    });
    setAudioEnabled(nextEnabled);
    sendWs({ type: 'call:media', audioEnabled: nextEnabled });
  }, [audioEnabled, sendWs]);

  const toggleCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const existingVideoTracks = stream.getVideoTracks();
    if (existingVideoTracks.length > 0 && !screenSharing) {
      const nextEnabled = !videoEnabled;
      existingVideoTracks.forEach((t) => {
        t.enabled = nextEnabled;
      });
      setVideoEnabled(nextEnabled);
      sendWs({ type: 'call:media', videoEnabled: nextEnabled });
      return;
    }

    // Acquire camera if user originally joined audio-only
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const camTrack = camStream.getVideoTracks()[0];
      if (!camTrack) return;
      stream.addTrack(camTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setVideoEnabled(true);
      sendWs({ type: 'call:media', videoEnabled: true });

      for (const [remotePeerId, pc] of peerConnectionsRef.current.entries()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(camTrack);
        } else {
          pc.addTrack(camTrack, stream);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs({ type: 'webrtc:offer', targetPeerId: remotePeerId, sdp: offer });
        }
      }
    } catch {
      setCallError('Unable to enable camera. Check camera permissions.');
    }
  }, [screenSharing, sendWs, videoEnabled]);

  const stopScreenShare = useCallback(async () => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenSharing(false);
    sendWs({ type: 'call:media', screenSharing: false });

    const stream = localStreamRef.current;
    if (!stream) return;
    const camTrack = cameraStreamRef.current?.getVideoTracks()[0] || null;
    for (const pc of peerConnectionsRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(camTrack);
      }
    }
    setLocalStream(new MediaStream(stream.getTracks()));
  }, [sendWs]);

  const toggleScreenShare = useCallback(async () => {
    if (screenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia || !localStreamRef.current) return;
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = displayStream;
      setScreenSharing(true);
      sendWs({ type: 'call:media', screenSharing: true });

      screenTrack.onended = () => {
        void stopScreenShare();
      };

      const previewStream = new MediaStream([
        ...localStreamRef.current.getAudioTracks(),
        screenTrack,
      ]);
      setLocalStream(previewStream);

      for (const [remotePeerId, pc] of peerConnectionsRef.current.entries()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, previewStream);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs({ type: 'webrtc:offer', targetPeerId: remotePeerId, sdp: offer });
        }
      }
    } catch {
      // User cancelled screen share picker
    }
  }, [screenSharing, sendWs, stopScreenShare]);

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      sendWs({ type: isTyping ? 'typing:start' : 'typing:stop' });
    },
    [sendWs],
  );

  const timerAction = useCallback(
    (
      action: 'start' | 'pause' | 'reset' | 'set_mode',
      mode?: TimerState['mode'],
      customMinutes?: number,
    ) => {
      sendWs({ type: 'timer:action', action, mode, customMinutes });
    },
    [sendWs],
  );

  const emitStroke = useCallback(
    (stroke: WhiteboardStroke) => {
      setStrokes((prev) => [...prev, stroke]);
      sendWs({ type: 'board:stroke', stroke });
    },
    [sendWs],
  );

  const clearBoard = useCallback(() => {
    setStrokes([]);
    sendWs({ type: 'board:clear' });
  }, [sendWs]);

  return {
    myPeerId: peerIdRef.current,
    wsConnected,
    peers,
    typingNames: Object.values(typingPeers),
    timer,
    strokes,
    inCall,
    audioEnabled,
    videoEnabled,
    screenSharing,
    callError,
    localStream,
    remoteStreams,
    joinCall,
    leaveCall,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    sendTyping,
    timerAction,
    emitStroke,
    clearBoard,
  };
}
