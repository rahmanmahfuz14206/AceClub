import { useCallback, useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import {
  RELAY_SAMPLE_RATE,
  decodeMuLawToFloat32,
  encodePcmToMuLaw,
} from '../engine/audioCodec';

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

const DEFAULT_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 10,
};

const RELAY_FALLBACK_TIMEOUT_MS = 4000;
const RELAY_FLUSH_SAMPLES = 2048; // ~128ms chunks at 16 kHz -> crisp latency, low packet rate

export function useVoiceChat({ socket, roomCode, localPlayerId }: UseVoiceChatOptions) {
  const [isInVoice, setIsInVoice] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [participants, setParticipants] = useState<Record<string, VoiceParticipant>>({});
  const [speakingPlayerIds, setSpeakingPlayerIds] = useState<Record<string, boolean>>({});

  const rtcConfigRef = useRef<RTCConfiguration>(DEFAULT_RTC_CONFIG);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const audioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const fallbackTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const relayPeersRef = useRef<Set<string>>(new Set());

  // Local meter + relay capture context
  const captureCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const rafRef = useRef<number | null>(null);

  // Remote relay playback context (unlocked during Join Voice user gesture for iOS & Android!)
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackGainRef = useRef<GainNode | null>(null);
  const playbackCursorsRef = useRef<Map<string, number>>(new Map());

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
    audioElementsRef.current.forEach((audioEl, peerSocketId) => {
      audioEl.muted = isDeafened || relayPeersRef.current.has(peerSocketId);
    });
    if (playbackGainRef.current && playbackCtxRef.current) {
      playbackGainRef.current.gain.setValueAtTime(
        isDeafened ? 0 : 1,
        playbackCtxRef.current.currentTime
      );
    }
  }, [isDeafened]);

  const showError = useCallback((msg: string) => {
    setVoiceError(msg);
    setTimeout(() => {
      setVoiceError((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const clearFallbackTimer = useCallback((peerSocketId: string) => {
    const timer = fallbackTimersRef.current.get(peerSocketId);
    if (timer) {
      clearTimeout(timer);
      fallbackTimersRef.current.delete(peerSocketId);
    }
  }, []);

  const setPeerRelayMode = useCallback(
    (peerSocketId: string, enabled: boolean, notifyPeer = true) => {
      const already = relayPeersRef.current.has(peerSocketId);
      if (enabled) {
        if (!already) {
          relayPeersRef.current.add(peerSocketId);
        }
        clearFallbackTimer(peerSocketId);
        // Mute WebRTC <audio> element for this peer while relay is active (no double-audio echo!)
        const audioEl = audioElementsRef.current.get(peerSocketId);
        if (audioEl) {
          audioEl.muted = true;
        }
      } else {
        if (already) {
          relayPeersRef.current.delete(peerSocketId);
        }
        playbackCursorsRef.current.delete(peerSocketId);
        const audioEl = audioElementsRef.current.get(peerSocketId);
        if (audioEl) {
          audioEl.muted = isDeafenedRef.current;
        }
      }

      if (notifyPeer && already !== enabled && socket && roomCodeRef.current) {
        socket.emit('voice:relay-mode', {
          roomCode: roomCodeRef.current,
          targetSocketId: peerSocketId,
          enabled,
        });
      }
    },
    [socket, clearFallbackTimer]
  );

  const fetchIceConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/ice-servers');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
        rtcConfigRef.current = {
          iceServers: data.iceServers,
          iceCandidatePoolSize: 10,
        };
      }
    } catch {
      // Keep default STUN servers; relay fallback still guarantees cross-network audio
    }
  }, []);

  const closePeer = useCallback(
    (peerSocketId: string) => {
      clearFallbackTimer(peerSocketId);
      relayPeersRef.current.delete(peerSocketId);
      playbackCursorsRef.current.delete(peerSocketId);

      const pc = peersRef.current.get(peerSocketId);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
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
    },
    [clearFallbackTimer]
  );

  const stopLocalAudioPipeline = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentGainRef.current = null;
    }
    if (captureCtxRef.current) {
      captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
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

  const stopPlaybackContext = useCallback(() => {
    playbackCursorsRef.current.clear();
    if (playbackGainRef.current) {
      try {
        playbackGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      playbackGainRef.current = null;
    }
    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }
  }, []);

  const ensurePlaybackContext = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
        const ctx = new AudioCtx();
        const gain = ctx.createGain();
        gain.gain.value = isDeafenedRef.current ? 0 : 1;
        gain.connect(ctx.destination);
        playbackCtxRef.current = ctx;
        playbackGainRef.current = gain;
      }

      if (playbackCtxRef.current.state === 'suspended') {
        playbackCtxRef.current.resume().catch(() => {});
      }
      return playbackCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const playRelayedChunk = useCallback(
    (fromSocketId: string, raw: ArrayBuffer | Uint8Array) => {
      if (isDeafenedRef.current || !isInVoiceRef.current) return;
      // If direct WebRTC is already active (not in relay mode), ignore duplicate relay audio
      if (!relayPeersRef.current.has(fromSocketId)) return;

      const ctx = ensurePlaybackContext();
      const gain = playbackGainRef.current;
      if (!ctx || !gain) return;

      const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
      if (bytes.length === 0) return;

      const floats = decodeMuLawToFloat32(bytes);
      const buffer = ctx.createBuffer(1, floats.length, RELAY_SAMPLE_RATE);
      buffer.getChannelData(0).set(floats);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(gain);

      const now = ctx.currentTime;
      const lastCursor = playbackCursorsRef.current.get(fromSocketId) ?? now;
      // Keep jitter buffer tight: reset cursor if behind or drifted too far ahead
      let startAt = lastCursor;
      if (startAt < now + 0.015 || startAt > now + 0.45) {
        startAt = now + 0.04;
      }
      src.start(startAt);
      playbackCursorsRef.current.set(fromSocketId, startAt + buffer.duration);
    },
    [ensurePlaybackContext]
  );

  const scheduleRelayFallback = useCallback(
    (peerSocketId: string) => {
      if (relayPeersRef.current.has(peerSocketId) || fallbackTimersRef.current.has(peerSocketId)) {
        return;
      }
      const timer = setTimeout(() => {
        fallbackTimersRef.current.delete(peerSocketId);
        const pc = peersRef.current.get(peerSocketId);
        const connected =
          pc &&
          (pc.connectionState === 'connected' ||
            pc.iceConnectionState === 'connected' ||
            pc.iceConnectionState === 'completed');
        if (!connected && isInVoiceRef.current) {
          // Cross-network NAT / mobile carrier blocked direct WebRTC P2P -> switch to Socket.IO relay!
          setPeerRelayMode(peerSocketId, true, true);
        }
      }, RELAY_FALLBACK_TIMEOUT_MS);
      fallbackTimersRef.current.set(peerSocketId, timer);
    },
    [setPeerRelayMode]
  );

  const createPeerConnection = useCallback(
    (peerSocketId: string, peerPlayerId: string) => {
      const existing = peersRef.current.get(peerSocketId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(rtcConfigRef.current);
      peersRef.current.set(peerSocketId, pc);

      // Start fallback timer immediately so cross-network peers never stay silent
      scheduleRelayFallback(peerSocketId);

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
        audioEl.muted = isDeafenedRef.current || relayPeersRef.current.has(peerSocketId);
        audioEl.play().catch(() => {
          // Will play cleanly on relay fallback or next interaction
        });
      };

      const handleStateCheck = () => {
        const cs = pc.connectionState;
        const ics = pc.iceConnectionState;

        if (cs === 'connected' || ics === 'connected' || ics === 'completed') {
          // Direct P2P WebRTC succeeded! Turn off relay to save server bandwidth & prevent echo.
          clearFallbackTimer(peerSocketId);
          setPeerRelayMode(peerSocketId, false, true);
        } else if (cs === 'failed' || ics === 'failed') {
          // Switch immediately to relay fallback without dropping the voice participant
          if (isInVoiceRef.current) {
            setPeerRelayMode(peerSocketId, true, true);
          }
        } else if (cs === 'disconnected' || ics === 'disconnected') {
          scheduleRelayFallback(peerSocketId);
        } else if (cs === 'closed') {
          setSpeakingPlayerIds((prev) => {
            if (!prev[peerPlayerId]) return prev;
            const next = { ...prev };
            delete next[peerPlayerId];
            return next;
          });
        }
      };

      pc.onconnectionstatechange = handleStateCheck;
      pc.oniceconnectionstatechange = handleStateCheck;

      return pc;
    },
    [socket, clearFallbackTimer, scheduleRelayFallback, setPeerRelayMode]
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

  const startLocalAudioPipeline = useCallback(
    (stream: MediaStream) => {
      stopLocalAudioPipeline();
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        captureCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.6;
        source.connect(analyser);

        // Lightweight relay encoder (only emits bytes when speaking AND >= 1 peer needs relay)
        let pendingChunks: Float32Array[] = [];
        let pendingSamples = 0;
        let hangoverFrames = 0;
        const processor = ctx.createScriptProcessor(1024, 1, 1);
        const silentGain = ctx.createGain();
        silentGain.gain.value = 0;

        processor.onaudioprocess = (event) => {
          if (!isInVoiceRef.current || isMutedRef.current) {
            pendingChunks = [];
            pendingSamples = 0;
            hangoverFrames = 0;
            return;
          }
          if (relayPeersRef.current.size === 0 || !socket || !roomCodeRef.current) {
            pendingChunks = [];
            pendingSamples = 0;
            return;
          }

          const input = event.inputBuffer.getChannelData(0);
          // Simple RMS energy voice-activity gate (saves bandwidth when quiet)
          let sq = 0;
          for (let i = 0; i < input.length; i++) {
            sq += input[i] * input[i];
          }
          const rms = Math.sqrt(sq / input.length);
          if (rms > 0.012 || localSpeakingRef.current) {
            hangoverFrames = 10; // ~200ms tail so words aren't clipped
          } else if (hangoverFrames > 0) {
            hangoverFrames--;
          } else {
            pendingChunks = [];
            pendingSamples = 0;
            return;
          }

          // Copy buffer slice safely
          const copy = new Float32Array(input.length);
          copy.set(input);
          pendingChunks.push(copy);
          pendingSamples += copy.length;

          const targetSamples = Math.round((RELAY_FLUSH_SAMPLES / RELAY_SAMPLE_RATE) * ctx.sampleRate);
          if (pendingSamples >= targetSamples) {
            const merged = new Float32Array(pendingSamples);
            let offset = 0;
            for (const c of pendingChunks) {
              merged.set(c, offset);
              offset += c.length;
            }
            pendingChunks = [];
            pendingSamples = 0;

            const encoded = encodePcmToMuLaw(merged, ctx.sampleRate);
            if (encoded.length > 0 && encoded.length <= 8192) {
              socket.emit('voice:audio-chunk', {
                roomCode: roomCodeRef.current,
                targetSocketIds: Array.from(relayPeersRef.current),
                data: encoded.buffer,
              });
            }
          }
        };

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(ctx.destination);
        processorRef.current = processor;
        silentGainRef.current = silentGain;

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
          const activeNow = !isMutedRef.current && avg > 16;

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
        // Speaking meter / relay pipeline is best-effort if AudioContext is restricted
      }
    },
    [socket, localPlayerId, stopLocalAudioPipeline]
  );

  const leaveVoice = useCallback(
    (emitLeave = true) => {
      stopLocalAudioPipeline();
      stopPlaybackContext();

      fallbackTimersRef.current.forEach((t) => clearTimeout(t));
      fallbackTimersRef.current.clear();
      relayPeersRef.current.clear();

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
    [socket, closePeer, stopLocalAudioPipeline, stopPlaybackContext]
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
      // Unlock Web Audio playback right inside the user tap gesture (critical for iOS Safari & Android!)
      ensurePlaybackContext();

      const [, stream] = await Promise.all([
        fetchIceConfig(),
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        }),
      ]);

      localStreamRef.current = stream;
      isInVoiceRef.current = true;
      setIsInVoice(true);
      setIsMuted(false);
      isMutedRef.current = false;

      startLocalAudioPipeline(stream);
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
  }, [socket, isConnecting, showError, ensurePlaybackContext, fetchIceConfig, startLocalAudioPipeline]);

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

  // Wire Socket.IO voice signaling & relay events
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
        // Fallback relay timer will automatically engage
        setPeerRelayMode(peerSocketId, true, true);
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
        // Ignore transient signaling races; relay fallback handles unreachable peers
      }
    };

    const handleRelayMode = ({
      fromSocketId,
      enabled,
    }: {
      fromSocketId: string;
      enabled: boolean;
    }) => {
      if (!isInVoiceRef.current || !fromSocketId) return;
      setPeerRelayMode(fromSocketId, !!enabled, false);
    };

    const handleAudioChunk = ({
      fromSocketId,
      data,
    }: {
      fromSocketId: string;
      data: ArrayBuffer | Uint8Array;
    }) => {
      if (!isInVoiceRef.current || !fromSocketId || !data) return;
      playRelayedChunk(fromSocketId, data);
    };

    socket.on('voice:state', handleVoiceState);
    socket.on('voice:peer-joined', handlePeerJoined);
    socket.on('voice:peer-left', handlePeerLeft);
    socket.on('voice:speaking', handleSpeaking);
    socket.on('voice:signal', handleSignal);
    socket.on('voice:relay-mode', handleRelayMode);
    socket.on('voice:audio-chunk', handleAudioChunk);

    return () => {
      socket.off('voice:state', handleVoiceState);
      socket.off('voice:peer-joined', handlePeerJoined);
      socket.off('voice:peer-left', handlePeerLeft);
      socket.off('voice:speaking', handleSpeaking);
      socket.off('voice:signal', handleSignal);
      socket.off('voice:relay-mode', handleRelayMode);
      socket.off('voice:audio-chunk', handleAudioChunk);
    };
  }, [socket, createPeerConnection, closePeer, flushPendingIce, setPeerRelayMode, playRelayedChunk]);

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
