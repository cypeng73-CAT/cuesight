import { board } from './rules.js';

export const channels = {
  query: 'cuesight:request-state',
  state: 'cuesight:table-state',
  input: 'cuesight:shot',
};
// Page-local integration point, no remote listener. No names, video or keys in telemetry.
export function snapshot(match, view = board(match)) {
  return {
    version: 1,
    matchId: match.id,
    revision: match.revision,
    rack: view.number,
    mode: match.rules.mode,
    player: view.turn,
    next: view.next,
    scores: view.players.map((p) => p.score),
    finished: view.finished,
  };
}
export function proposal(match, packet) {
  if (
    !packet ||
    packet.version !== 1 ||
    typeof packet.shotId !== 'string' ||
    !/^[\w.:-]{1,96}$/.test(packet.shotId) ||
    !['pass', 'foul', 'rack'].includes(packet.type)
  )
    return null;
  const { matchId, revision, rack, player, shotId, type } = packet;
  if (match.id !== matchId || revision !== match.revision || match.seen.includes(shotId)) return null;
  const state = board(match);
  if (state.finished || player !== state.turn || rack !== state.number) return null;
  // Ignore any winner, account, score, next player or action payload from the device.
  return { matchId, revision, shotId, type };
}
export function connectTable(target, match, notify) {
  const send = () => target.dispatchEvent(new CustomEvent(channels.state, { detail: snapshot(match) }));
  const receive = ({ detail }) => {
    const candidate = proposal(match, detail);
    if (candidate) notify(candidate);
  };
  target.addEventListener(channels.query, send);
  target.addEventListener(channels.input, receive);
  send();
  return () => {
    target.removeEventListener(channels.input, receive);
    target.removeEventListener(channels.query, send);
  };
}
