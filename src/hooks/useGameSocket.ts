import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DirectMessage,
  GameNotification,
  RoomPublicState,
  SecretPlayerView,
} from '../../shared/types.ts';

export interface RtcSignalMessage {
  fromId: string;
  channelScope: 'ROOM' | 'SECRET_MEETING';
  signal: unknown;
}

interface UseGameSocketOptions {
  token: string | null;
  onRoomState: (state: RoomPublicState) => void;
  onRoomLeft: () => void;
  onCardSecret: (secret: SecretPlayerView) => void;
  onAbilityResult: (text: string) => void;
  onNotification: (notif: GameNotification) => void;
  onDirectMessage: (msg: DirectMessage) => void;
  onRtcSignal: (msg: RtcSignalMessage) => void;
  onError: (errText: string) => void;
}

export function useGameSocket(opts: UseGameSocketOptions) {
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const queueRef = useRef<string[]>([]);

  useEffect(() => {
    if (!opts.token) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnected(false);
      setReconnecting(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setReconnecting(false);
        ws.send(JSON.stringify({ type: 'auth', token: opts.token }));
      };

      ws.onmessage = (ev) => {
        if (cancelled) return;
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        switch (data.type) {
          case 'auth:ok': {
            setConnected(true);
            while (queueRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
              const queued = queueRef.current.shift();
              if (queued) ws.send(queued);
            }
            if (data.roomState) {
              optsRef.current.onRoomState(data.roomState as RoomPublicState);
            }
            break;
          }
          case 'room:state':
            if (data.state) optsRef.current.onRoomState(data.state as RoomPublicState);
            break;
          case 'room:left':
            optsRef.current.onRoomLeft();
            break;
          case 'card:secret':
            if (data.secret) optsRef.current.onCardSecret(data.secret as SecretPlayerView);
            break;
          case 'ability:result':
            if (typeof data.result === 'string') optsRef.current.onAbilityResult(data.result);
            break;
          case 'notification':
            if (data.notification) {
              optsRef.current.onNotification(data.notification as GameNotification);
            }
            break;
          case 'dm:new':
            if (data.message) optsRef.current.onDirectMessage(data.message as DirectMessage);
            break;
          case 'rtc:signal':
            optsRef.current.onRtcSignal({
              fromId: String(data.fromId ?? ''),
              channelScope:
                data.channelScope === 'SECRET_MEETING' ? 'SECRET_MEETING' : 'ROOM',
              signal: data.signal,
            });
            break;
          case 'error':
            if (typeof data.error === 'string') optsRef.current.onError(data.error);
            break;
          default:
            break;
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnected(false);
        attempt += 1;
        setReconnecting(true);
        const delay = Math.min(5000, 600 * attempt);
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [opts.token]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const raw = JSON.stringify(payload);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(raw);
    } else {
      queueRef.current.push(raw);
    }
  }, []);

  return { connected, reconnecting, send };
}
