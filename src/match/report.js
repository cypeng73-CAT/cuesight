import { board, describe, modes, signed, dateText } from './rules.js';

export const winsText = (p) =>
  Object.entries(p.types)
    .map(([name, n]) => name + ' × ' + n)
    .join('，') || '—';
export function cards(match) {
  const state = board(match),
    { rules } = match;
  const pages = Math.max(1, Math.ceil(state.rounds.length / 18));
  return Array.from({ length: pages }, (_, i) => {
    const rows = state.rounds.slice(i * 18, (i + 1) * 18);
    const c = document.createElement('canvas');
    c.width = 1080;
    c.height = 510 + state.players.length * 116 + rows.length * 98;
    const ctx = c.getContext('2d');
    function fill(color, y, h) {
      ctx.fillStyle = color;
      ctx.fillRect(0, y, c.width, h);
    }
    function draw(str, x, y, size = 30, color = '#effbf7', width = 962, bold = false) {
      ctx.fillStyle = color;
      ctx.font = (bold ? 'bold ' : '') + size + 'px "PingFang SC",system-ui,sans-serif';
      ctx.fillText(String(str), x, y, width);
    }
    const green = '#7becbf',
      grey = '#b6c9c9';
    fill('#0b171b', 0, c.height);
    fill('#103e35', 0, 208);
    draw('CueSight    /    对局战报', 54, 64, 32, green);
    draw(modes[rules.mode], 54, 148, 58, 'white', 590, true);
    draw(dateText(match.started), 694, 146, 28, grey, 330);
    draw(describe(rules), 54, 268, 27, grey);
    let y = 330;
    draw('排名与球员', 54, y, 26, grey);
    draw(rules.mode === 'race' ? '总局数' : '积分', 554, y, 26, grey);
    draw('胜局', 760, y, 26, grey);
    draw('犯规', 923, y, 26, grey);
    state.ranking.forEach((p) => {
      y += 116;
      fill('#15262b', y - 87, 110);
      draw(state.ranking.findIndex((v) => v.score === p.score) + 1, 54, y - 36, 32, green);
      draw(p.name, 118, y - 36, 36, 'white', 398, true);
      draw(winsText(p), 118, y + 5, 24, grey, 820);
      draw(p.score, 554, y - 36, 41, green, 184, true);
      draw(p.wins, 760, y - 36, 34);
      draw(p.fouls, 923, y - 36, 34);
    });
    y += 93;
    draw('逐局记录', 54, y, 31, green);
    draw('比分顺序　' + rules.names.join(' / '), 272, y, 24, grey, 745);
    rows.forEach((r) => {
      y += 98;
      draw('第 ' + r.number + ' 局', 54, y - 22, 26, grey, 140);
      draw(rules.names[r.winner] + '　' + r.label, 210, y - 26, 30, 'white', 528, true);
      draw(r.scores.join(' : '), 758, y - 26, 28, green, 262);
      draw(
        '开球 ' +
          rules.names[r.breaker] +
          '　　变动 ' +
          r.delta.map((v, j) => rules.names[j] + ' ' + signed(v)).join('　'),
        210,
        y + 12,
        23,
        grey,
        810
      );
    });
    draw('仅统计已记录的结果与犯规', 54, c.height - 36, 24, grey);
    draw(i + 1 + ' / ' + pages, 914, c.height - 36, 24, grey);
    return c.toDataURL('image/png');
  });
}
