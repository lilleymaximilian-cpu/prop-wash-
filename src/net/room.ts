import Peer, { type DataConnection, type PeerOptions } from 'peerjs';

/**
 * Co-op rooms over WebRTC, using PeerJS. The host registers a peer named
 * after a 4-letter room code; guests connect straight to it. Everything goes
 * through the host (a star): guests talk only to the host, and the host
 * relays what the others need.
 *
 * The free public PeerJS server only introduces the two browsers to each
 * other; game traffic then flows directly between them. To use your own
 * signalling server instead, open the game with ?peer=host:port (for
 * example ?peer=localhost:9000 for a local `peerjs` server).
 */

/** Letters for room codes: no I or O, so codes are easy to read out. */
export const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;
const PREFIX = 'shifters-fpv-';
export const MAX_PLAYERS = 4;

/** A message between players: a type tag `t` and its fields. */
export type Message = { t: string } & Record<string, unknown>;

export type RoomRole = 'host' | 'guest';

export interface RoomEvents {
  /** The room is open (host) or joined (guest). */
  open(): void;
  /** A message arrived; `from` is the sender's player number (1 = host). */
  message(msg: Message, from: number): void;
  /** A player joined (host only sees guests join; guests learn of others through the host). */
  join(player: number): void;
  leave(player: number): void;
  /** Something went wrong, in words for the player. The room is closed. */
  failed(reason: string): void;
}

export function randomCode(): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
  return s;
}

function peerOptions(): PeerOptions {
  const custom = new URLSearchParams(location.search).get('peer');
  if (!custom) return { debug: 0 };
  const [host = 'localhost', port = '9000'] = custom.split(':');
  return { host, port: Number(port), path: '/', secure: location.protocol === 'https:' && host !== 'localhost', debug: 0 };
}

export class Room {
  /** This player's number: 1 for the host, 2–4 for guests (0 until assigned). */
  me = 0;
  private peer: Peer | null = null;
  /** Host: one connection per guest, by player number. Guest: the host, as player 1. */
  private readonly links = new Map<number, DataConnection>();
  /** The room has opened (as host), or let you in (as guest). */
  private up = false;
  private closed = false;

  private constructor(
    readonly role: RoomRole,
    readonly code: string,
    private readonly events: RoomEvents,
  ) {}

  /** Open a room with a fresh code. */
  static host(events: RoomEvents): Room {
    const room = new Room('host', randomCode(), events);
    room.me = 1;
    const peer = new Peer(PREFIX + room.code, peerOptions());
    room.peer = peer;
    peer.on('open', () => {
      // (Fires again after a reconnection: the room opens only once.)
      if (room.up) return;
      room.up = true;
      events.open();
    });
    peer.on('connection', (conn) => room.admit(conn));
    peer.on('error', (err) => {
      // A guest who can't connect only fails for them; anything else closes the room.
      if (err.type === 'peer-unavailable' || room.onlySignalLost(err.type)) return;
      room.fail(describe(err.type));
    });
    room.keepSignal(peer);
    return room;
  }

  /** Join the room with this code. */
  static join(code: string, events: RoomEvents): Room {
    const room = new Room('guest', code.toUpperCase(), events);
    const peer = new Peer(peerOptions());
    room.peer = peer;
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + room.code, { reliable: true, serialization: 'json' });
      conn.on('open', () => room.links.set(1, conn));
      conn.on('data', (data) => {
        const msg = data as Message;
        if (msg.t === 'welcome') {
          room.me = msg.player as number;
          room.up = true;
          events.open();
        } else if (msg.t === 'full') {
          room.fail('That room is full (4 pilots).');
          return;
        }
        events.message(msg, typeof msg.from === 'number' ? msg.from : 1);
      });
      conn.on('close', () => room.fail('The host left the room.'));
    });
    peer.on('error', (err) => {
      if (!room.onlySignalLost(err.type)) room.fail(describe(err.type));
    });
    return room;
  }

  get open(): boolean {
    return !this.closed;
  }

  /** Player numbers currently in the room, including this one. */
  players(): number[] {
    return [this.me, ...this.links.keys()].filter((p, i, a) => p > 0 && a.indexOf(p) === i).sort();
  }

  /**
   * Host: send to every guest (or all but `except`), stamped with who it's from.
   * Guest: send to the host.
   */
  send(msg: Message, except = 0): void {
    if (this.closed) return;
    const stamped = { ...msg, from: msg.from ?? this.me };
    for (const [player, conn] of this.links) if (player !== except && conn.open) conn.send(stamped);
  }

  /** Host: send to one guest. */
  sendTo(player: number, msg: Message): void {
    const conn = this.links.get(player);
    if (conn?.open) conn.send({ ...msg, from: msg.from ?? this.me });
  }

  /** Bytes in and out over every connection since it opened, from the browser's own counters (for the performance overlay). */
  async traffic(): Promise<{ in: number; out: number }> {
    const total = { in: 0, out: 0 };
    for (const conn of this.links.values()) {
      const stats = await conn.peerConnection?.getStats();
      stats?.forEach((s: { type: string; bytesReceived?: number; bytesSent?: number }) => {
        if (s.type !== 'data-channel') return;
        total.in += s.bytesReceived ?? 0;
        total.out += s.bytesSent ?? 0;
      });
    }
    return total;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const conn of this.links.values()) conn.close();
    this.links.clear();
    this.peer?.destroy();
  }

  /** Host: a guest is connecting. Give them the lowest free player number, or turn them away if full. */
  private admit(conn: DataConnection): void {
    conn.on('open', () => {
      let player = 2;
      while (this.links.has(player)) player++;
      if (player > MAX_PLAYERS) {
        conn.send({ t: 'full' });
        setTimeout(() => conn.close(), 500);
        return;
      }
      this.links.set(player, conn);
      conn.send({ t: 'welcome', player, from: 1 });
      this.events.join(player);
      conn.on('data', (data) => this.events.message(data as Message, player));
      conn.on('close', () => {
        if (this.links.get(player) !== conn) return;
        this.links.delete(player);
        this.events.leave(player);
      });
    });
  }

  /** The matchmaking server dropped out, but this room was already up: players talk to each other directly, so play on. */
  private onlySignalLost(type: string): boolean {
    return this.up && ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected', 'unavailable-id'].includes(type);
  }

  /** Host: keep trying to get back to the matchmaking server, so new players can join again. */
  private keepSignal(peer: Peer): void {
    peer.on('disconnected', () => {
      window.setTimeout(() => {
        if (!this.closed && peer.disconnected && !peer.destroyed) peer.reconnect();
      }, 3000);
    });
  }

  private fail(reason: string): void {
    if (this.closed) return;
    this.close();
    this.events.failed(reason);
  }
}

function describe(type: string): string {
  switch (type) {
    case 'peer-unavailable': return 'No room with that code. Check the letters with the host.';
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed':
      return 'Can’t reach the room server. Check your internet connection.';
    case 'browser-incompatible': return 'This browser can’t do online play.';
    case 'unavailable-id': return 'Couldn’t get a room code. Try again.';
    default: return `Connection problem (${type}).`;
  }
}
