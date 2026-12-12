import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomPublicState } from '../../shared/types.ts';
import { api } from '../services/api.ts';
import type { RtcSignalMessage } from './useGameSocket.ts';

interface PeerEntry {
  pc: RTCPeerConnection;
  stream: MediaStream;
  audioEl: HTMLAudioElement;
}

interface UseWebRTCVoiceOptions {
  room: RoomPublicState | null;
  selfId: string | null;
  sendWs: (payload: Record<string, unknown>) => void;
}

export function useWebRTCVoice({ room, selfId, sendWs }: UseWebRTCVoiceOptions) {
  const [micPermission, setMicPermission] = useState<'idle' | 'granted' | 'denied'>('idle');
  const [micActive, setMicActive] = useState(false);
  const [camActive, setCamActive] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [masterOutputVolume, setMasterOutputVolume] = useState(1);
  const [mutedPeers, setMutedPeers] = useState<Record<string, boolean>>({});
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<Record<string, MediaStream>>({});
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [waveformLevels, setWaveformLevels] = useState<number[]>([15, 25, 40, 22, 18]);
  const [isSelfSpeaking, setIsSelfSpeaking] = useState(false);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const roomRef = useRef(room);
  roomRef.current = room;
  const selfIdRef = useRef(selfId);
  selfIdRef.current = selfId;

  // Fetch ICE/STUN config once authenticated
  useEffect(() => {
    if (!selfId) return;
    api
      .getRtcConfig()
      .then((cfg) => {
        if (cfg.iceServers?.length) {
          iceServersRef.current = cfg.iceServers;
        }
      })
      .catch(() => {
        // default Google STUN remains active
      });
  }, [selfId]);

  const isImposterSelf = Boolean(room?.selfSecret?.isImposter);
  const inSecretMeeting = Boolean(
    room?.settings.voiceMode === 'SECRET_MEETING' && isImposterSelf && room?.phase === 'DISCUSSION',
  );

  // Determine whether mic transmission is permitted by current phase & mode
  const isMicLockedByGame = (() => {
    if (!room || !selfId) return false;
    const me = room.players.find((p) => p.id === selfId);
    if (!me || me.isSpectator || me.eliminated) return true;
    if (
      room.settings.voiceMode === 'DISCUSSION' &&
      (room.phase === 'DEALING' || room.phase === 'READING' || room.phase === 'VOTING')
    ) {
      return true;
    }
    if (room.phase === 'DISCUSSION' && room.activeEvent?.id === 'SILENCE') {
      return true;
    }
    if (room.phase === 'DISCUSSION' && room.settings.voiceMode === 'TURN_TALK') {
      const currentSpeakerId = room.turnOrder[room.activeSpeakerIndex];
      return currentSpeakerId !== selfId;
    }
    if (room.phase === 'DISCUSSION' && room.settings.voiceMode === 'SECRET_MEETING') {
      return !isImposterSelf;
    }
    return false;
  })();

  // Synchronize actual MediaStreamTrack enabled flag with micActive & game rules
  useEffect(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const shouldTransmit = micActive && !isMicLockedByGame;
    for (const track of stream.getAudioTracks()) {
      track.enabled = shouldTransmit;
    }
    if (room && selfId) {
      sendWs({
        type: 'voice:state',
        code: room.code,
        micEnabled: shouldTransmit,
      });
    }
  }, [micActive, isMicLockedByGame, room?.code, room?.phase, room?.activeSpeakerIndex, selfId, sendWs]);

  const cleanupPeer = useCallback((peerId: string) => {
    const entry = peersRef.current.get(peerId);
    if (!entry) return;
    entry.pc.close();
    entry.audioEl.pause();
    entry.audioEl.srcObject = null;
    peersRef.current.delete(peerId);
    setRemoteVideoStreams((prev) => {
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const cleanupAllMedia = useCallback(() => {
    for (const peerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(peerId);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalVideoStream(null);
    setMicActive(false);
    setCamActive(false);
    setIsSelfSpeaking(false);
    if (analyserIntervalRef.current) {
      clearInterval(analyserIntervalRef.current);
      analyserIntervalRef.current = null;
    }
  }, [cleanupPeer]);

  // Clean up peers if leaving room
  useEffect(() => {
    if (!room) {
      cleanupAllMedia();
    }
  }, [room?.code, cleanupAllMedia]);

  const createPeerConnection = useCallback(
    (peerId: string, channelScope: 'ROOM' | 'SECRET_MEETING'): PeerEntry => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      const remoteStream = new MediaStream();
      const audioEl = new Audio();
      audioEl.autoplay = true;
      audioEl.srcObject = remoteStream;
      audioEl.volume = mutedPeers[peerId] ? 0 : masterOutputVolume;

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && roomRef.current) {
          sendWs({
            type: 'rtc:signal',
            code: roomRef.current.code,
            targetId: peerId,
            channelScope,
            signal: { candidate: ev.candidate },
          });
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (stream) {
          audioEl.srcObject = stream;
          audioEl.play().catch(() => {
            // Browser autoplay policy; plays on user interaction
          });
          if (stream.getVideoTracks().length > 0) {
            setRemoteVideoStreams((prev) => ({ ...prev, [peerId]: stream }));
          }
        } else {
          remoteStream.addTrack(ev.track);
          if (ev.track.kind === 'video') {
            setRemoteVideoStreams((prev) => ({ ...prev, [peerId]: remoteStream }));
          }
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(peerId);
        }
      };

      const entry: PeerEntry = { pc, stream: remoteStream, audioEl };
      peersRef.current.set(peerId, entry);
      return entry;
    },
    [cleanupPeer, masterOutputVolume, mutedPeers, sendWs],
  );

  // Sync audio element volumes when masterOutputVolume or mutedPeers changes
  useEffect(() => {
    for (const [peerId, entry] of peersRef.current.entries()) {
      const peerMuted = Boolean(mutedPeers[peerId]);
      // In SECRET_MEETING mode, crewmates are silenced
      const blockedBySecretMeeting =
        room?.settings.voiceMode === 'SECRET_MEETING' &&
        room?.phase === 'DISCUSSION' &&
        !isImposterSelf;
      entry.audioEl.muted = peerMuted || blockedBySecretMeeting;
      entry.audioEl.volume = masterOutputVolume;
    }
  }, [masterOutputVolume, mutedPeers, room?.settings.voiceMode, room?.phase, isImposterSelf]);

  const startSpeakingAnalyzer = useCallback(
    (stream: MediaStream) => {
      if (analyserIntervalRef.current) clearInterval(analyserIntervalRef.current);
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        const audioCtx = audioCtxRef.current ?? new Ctx();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 32;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        let lastSpeaking = false;
        analyserIntervalRef.current = setInterval(() => {
          analyser.getByteFrequencyData(data);
          const bars = [
            Math.max(12, Math.min(100, Math.round((data[1] / 255) * 100))),
            Math.max(12, Math.min(100, Math.round((data[2] / 255) * 100))),
            Math.max(12, Math.min(100, Math.round((data[3] / 255) * 100))),
            Math.max(12, Math.min(100, Math.round((data[4] / 255) * 100))),
            Math.max(12, Math.min(100, Math.round((data[5] / 255) * 100))),
          ];
          setWaveformLevels(bars);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          const speakingNow = avg > 22 && stream.getAudioTracks().some((t) => t.enabled);
          if (speakingNow !== lastSpeaking) {
            lastSpeaking = speakingNow;
            setIsSelfSpeaking(speakingNow);
            if (roomRef.current) {
              sendWs({
                type: 'voice:state',
                code: roomRef.current.code,
                isSpeaking: speakingNow,
              });
            }
          }
        }, 140);
      } catch {
        // Analyzer optional
      }
    },
    [sendWs],
  );

  const connectToRoomPeers = useCallback(async () => {
    const r = roomRef.current;
    const meId = selfIdRef.current;
    if (!r || !meId) return;
    const scope: 'ROOM' | 'SECRET_MEETING' =
      r.settings.voiceMode === 'SECRET_MEETING' && r.phase === 'DISCUSSION'
        ? 'SECRET_MEETING'
        : 'ROOM';

    for (const p of r.players) {
      if (p.id === meId || !p.connected || p.id.startsWith('local_')) continue;
      // Only initiate offer from lexicographically smaller ID to prevent glare
      if (meId < p.id && !peersRef.current.has(p.id)) {
        const entry = createPeerConnection(p.id, scope);
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        sendWs({
          type: 'rtc:signal',
          code: r.code,
          targetId: p.id,
          channelScope: scope,
          signal: { sdp: entry.pc.localDescription },
        });
      }
    }
  }, [createPeerConnection, sendWs]);

  const toggleMicrophone = useCallback(async () => {
    setVoiceError(null);
    if (!roomRef.current || !selfIdRef.current) return;

    if (localStreamRef.current && localStreamRef.current.getAudioTracks().length > 0) {
      const next = !micActive;
      setMicActive(next);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError('المتصفح لا يدعم الوصول إلى المايكروفون في هذا السياق.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      localStreamRef.current = stream;
      setMicPermission('granted');
      setMicActive(true);
      startSpeakingAnalyzer(stream);

      // Attach audio tracks to existing peers
      for (const entry of peersRef.current.values()) {
        for (const track of stream.getAudioTracks()) {
          entry.pc.addTrack(track, stream);
        }
      }
      await connectToRoomPeers();
    } catch {
      setMicPermission('denied');
      setVoiceError('تم رفض إذن المايكروفون أو لا يوجد ميكروفون متصل.');
    }
  }, [connectToRoomPeers, micActive, startSpeakingAnalyzer]);

  const toggleCamera = useCallback(async () => {
    setVoiceError(null);
    if (!roomRef.current?.settings.allowCamera) {
      setVoiceError('تم تعطيل الكاميرا من إعدادات الغرفة.');
      return;
    }
    if (camActive && localStreamRef.current) {
      for (const vt of localStreamRef.current.getVideoTracks()) {
        vt.stop();
        localStreamRef.current.removeTrack(vt);
      }
      setLocalVideoStream(null);
      setCamActive(false);
      sendWs({ type: 'voice:state', code: roomRef.current.code, camEnabled: false });
      return;
    }
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: 'user' },
      });
      const vTrack = camStream.getVideoTracks()[0];
      if (!localStreamRef.current) {
        localStreamRef.current = camStream;
      } else {
        localStreamRef.current.addTrack(vTrack);
      }
      setLocalVideoStream(new MediaStream([vTrack]));
      setCamActive(true);
      for (const entry of peersRef.current.values()) {
        entry.pc.addTrack(vTrack, localStreamRef.current);
      }
      sendWs({ type: 'voice:state', code: roomRef.current.code, camEnabled: true });
      await connectToRoomPeers();
    } catch {
      setVoiceError('تعذر تشغيل الكاميرا — يرجى السماح بالإذن من المتصفح.');
    }
  }, [camActive, connectToRoomPeers, sendWs]);

  const handleIncomingSignal = useCallback(
    async (msg: RtcSignalMessage) => {
      const r = roomRef.current;
      if (!r || !msg.fromId) return;
      const entry = createPeerConnection(msg.fromId, msg.channelScope);
      const sig = msg.signal as {
        sdp?: RTCSessionDescriptionInit;
        candidate?: RTCIceCandidateInit;
      };
      try {
        if (sig.sdp) {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          if (sig.sdp.type === 'offer') {
            const answer = await entry.pc.createAnswer();
            await entry.pc.setLocalDescription(answer);
            sendWs({
              type: 'rtc:signal',
              code: r.code,
              targetId: msg.fromId,
              channelScope: msg.channelScope,
              signal: { sdp: entry.pc.localDescription },
            });
          }
        } else if (sig.candidate) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
        }
      } catch (err) {
        console.warn('WebRTC signal error:', err);
      }
    },
    [createPeerConnection, sendWs],
  );

  // Initiate peer links when players join if local media is ready
  useEffect(() => {
    if (localStreamRef.current && room) {
      void connectToRoomPeers();
    }
  }, [room?.players.length, connectToRoomPeers]);

  const toggleMutePeer = useCallback((peerId: string) => {
    setMutedPeers((prev) => ({ ...prev, [peerId]: !prev[peerId] }));
  }, []);

  return {
    micPermission,
    micActive,
    camActive,
    isMicLockedByGame,
    inSecretMeeting,
    voiceError,
    masterOutputVolume,
    setMasterOutputVolume,
    mutedPeers,
    toggleMutePeer,
    remoteVideoStreams,
    localVideoStream,
    waveformLevels,
    isSelfSpeaking,
    toggleMicrophone,
    toggleCamera,
    handleIncomingSignal,
    cleanupAllMedia,
  };
}
