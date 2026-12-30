# CueSight 1.1 球台事件接口

这是供未来设备适配器调用的页面内接口。首版沿用手动结算，设备只提供建议。当前没有接入物理设备、联网服务、球号识别或自动判罚。页面不接收任意网络消息。

## 连接过程

1. 在 `#match` 开始一场对局，适配器监听当前窗口的 `cuesight:table-state`。需要补读时触发 `cuesight:request-state`。
2. 记分板按对局及修订号发送状态。比赛结束时最后一次状态含 `finished: true`，没有下一位。页面离开记分板后，适配器应停止采集，返回时重新读取状态。
3. 每杆生成一个唯一且稳定的 `shotId`，保留出杆时的上下文。设备将本杆建议作为 `cuesight:shot` 的 `detail` 发给页面。只处理当前对局、当前修订、当前局、当前球员的事件。
4. 同时最多展示一个候选。设备应等待人工处理和新状态，再采集下一杆。人工点击“忽略”或直接做手动操作时不再采纳原建议。切勿把历史包换成最新修订号重发。断线时手机仍可记分，重连后按最新页面状态恢复，不回填旧杆。

## 最小演示

在本地开发页面开始一局后，以下 JavaScript 演示一个换手建议。执行它不会直接换手。设备桥接代码可使用相同的窗口事件。

```js
window.addEventListener('cuesight:table-state', ({detail:s}) => {
  if (s.finished) return;
  const detail = {
    version: 1, matchId: s.matchId, revision: s.revision,
    rack: s.rack, player: s.player, shotId: 'camera-a.123', type: 'pass'
  };
  window.dispatchEvent(new CustomEvent('cuesight:shot', {detail}));
}, {once:true});
window.dispatchEvent(new CustomEvent('cuesight:request-state'));
```

## 字段

| 字段 | 约定 |
| --- | --- |
| version | 数字 1 |
| matchId | 开局生成的唯一字符串，再来一场会换新值 |
| revision | 非负整数。每次有效操作、忽略或撤销递增，撤销不会回退编号 |
| rack | 当前局从 1 开始，结束时为已结算局数 |
| player | 击球人，按固定名单从 0 开始，结束时为 null |
| shotId | 仅输入。1 至 96 个英文字母、数字、下划线、点、冒号或短横线。每场不可复用 |
| type | 仅输入。pass 提示换手，foul 提示犯规，rack 提示结算 |
| mode | 仅输出。nine 追分，race 抢局，balls 按剩球，finish 按胜法 |
| next / scores / finished | 仅输出。换手后的球员序号、按名单排列的比分数组、是否结束 |

输出不含昵称、密钥、图像或视频。输入中的额外字段不参与算分。接收事件与确认时分别校验状态，防止过期、重复、撤销后重放。无效事件直接忽略。对局记录保留已处理的设备编号和手动更正，撤销恢复之前的球权和比分。

## 后续硬件范围

设备与页面之间的物理传输、配对、身份校验、球台标定、时间同步和球路投影需另外实现。设备不能直接写浏览器存储。接入新适配器前，用 `npm test` 和本页示例验证重复包、迟到包、人工更正、断线及终局行为。
