import { useCallback, useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';

export interface VoiceParticipant {
  playerId: string;
  socketId: string;
  isMuted: boolean;
}

interface UseVoiceChatOptions {
  socket: Socket | null;
  roomCode: string;
  localPlayerId: string;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function useVoiceChat({ socket, roomCode, localPlayerId }: UseVoiceChatOptions) {
  const [isInVoice, setIsInVoice] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [participants, setParticipants] = useState<Record<string, VoiceParticipant>>({});
  const [speakingPlayerIds, setSpeakingPlayerIds] = useState<Record<string, boolean>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const audioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const isInVoiceRef = useRef(false);
  const isMutedRef = useRef(false);
  const isDeafenedRef = useRef(false);
  const localSpeakingRef = useRef(false);
  const roomCodeRef = useRef(roomCode);

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  useEffect(() => {
    isInVoiceRef.current = isInVoice;
  }, [isInVoice]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isDeafenedRef.current = isDeafened;
    audioElementsRef.current.forEach((audioEl) => {
      audioEl.muted = isDeafened;
    });
  }, [isDeafened]);

  const showError = useCallback((msg: string) => {
    setVoiceError(msg);
    setTimeout(() => {
      setVoiceError((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const closePeer = useCallback((peerSocketId: string) => {
    const pc = peersRef.current.get(peerSocketId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(peerSocketId);
    }
    pendingIceRef.current.delete(peerSocketId);
    const audioEl = audioElementsRef.current.get(peerSocketId);
    if (audioEl) {
      audioEl.srcObject = null;
      audioEl.remove();
      audioElementsRef.current.delete(peerSocketId);
    }
  }, []);

  const stopLocalMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localSpeakingRef.current) {
      localSpeakingRef.current = false;
      setSpeakingPlayerIds((prev) => {
        if (!prev[localPlayerId]) return prev;
        const next = { ...prev };
        delete next[localPlayerId];
        return next;
      });
    }
  }, [localPlayerId]);

  const createPeerConnection = useCallback(
    (peerSocketId: string, peerPlayerId: string) => {
      const existing = peersRef.current.get(peerSocketId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(peerSocketId, pc);

      // Attach local audio tracks if available
      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket && roomCodeRef.current) {
          socket.emit('voice:signal', {
            roomCode: roomCodeRef.current,
            targetSocketId: peerSocketId,
            signal: { type: 'ice', candidate: event.candidate.toJSON() },
          });
        }
      };

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (!remoteStream) return;

        let audioEl = audioElementsRef.current.get(peerSocketId);
        if (!audioEl) {
          audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          audioEl.setAttribute('playsinline', 'true');
          audioEl.style.display = 'none';
          document.body.appendChild(audioEl);
          audioElementsRef.current.set(peerSocketId, audioEl);
        }
        audioEl.srcObject = remoteStream;
        audioEl.muted = isDeafenedRef.current;
        audioEl.play().catch(() => {
          // Autoplay will resume on the next user gesture
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerSocketId);
          setSpeakingPlayerIds((prev) => {
            if (!prev[peerPlayerId]) return prev;
            const next = { ...prev };
            delete next[peerPlayerId];
            return next;
          });
        }
      };

      return pc;
    },
    [socket, closePeer]
  );

  const flushPendingIce = useCallback(async (peerSocketId: string, pc: RTCPeerConnection) => {
    const queue = pendingIceRef.current.get(peerSocketId);
    if (!queue || queue.length === 0) return;
    pendingIceRef.current.delete(peerSocketId);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const startLocalMeter = useCallback(
    (stream: MediaStream) => {
      stopLocalMeter();
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.6;
        source.connect(analyser);

        const data = new Uint8Array(analyser.frequencyBinCount);
        let silenceFrames = 0;

        const tick = () => {
          if (!isInVoiceRef.current) return;
          analyser.getByteFrequencyData(data);

          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            sum += data[i];
          }
          const avg = sum / data.length;
          const activeNow = !isMutedRef.current && avg > 18;

          if (activeNow) {
            silenceFrames = 0;
            if (!localSpeakingRef.current) {
              localSpeakingRef.current = true;
              setSpeakingPlayerIds((prev) => ({ ...prev, [localPlayerId]: true }));
              socket?.emit('voice:speaking', {
                roomCode: roomCodeRef.current,
                isSpeaking: true,
              });
            }
          } else if (localSpeakingRef.current) {
            silenceFrames += 1;
            if (silenceFrames > 14) {
              localSpeakingRef.current = false;
              setSpeakingPlayerIds((prev) => {
                const next = { ...prev };
                delete next[localPlayerId];
                return next;
              });
              socket?.emit('voice:speaking', {
                roomCode: roomCodeRef.current,
                isSpeaking: false,
              });
            }
          }

          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Speaking meter is optional if AudioContext is restricted
      }
    },
    [socket, localPlayerId, stopLocalMeter]
  );

  const leaveVoice = useCallback(
    (emitLeave = true) => {
      stopLocalMeter();

      peersRef.current.forEach((_, peerSocketId) => {
        closePeer(peerSocketId);
      });

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }

      if (emitLeave && socket && roomCodeRef.current && isInVoiceRef.current) {
        socket.emit('voice:leave', { roomCode: roomCodeRef.current });
      }

      isInVoiceRef.current = false;
      setIsInVoice(false);
      setIsConnecting(false);
      setIsMuted(false);
    },
    [socket, closePeer, stopLocalMeter]
  );

  const joinVoice = useCallback(async () => {
    if (!socket || !roomCodeRef.current || isInVoiceRef.current || isConnecting) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('Voice chat requires HTTPS and microphone support.');
      return;
    }

    setIsConnecting(true);
    setVoiceError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      localStreamRef.current = stream;
      isInVoiceRef.current = true;
      setIsInVoice(true);
      setIsMuted(false);
      isMutedRef.current = false;

      startLocalMeter(stream);
      socket.emit('voice:join', {
        roomCode: roomCodeRef.current,
        isMuted: false,
      });
    } catch (err: any) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      showError(
        denied
          ? 'Microphone permission denied. Allow mic access to talk.'
          : 'Could not access microphone on this device.'
      );
    } finally {
      setIsConnecting(false);
    }
  }, [socket, isConnecting, showError, startLocalMeter]);

  const toggleMute = useCallback(() => {
    if (!isInVoiceRef.current || !localStreamRef.current) return;
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });

    if (nextMuted && localSpeakingRef.current) {
      localSpeakingRef.current = false;
      setSpeakingPlayerIds((prev) => {
        const next = { ...prev };
        delete next[localPlayerId];
        return next;
      });
      socket?.emit('voice:speaking', {
        roomCode: roomCodeRef.current,
        isSpeaking: false,
      });
    }

    socket?.emit('voice:mute', {
      roomCode: roomCodeRef.current,
      isMuted: nextMuted,
    });
  }, [socket, localPlayerId]);

  const toggleDeafen = useCallback(() => {
    setIsDeafened((prev) => !prev);
  }, []);

  // Wire Socket.IO voice signaling events
  useEffect(() => {
    if (!socket) return;

    const handleVoiceState = ({ participants: list }: { participants: VoiceParticipant[] }) => {
      const map: Record<string, VoiceParticipant> = {};
      const activeIds = new Set<string>();
      (list || []).forEach((vp) => {
        map[vp.playerId] = vp;
        activeIds.add(vp.playerId);
      });
      setParticipants(map);

      // Clear speaking flags for anyone who left voice or muted
      setSpeakingPlayerIds((prev) => {
        let changed = false;
        const next = { ...prev };
        Object.keys(next).forEach((pid) => {
          if (!activeIds.has(pid) || map[pid]?.isMuted) {
            delete next[pid];
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    };

    const handlePeerJoined = async ({
      playerId: peerPlayerId,
      socketId: peerSocketId,
    }: {
      playerId: string;
      socketId: string;
    }) => {
      if (!isInVoiceRef.current || !peerSocketId || peerSocketId === socket.id) return;
      try {
        const pc = createPeerConnection(peerSocketId, peerPlayerId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('voice:signal', {
          roomCode: roomCodeRef.current,
          targetSocketId: peerSocketId,
          signal: { type: 'offer', sdp: offer },
        });
      } catch {
        // Ignore transient offer failure
      }
    };

    const handlePeerLeft = ({
      playerId: peerPlayerId,
      socketId: peerSocketId,
    }: {
      playerId: string;
      socketId: string;
    }) => {
      closePeer(peerSocketId);
      setSpeakingPlayerIds((prev) => {
        if (!prev[peerPlayerId]) return prev;
        const next = { ...prev };
        delete next[peerPlayerId];
        return next;
      });
    };

    const handleSpeaking = ({
      playerId,
      isSpeaking,
    }: {
      playerId: string;
      isSpeaking: boolean;
    }) => {
      setSpeakingPlayerIds((prev) => {
        if (isSpeaking && prev[playerId]) return prev;
        if (!isSpeaking && !prev[playerId]) return prev;
        const next = { ...prev };
        if (isSpeaking) {
          next[playerId] = true;
        } else {
          delete next[playerId];
        }
        return next;
      });
    };

    const handleSignal = async ({
      fromSocketId,
      fromPlayerId,
      signal,
    }: {
      fromSocketId: string;
      fromPlayerId: string;
      signal: any;
    }) => {
      if (!isInVoiceRef.current || !fromSocketId || !signal) return;

      try {
        const pc = createPeerConnection(fromSocketId, fromPlayerId);

        if (signal.type === 'offer' && signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await flushPendingIce(fromSocketId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('voice:signal', {
            roomCode: roomCodeRef.current,
            targetSocketId: fromSocketId,
            signal: { type: 'answer', sdp: answer },
          });
        } else if (signal.type === 'answer' && signal.sdp) {
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            await flushPendingIce(fromSocketId, pc);
          }
        } else if (signal.type === 'ice' && signal.candidate) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } else {
            const list = pendingIceRef.current.get(fromSocketId) || [];
            list.push(signal.candidate);
            pendingIceRef.current.set(fromSocketId, list);
          }
        }
      } catch {
        // Ignore transient signaling race conditions
      }
    };

    socket.on('voice:state', handleVoiceState);
    socket.on('voice:peer-joined', handlePeerJoined);
    socket.on('voice:peer-left', handlePeerLeft);
    socket.on('voice:speaking', handleSpeaking);
    socket.on('voice:signal', handleSignal);

    return () => {
      socket.off('voice:state', handleVoiceState);
      socket.off('voice:peer-joined', handlePeerJoined);
      socket.off('voice:peer-left', handlePeerLeft);
      socket.off('voice:speaking', handleSpeaking);
      socket.off('voice:signal', handleSignal);
    };
  }, [socket, createPeerConnection, closePeer, flushPendingIce]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      leaveVoice(true);
    };
  }, [leaveVoice]);

  return {
    isInVoice,
    isConnecting,
    isMuted,
    isDeafened,
    voiceError,
    participants,
    speakingPlayerIds,
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
  };
}
