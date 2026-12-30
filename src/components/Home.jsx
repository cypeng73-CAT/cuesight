import React from 'react';

function Symbol({ name }) {
  const paths = {
    upload: 'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
    camera: 'M3 6h4l2-3h6l2 3h4v14H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    shield: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5z M8 12l3 3 5-6',
    play: 'M9 6l9 6-9 6z',
  };
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

// Original top-down shot diagram. Each layer is vector-based so it also
// scales down cleanly on high-density phone screens.
function TableArt() {
  return (
    <svg aria-hidden="true" className="table-art" viewBox="0 0 600 420" fill="none">
      <defs>
        <radialGradient id="ivory" cx=".33" cy=".23" r=".8">
          <stop stopColor="#fff" />
          <stop offset=".55" stopColor="#f4f4ec" />
          <stop offset=".86" stopColor="#a7bcb6" />
          <stop offset="1" stopColor="#5f8580" />
        </radialGradient>
        <radialGradient id="black" cx=".31" cy=".18" r=".85">
          <stop stopColor="#546369" />
          <stop offset=".44" stopColor="#172428" />
          <stop offset=".8" stopColor="#080e13" />
          <stop offset="1" stopColor="#1b3335" />
        </radialGradient>
        <radialGradient id="cast">
          <stop stopOpacity=".95" stopColor="#020b09" />
          <stop offset=".56" stopOpacity=".52" stopColor="#01090a" />
          <stop offset="1" stopOpacity="0" stopColor="#020d10" />
        </radialGradient>
        <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#765137" />
          <stop offset=".25" stopColor="#f3d199" />
          <stop offset=".44" stopColor="#ffe7bc" />
          <stop offset=".8" stopColor="#bc8a55" />
          <stop offset="1" stopColor="#624025" />
        </linearGradient>
        <pattern id="grid" width="38" height="38" patternUnits="userSpaceOnUse">
          <path d="M38 0H0V38" stroke="#9ff6d9" strokeOpacity=".12" />
        </pattern>
      </defs>
      <rect width="600" height="420" fill="url(#grid)" />
      <g transform="translate(340 258) rotate(33)">
        <g stroke="#8de3c0">
          <circle r="123" opacity=".22" />
          <circle r="91" opacity=".45" strokeDasharray="2 5" />
          <circle r="66" opacity=".6" />
          <path d="M-440 0H0M0-181V200" opacity=".55" strokeDasharray="6 6" />
          <path d="M-88 0h36M52 0h36M0-88v36M0 52v36" strokeWidth="2" />
          <path d="M-103-67A123 123 0 0 1 0-123M123 0A123 123 0 0 1 75 97" strokeWidth="2" />
          <path d="M-88 -24l-21 24 21 24" strokeWidth="1.5" />
        </g>
        <path d="M86 23l330-7v36L85 39Z" fill="#001815" opacity=".5" />
        <path d="M100 -10L425 -19V19L100 10Z" fill="url(#wood)" />
        <path d="M82-10h26v20H82Z" fill="#e8e3cd" />
        <path d="M81 -10h5v20h-5z" fill="#479baf" />
        <path d="M108 -10v20" stroke="#8e6d50" strokeWidth="2" />
      </g>
      {[
        [340, 258, 51, 'ivory'],
        [140, 128, 47, 'black'],
      ].map(([x, y, r, color]) => (
        <g key={color} transform={`translate(${x} ${y})`}>
          <ellipse cx="15" cy="26" rx={r * 1.38} ry={r * 1.32} fill="url(#cast)" />
          <circle r={r} fill={`url(#${color})`} />
          <path
            d="M-32 -17 Q-23 -35 -7 -36"
            stroke="white"
            strokeWidth="5"
            opacity=".65"
            strokeLinecap="round"
          />
          <path d="M-1 -37l6 1" stroke="white" strokeWidth="4" opacity=".45" strokeLinecap="round" />
        </g>
      ))}
      <g transform="translate(144 125) rotate(-20)">
        <circle r="21" fill="#f2f4ec" />
        <text
          y="12"
          fontFamily="Arial,sans-serif"
          fontWeight="bold"
          textAnchor="middle"
          fill="#142322"
          fontSize="33"
        >
          8
        </text>
      </g>
      <path d="M140 65V39m0 150v26m-63-87H52m151 0h25M340 98V60h77" stroke="#ade9d5" opacity=".65" />
      <circle cx="340" cy="98" r="3" fill="#85fbd0" />
      <text x="426" y="65" fontSize="13" letterSpacing="2" fontFamily="monospace" fill="#ade9d5">
        90.0°
      </text>
    </svg>
  );
}

const examples = [
  [
    '标准定杆',
    '观察小臂角度与出杆节奏',
    'M0 32Q12 30 15 18T32 17T50 17T68 17T86 17T104 17T122 17T140 17',
  ],
  [
    '抬头与掉肘',
    '找到击球时的身体起伏',
    'M0 27L15 25 27 14 35 24 45 20 56 7 70 31 80 15 94 28 110 6 121 23 138 16',
  ],
  [
    '触球减速',
    '识别送杆不足的瞬间',
    'M0 26Q13 26 18 16Q25 5 34 21Q45 35 52 14Q64 -3 75 23Q85 32 95 20Q107 12 114 24Q120 30 140 29',
  ],
];

export default function Home({
  demos,
  select,
  upload,
  camera,
  guide,
  stats,
  active,
  openPlan,
  previous,
}) {
  const complete = stats && stats.count === stats.total;
  return (
    <main className="home">
      <section className="hero">
        <TableArt />
        <div className="intro">
          <div className="kicker">
            <i />
            {active ? '第 ' + stats.week + ' 周' : '出杆分析'}
          </div>
          <h2>{active ? (complete ? '今日训练已完成' : '继续今天的训练') : '看清每一次出杆'}</h2>
          {active ? (
            <>
              <p>
                今日完成 {stats.count} / {stats.total} 项　本周已练 {stats.sessions} 次
              </p>
              <p>{active.course.fourWeekRoadmap[stats.week - 1].theme}</p>
            </>
          ) : (
            <>
              <p>
                持杆侧拍 3–6 秒，拍全头、肘和球杆。
                <br />
                逐帧回看动作，找到下一杆的练习重点。
              </p>
              <button className="guide-link" onClick={guide}>
                查看拍摄指南　↗
              </button>
            </>
          )}
          <div className="actions">
            <button
              id="btn-upload-video"
              className="btn btn-primary"
              onClick={active && !complete ? openPlan : upload}
            >
              {active && !complete ? (
                '继续今日训练'
              ) : (
                <>
                  <Symbol name="upload" />
                  {complete ? '上传视频复测' : '上传练球视频'}
                </>
              )}
            </button>
            {active ? (
              <button className="btn" onClick={complete ? openPlan : upload}>
                {complete ? '今日课表' : '上传练球视频'}
              </button>
            ) : (
              <button className="btn" onClick={camera}>
                <Symbol name="camera" />
                现场拍摄
              </button>
            )}
          </div>
          <small>
            <Symbol name="shield" />
            视频在本机处理，不上传原片
          </small>
        </div>
      </section>
      {previous && (
        <button className="btn" onClick={() => select('user')}>
          返回上次选择的视频
        </button>
      )}
      <div className="examples-heading">
        <h2>体验样本</h2>
        <small>选择一杆，查看诊断</small>
      </div>
      <div className="examples">
        {demos.map((d, i) => (
          <button id={'btn-sample-' + d.id} key={d.id} onClick={() => select(d.id)}>
            <span className="sample-icon">
              <Symbol name="play" />
            </span>
            <span>
              <strong>{examples[i][0]}</strong>
              <small>{examples[i][1]}</small>
            </span>
            <svg
              viewBox="0 0 140 40"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d={examples[i][2]} />
            </svg>
          </button>
        ))}
      </div>
    </main>
  );
}
