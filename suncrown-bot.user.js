// ==UserScript==
// @name         Suncrown 自动挖矿Bot
// @namespace    suncrown-bot
// @version      5.7.0
// @updateURL    https://raw.githubusercontent.com/Cervantesboss/suncrown-bot/main/suncrown-bot.user.js
// @downloadURL  https://raw.githubusercontent.com/Cervantesboss/suncrown-bot/main/suncrown-bot.user.js
// @description  烈日王城自动采集:进页面自启,本地推算全部资源点坐标,自动寻路(绕城门出入城),钻石优先采集,回家自动招矿工/战士/真升级(老家/武器/修墙)/升军营/派矿工出去全图挖矿并监视补派。
// @match        https://suncrown.tapegame.org/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==
/*
  v2 修了什么(针对 v1 "原地挥剑不走路"):
  - 真凶:老家有围墙时,游戏规则是主角只能从南边城门(正下方一条窄缝)出入,
    直线走向矿点会被墙挡住、贴着墙滑,走不出去 -> 超时后误判"到点"开始原地挥。
  - v2 改成自动寻路:出城先走 (0,7.5) -> 城门外 (0,13.5) -> 再去矿点;回城反着走。
  - 不再"超时就假装到点采集":走不到会用服务器真实坐标校正、重规划;同一目标卡死2次拉黑换下一个。
  - 选点改成"就近优先"(钻石有加分但不舍近求远):主角站哪儿,矿工就采哪儿一片。
  - 回家后自动干活:招采矿工(补到20个)、升级武器、升级老家、修墙(面板点了确认才算,失败只记日志)。
  注意:游戏标签页必须在前台(rAF 驱动),切后台会停摆。

  v5.7 改了什么(用户 14:43 拍板:矿工必须一直保持采集状态):
  - 外派常驻监视:人在营地就每帧盯界面按钮,显示没派就立刻补派,不再只靠到家干活那一趟顺带;
    到家那趟若因存档坐标滞后误判"不在营地"跳过了派工,监视会马上兜住。
  - 派工改用推算位置+存档位置双判营地;补派冷却 45 秒→20 秒;派工加防重入,不会叠着按。

  v5.6 改了什么(用户 14:28 拍板:后台也要能跑):
  - 后台保活三件套:①伪装页面一直可见(骗过游戏自己的切后台暂停);
    ②接管 requestAnimationFrame:前台用原生帧驱动,切后台原生帧被 Chrome 冻住后,
    改用 Web Worker 心跳(约 100ms)顶上继续驱动游戏和 Bot 的主循环;
    ③微声音频(25Hz 极低音量,人耳基本听不见)让 Chrome 不把页面判为"静默后台"深度节流。
  - 面板新增一行"后台保活 心跳Xms 音频开/关",后台跑得好不好直接看心跳间隔。

  v5.5 改了什么(用户 13:53 拍板):
  - 家务只在 home 状态执行:派矿工/买战士/修墙/升级武器/升级基地(老家)全部收进 homeChores,
    一进 home 立刻连续执行一整套;删掉原来轮询里在营地顺手按 K 派矿工的旁路(会跟走路抢按键)。
  - 同一次停留只干一趟(homeStay 标记,离开营地重置);夜里在家墙血<40% 允许紧急抢修、外派掉了在家补派。
  - 全程按住空格:走路/在家/待命都按着空格攻击施法,不再站着不动(干活点面板时除外,那时要干净按键)。

  v5.4 改了什么(用户 13:48 拍板):
  - 进页面自动开启:不再要求上次点过开始;除非手动点过停止(scb_auto=0),每次进游戏页都自启。
  - 面板挪到左下角(原来右上角挡游戏界面),标题栏可拖动、可折叠。
  - 自动买战士:目标 4 个(攻略配比 20 矿工/4 兵),矿工优先、金币留底 30;点完读存档验人数。
  - 自动寻钻石强化:42 米内有活钻石矿直奔最近的,远处时钻石加分 8→16。
  - 外派监视补派加密:在营地每轮巡检都看界面状态,防拨冷却 90 秒→45 秒,掉了尽快补上。
  - 自动升级老家/武器、自动修墙、自动招矿工、自动升军营沿用 v5.3(回家干活一趟全做)。

  v5.3 修了什么(05:53-05:58 通宵检查复盘):
  - 【城门卡死送命】Night 29 实测:主角在城北想回家,旧寻路第一航点直指城门内点,
    直线撞北墙贴墙滑,卡死检测重规划出的还是同一条路线,连卡 3 次错过回家、夜里死在野外。
    改:从城外回城先沿墙外弧线(半径 12.5、每步 0.55 弧度)绕到城门正南方,再直穿城门;
    出城方向不变(营内直达内门点再穿门)。
  - 【军营满员死局】军营 Lv3 容积 12 满员后只会等"老家升级"重试,永远突破不了。
    改:满员时自动找军营面板的升级按钮升军营(点完读存档验等级,没涨就是资源/老家等级不够),
    升成功清满员标记,下次回家接着招矿工向 20 个冲。
  - 【双启动】自启续跑与手点开始可能撞车(启动日志出现两次):start 加 starting 防重入锁。
  - 外派显示"未知"保留不改:页面刷新后游戏本身会关外派,硬记上次状态会骗人,回营确认才准。

  v5.2 修了什么(03:44-03:49 v5.1 首轮实测复盘;本地暂存,等用户醒后发布):
  - 外派显示:离营后界面按钮不渲染导致面板显示"关?"——改用上次在营地时界面确认的值。
  - 黄昏送命:采集中 decide 不跑、天黑还在采,回程被围殴(Night 24 实测死在野外)。
    改:回家提前量按路程动态算(距离/速度+绕门+余量+10秒),采集中到点立刻收手回家。
  - 修墙误判早退:夜袭边打边修净值不动+存档滞后,"没涨就停"会停手——改只认修满/木石耗尽。
  - 招募满员空点:军营 Lv3 容积 12 满员后还反复点招募——点完验人头,没涨判定满员停招。
  - 面板日志区加大(原来只露 4-5 行)。

  v5 修了什么(03:31 实测复盘,三个真 bug):
  - 【外派开关被自己反复拨动】存档里的 mo 字段读出来永远是关(存档滞后/不落盘),
    v3/v4 每 20 秒按一次 K,等于把外派开开关关。v5 改看游戏界面按钮文字:
    "N out gathering"=已外派,"N miners at home"=未外派,以界面为准;
    按 K 后盯界面 6 秒确认,按过之后 90 秒内绝不再按。
  - 【夜里城墙破了主角在营地被围殴致死,还被偷资源】v5:回家先抢修城墙
    (墙血<60% 时连按 R 修到满或资源见底再停),夜里在家全程按住空格反击。
  - 【主角白天也窝在家里不出去】decide 加原因日志(夜晚/残血/刚干完活/没资源点),
    面板日志能直接看到为什么在家;家务 60 秒内不重复跑,避免活干不完人走不了。

  v4 修了什么(针对"要会自动升级"):
  - 查清源码:升级老家(B)/升级武器(F)/修墙(R)是即时生效的,根本没有确认弹窗!
    v3 按完键还去点"确认按钮"是多余动作,还可能误点别的按钮,已删。
  - v4 改成:在家时依次按 B/F/R 真升级,并在下一轮读存档验证等级真的涨了
    (老家 shelter.lv / 武器 hero.w / 墙血 shelter.hp),没涨就是资源不够,记日志不硬来。
  - 优先级:先招矿工 -> 老家冲6级(解锁外派) -> 武器 -> 修墙;老家<6级时 B 按两次。
  - 热更新:新版脚本注入同页面时会自动停掉旧版并接管(v4 起),以后升级不用刷新页面。

  v3 修了什么(针对"不会自动派矿工出去"):
  - 矿工有独立的"外派"开关(游戏键 K / 营地"矿工"按钮):开了矿工自己满图找矿挖,
    不开只能在主角周围 20 格内采。开关条件:主角在营地内 + 老家 >=6 级 + 至少 1 个矿工;
    而且每次刷新页面/切换章节都会自动关闭,必须重开。
  - v3:每次到家干活时自动检查外派状态(mo),没开就按 K 派出,并在下轮读状态验证;
    老家没到 6 级时明确记日志"先升级老家",不瞎按。
*/
(function () {
  'use strict';
  const VER = '5.7.0';
  const OLD = window.__scBot;
  if (OLD && OLD.ver === VER) { OLD.show(); return; }
  if (OLD) { // 热更新:停掉旧版、摘掉旧面板,新版接管
    try { OLD.stop(); } catch (e) {}
    const p = document.getElementById('scb-panel'); if (p) p.remove();
    delete window.__scBot;
  }

  /* ============ 1. 资源点生成算法(与游戏源码 1:1 移植,离线对拍验证一致) ============ */
  const GA = Math.PI * 2;
  const KA = { tree: .85, palm: .5, rock: 1.15, gold: 1, gem: 1, crate: .75, chest: .8 };
  const NODE_CFG = [
    ['tree', 44, 3, 0, 0], ['palm', 10, 2, 0, 0], ['rock', 40, 4, 0, 0],
    ['gold', 14, 6, 18, 0], ['gem', 7, 10, 30, 0], ['crate', 12, 2, 12, 0],
    ['chest', 2, 8, 36, 1],
  ];
  const WORLD = 58, MAP_R = 7.2, WALL_R = 9;
  function rngJa(seed) {
    let e = seed | 0;
    return () => {
      e |= 0; e = e + 1831565813 | 0;
      let t = Math.imul(e ^ e >>> 15, 1 | e);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const xi = (ch, a, b) => a * Math.min(ch, 3) + b * Math.max(0, ch - 3);
  function genNodes(seed, ch) {
    ch = Math.max(0, Math.floor(+ch) || 0);
    seed = Math.floor(+seed) || 0;
    const r = rngJa(seed * 31 + ch * 7919 + 1);
    const maxD = WORLD - 3, s = MAP_R;
    let a = [], o = 0;
    for (const [kind, n0, hp0, far, perCh] of NODE_CFG) {
      const cnt = n0 + (perCh || 0) * Math.min(ch, 3);
      const hp = Math.round(hp0 * (1 + xi(ch, .5, .15)));
      for (let k = 0; k < cnt; k++) {
        let t, n, ok = false;
        for (let tries = 0; tries < 60 && !ok; tries++) {
          const ang = r() * GA, dist = (far || s + 3) + r() * (maxD - (far || s + 3));
          t = Math.cos(ang) * dist; n = Math.sin(ang) * dist;
          ok = a.every(p => Math.hypot(p.x - t, p.z - n) > p.r + KA[kind] * 1.2 + 1.6)
            && !(Math.abs(Math.atan2(t, n)) < .45 && Math.hypot(t, n) < s + 6);
        }
        if (!ok) continue;
        const d = .85 + r() * .35;
        a.push({ id: o++, kind, x: t, z: n, r: KA[kind] * d, hp, rot: r() * GA, s: d });
      }
    }
    const posts = [];
    let l = r() * GA;
    for (let e = 0; e < 6; e++) {
      const t = l + e * 2.2 + (r() - .5) * .4, n = 24 + e * 5 + r() * 3;
      posts.push({ k: e, x: Math.cos(t) * n, z: Math.sin(t) * n });
    }
    a = a.filter(e => posts.every(p => Math.hypot(e.x - p.x, e.z - p.z) > 6));
    a.forEach((e, t) => { e.id = t; });
    for (const e of a) {
      const t = Math.hypot(e.x, e.z) || 1, rr = WALL_R + 1.2 + e.r;
      if (t < rr) { e.x *= rr / t; e.z *= rr / t; }
    }
    return a;
  }

  /* ============ 2. 按键通道 ============ */
  const pressed = new Set();
  function keyEvent(type, key) {
    window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
  }
  function tapKey(key) { keyEvent('keydown', key); setTimeout(() => keyEvent('keyup', key), 90); }
  function setKeys(want) {
    for (const k of [...pressed]) if (!want.has(k)) { keyEvent('keyup', k); pressed.delete(k); }
    for (const k of want) if (!pressed.has(k)) { keyEvent('keydown', k); pressed.add(k); }
  }
  function releaseAll() { setKeys(new Set()); }
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ============ 3. Bot 主体 ============ */
  const SPEED = 8.64, SPEED_FUDGE = 0.94, POLL = 4000;
  const BONUS = { gem: 16, gold: 4, chest: 4, crate: 2, rock: 0, tree: 0, palm: 0 };
  const KIND_CN = { gem: '钻石矿', gold: '金矿', chest: '宝箱', crate: '木箱', rock: '石头', tree: '树', palm: '椰树', home: '家', gate: '城门' };
  const GATE_IN = { x: 0, z: 7.5, kind: 'gate' }, GATE_OUT = { x: 0, z: 13.5, kind: 'gate' };

  const bot = {
    on: false, busy: false, est: { x: 0, z: 2 }, nodes: [], state: null,
    target: null, route: [], mode: 'idle', modeT: 0, lastTick: 0, lastPoll: 0,
    logLines: [], blacklist: new Map(), stuck: new Map(),
    lastSrvPos: null, goSince: 0, homeDoneAt: 0, lastMinerTry: 0, lastKPress: 0, moKnown: null, hireCapKey: null, barrUpKey: null, soldCapKey: null, starting: false, homeStay: false, lastEmerRepair: 0, hbGap: 0, audioOn: false, sendingMiners: false,
    stats: { startInv: null, lastInv: null },
  };

  /* ============ 后台保活(v5.6):标签不在前台也能跑 ============
     Chrome 对隐藏标签会停掉 requestAnimationFrame 并深度节流定时器,游戏和 Bot 一起冻住。
     ① 伪装可见:骗过游戏自身的切后台暂停逻辑。
     ② 接管 rAF:前台由原生帧泵驱动队列;原生帧停了(>500ms),Worker 心跳顶上驱动。
     ③ 微声音频:让页面不被判为静默后台,避免 1 分钟级深度节流。 */
  try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); } catch (e) {}
  try { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); } catch (e) {}
  document.addEventListener('visibilitychange', e => { e.stopImmediatePropagation(); }, true);
  const rafQ = new Map(); let rafSeq = 0; let lastFrameAt = performance.now();
  const origRAF = window.requestAnimationFrame.bind(window);
  function flushRaf(ts) {
    if (!rafQ.size) return;
    const cbs = [...rafQ.values()]; rafQ.clear();
    for (const cb of cbs) { try { cb(ts); } catch (e) {} }
  }
  window.requestAnimationFrame = function (cb) { const id = ++rafSeq; rafQ.set(id, cb); return id; };
  window.cancelAnimationFrame = function (id) { rafQ.delete(id); };
  (function pump(ts) { lastFrameAt = performance.now(); flushRaf(ts); origRAF(pump); })(performance.now());
  let lastHbAt = 0;
  try {
    const hb = new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(1)},100)'], { type: 'text/javascript' })));
    hb.onmessage = () => {
      const now = performance.now();
      if (lastHbAt) bot.hbGap = now - lastHbAt;
      lastHbAt = now;
      if (now - lastFrameAt > 500) flushRaf(now); // 原生帧被冻住,心跳顶上
    };
  } catch (e) {}
  setInterval(() => { if (performance.now() - lastFrameAt > 700) flushRaf(performance.now()); }, 250); // Worker 不可用时的兜底
  let audioCtx = null;
  function startKeepAliveAudio() {
    try {
      if (audioCtx) { if (audioCtx.resume) audioCtx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      audioCtx = new AC();
      const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
      osc.type = 'sine'; osc.frequency.value = 25; g.gain.value = 0.015; // 25Hz 极低音量,笔记本喇叭基本放不出来
      osc.connect(g); g.connect(audioCtx.destination); osc.start();
      bot.audioOn = true;
    } catch (e) {}
  }
  document.addEventListener('pointerdown', startKeepAliveAudio);

  async function fetchState() {
    const res = await fetch('/api/state', { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('state ' + res.status);
    const j = await res.json();
    return j.state || j;
  }
  const wallsUp = st => st && st.shelter && st.shelter.lv > 0 && st.shelter.hp > 0;
  const distTo = (x, z, t) => Math.hypot(t.x - x, t.z - z);

  // 寻路:跨墙必须走城门。生成航点队列,最后一个是目标本身。
  // v5.3:从城外回城不能直指城门内点——主角在北边时直线会撞墙贴着滑,卡死重规划还是同一条线。
  // 改成先沿墙外弧线(半径 12.5,弦中点半径约 12 仍在墙外)绕到城门正南方,再直穿城门。
  function planRoute(target) {
    const pts = [];
    const st = bot.state;
    if (wallsUp(st)) {
      const heroR = Math.hypot(bot.est.x, bot.est.z), tgtR = Math.hypot(target.x, target.z);
      const heroIn = heroR < WALL_R, tgtIn = tgtR < WALL_R;
      if (heroIn && !tgtIn) { // 出城:营内直达内门点,再穿门出去
        if (distTo(bot.est.x, bot.est.z, GATE_IN) > 2) pts.push({ ...GATE_IN });
        pts.push({ ...GATE_OUT });
      } else if (!heroIn && tgtIn) { // 回城:沿墙外弧线绕到正南方,再穿门
        let a = Math.atan2(bot.est.x, bot.est.z); // 与游戏城门判定同一角度口径(0=正南+z)
        const R = 12.5;
        let guard = 0;
        while (Math.abs(a) > 0.55 && guard++ < 12) {
          a -= Math.sign(a) * 0.55;
          pts.push({ x: Math.sin(a) * R, z: Math.cos(a) * R, kind: 'gate' });
        }
        pts.push({ ...GATE_OUT });
        pts.push({ ...GATE_IN });
      }
    }
    pts.push(target);
    bot.route = pts;
  }
  function currentLeg() { return bot.route[0] || bot.target; }

  function aliveNodes(st) {
    const now = Date.now();
    return bot.nodes.filter(n => (st.nodes && st.nodes[n.id]) === 0 && (bot.blacklist.get(n.id) || 0) < now);
  }
  function pickTarget(st) {
    const alive = aliveNodes(st);
    // v5.4 自动寻钻石:42 米内有活着的钻石矿,直奔最近的那个(矿工跟随主角,整片一起采)
    const gems = alive.filter(n => n.kind === 'gem');
    if (gems.length && st.hero.food >= 15) {
      let g = null, gd = 1e9;
      for (const n of gems) { const d = distTo(bot.est.x, bot.est.z, n); if (d < gd) { gd = d; g = n; } }
      if (g && gd <= 42) return g;
    }
    let pool = alive;
    if (st.hero.food < 15) { const p = alive.filter(n => n.kind === 'palm'); if (p.length) pool = p; }
    let best = null, bestScore = 1e9;
    for (const n of pool) {
      const score = distTo(bot.est.x, bot.est.z, n) - (BONUS[n.kind] || 0);
      if (score < bestScore) { bestScore = score; best = n; }
    }
    return best;
  }
  function setTarget(t, why) {
    bot.target = t; bot.mode = 'go'; bot.modeT = 0; bot.goSince = performance.now();
    planRoute(t);
    log((why || '目标') + ':' + (KIND_CN[t.kind] || t.kind) + ' (' + t.x.toFixed(0) + ',' + t.z.toFixed(0) + ') 距' + distTo(bot.est.x, bot.est.z, t).toFixed(0) + '米' + (bot.route.length > 1 ? ',走城门' : ''));
  }
  function goHome(why) {
    if (bot.target && bot.target.kind === 'home' && bot.mode !== 'idle') return;
    setTarget({ kind: 'home', x: 0, z: 2, r: 1 }, why || '回家');
  }

  async function poll() {
    try {
      const st = await fetchState();
      const first = !bot.state;
      // 卡死检测:行军中服务器真实位置长时间不动
      if (bot.mode === 'go' && bot.lastSrvPos && !bot.busy) {
        const moved = Math.hypot(st.hero.x - bot.lastSrvPos.x, st.hero.z - bot.lastSrvPos.z);
        if (moved < 1.2 && performance.now() - bot.goSince > 9000) {
          const t = bot.target;
          if (t && t.id != null) {
            const c = (bot.stuck.get(t.id) || 0) + 1; bot.stuck.set(t.id, c);
            if (c >= 2) { bot.blacklist.set(t.id, Date.now() + 60000); log('目标卡死2次,拉黑60秒换下一个'); bot.target = null; bot.mode = 'idle'; }
          }
          bot.est.x = st.hero.x; bot.est.z = st.hero.z;
          if (bot.target) planRoute(bot.target);
          bot.goSince = performance.now();
          log('走位卡住,已用真实坐标校正重规划');
        }
      }
      bot.lastSrvPos = { x: st.hero.x, z: st.hero.z };
      bot.state = st;
      if (Math.hypot(st.hero.x, st.hero.z) > 10) bot.homeStay = false; // 离开营地,这趟停留的家务标记重置
      const domMo = minersOutDOM(); // 在营地时界面按钮可见,顺手记下外派真状态(离营后按钮不渲染)
      if (domMo !== null) bot.moKnown = domMo;
      if (first || !bot.nodes.length) { bot.nodes = genNodes(st.seed, st.ch); bot.est.x = st.hero.x; bot.est.z = st.hero.z; }
      else if (Math.hypot(st.hero.x - bot.est.x, st.hero.z - bot.est.z) > 4.5) { bot.est.x = st.hero.x; bot.est.z = st.hero.z; if (bot.target) planRoute(bot.target); }
      if (!bot.stats.startInv) bot.stats.startInv = { ...st.inv };
      bot.stats.lastInv = { ...st.inv };
      render();
    } catch (e) { log('读状态失败:' + e.message); }
  }

  // 回家耗时估算:直线距离/速度 + 绕城门和余量。黄昏回家按这个提前量走,不再固定 22 秒
  function homeEta() {
    const d = Math.hypot(bot.est.x, bot.est.z - 2);
    const outside = Math.hypot(bot.est.x, bot.est.z) > 9;
    return d / SPEED + (outside ? 5 : 0) + 4;
  }
  function decide() {
    const st = bot.state; if (!st || bot.busy) return;
    const leftDay = st.phase === 'day' ? (90 - st.clock) : 0;
    if (st.phase === 'night' || (st.phase === 'day' && leftDay < homeEta() + 10) || st.hero.hp < 28) {
      if (!bot.target || bot.target.kind !== 'home') goHome(st.phase === 'night' ? '天黑回家' : '快天黑/残血回家');
      return;
    }
    if (bot.mode === 'home') return; // 白天在家干完活再由 home 逻辑放行
    const t = bot.target;
    if (!t || t.kind === 'home' || (t.id != null && st.nodes && st.nodes[t.id] > 0)) {
      const nt = pickTarget(st);
      if (nt) setTarget(nt, '就近搜资源');
      else { bot.target = null; bot.mode = 'idle'; }
    }
  }

  /* ============ 4. 回家干活:招矿工 / 升级武器 / 升级老家 / 修墙 ============ */
  function visibleBtns() {
    return [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null && !b.disabled);
  }
  // B/F/R 是即时升级键(游戏源码确认无确认弹窗):按了就升,资源不够游戏自己拒绝。
  // 按完等存档刷新后验证等级变化,结果记日志。get: 从 state 取验证值
  async function directUpgrade(key, label, get) {
    const before = bot.state ? get(bot.state) : null;
    tapKey('Escape'); await sleep(300);
    tapKey(key); await sleep(1200);
    const st = await fetchState().catch(() => null);
    if (st) {
      bot.state = st;
      const after = get(st);
      log(label + ':' + (before != null && after > before ? '✅ ' + before + '→' + after : '未生效(多半资源不够) 现' + after));
      return after > before;
    }
    log(label + ':已按键,读不到存档验证');
    return false;
  }
  async function hireMiners() {
    const st = bot.state; if (!st) return;
    const squad = Array.isArray(st.squad) ? st.squad : [];
    const workers = squad.filter(u => u && u.t === 'worker').length;
    const gold = (st.inv && st.inv.gold) || 0;
    // 军营容积满员后停招(实测 Lv3 上限 12):点过没招上就记满员,军营/老家升级后再试
    const capKey = (st.barracks || 0) + '/' + st.shelter.lv;
    if (bot.hireCapKey === capKey) { log('军营满员(' + squad.length + '),等升级军营后再招'); return; }
    const can = Math.max(0, Math.min(20 - workers, Math.floor(gold / 15)));
    if (can <= 0) { log('矿工 ' + workers + ' 个,金币 ' + gold + ',暂不招'); return; }
    tapKey('Escape'); await sleep(300);
    tapKey('h'); await sleep(1000); // 打开军营/队伍面板
    let hired = 0;
    for (let i = 0; i < can; i++) {
      const btns = visibleBtns();
      const btn = btns.find(b => {
        const row = (b.closest('div') || b).textContent || '';
        return /采矿工|Miner/i.test(row) && /招|雇|\+|Hire|Recruit/i.test(b.textContent || '');
      }) || btns.find(b => /招募采矿工|Hire Miner/i.test(b.textContent || ''));
      if (!btn) break;
      btn.click(); hired++; await sleep(550);
    }
    tapKey('Escape'); await sleep(300);
    if (!hired) { log('军营面板没找到采矿工招募按钮'); return; }
    // 验证真招上没有:读新存档数人头,没变多就是满员/被拦
    const st2 = await fetchState().catch(() => null);
    const now = st2 && Array.isArray(st2.squad) ? st2.squad.filter(u => u && u.t === 'worker').length : null;
    if (st2) bot.state = st2;
    if (now !== null && now <= workers) { bot.hireCapKey = capKey; log('点了招募但人数没涨,判定军营满员(' + squad.length + ')'); }
    else log('招了 ' + (now !== null ? now - workers : hired) + ' 个采矿工(现有 ' + (now !== null ? now : workers + hired) + ')');
  }
  // 自动买战士(v5.4):目标 4 个(攻略配比 20 矿工/4 兵)。战士在存档里是非 worker 单位,按这个计数;
  // 面板里找士兵行点招募,点完读存档验人数,没涨判定满员/金不够就停手(军营或老家升级后再试)。
  async function hireSoldiers() {
    const st = bot.state; if (!st) return;
    const squad = Array.isArray(st.squad) ? st.squad : [];
    const soldiers = squad.filter(u => u && u.t !== 'worker').length;
    if (soldiers >= 4) return;
    const capKey = (st.barracks || 0) + '/' + st.shelter.lv + '/' + squad.length;
    if (bot.soldCapKey === capKey) return;
    const gold = (st.inv && st.inv.gold) || 0;
    if (gold < 30) { log('战士 ' + soldiers + '/4,金币 ' + gold + ' 不多,先紧着矿工和升级'); return; }
    tapKey('Escape'); await sleep(300);
    tapKey('h'); await sleep(1000); // 打开军营/队伍面板
    let clicked = 0;
    for (let i = 0; i < 4 - soldiers; i++) {
      const btns = visibleBtns();
      const btn = btns.find(b => {
        const row = (b.closest('div') || b).textContent || '';
        return /士兵|战士|Soldier|Militia/i.test(row) && /招|雇|\+|Hire|Recruit/i.test(b.textContent || '');
      });
      if (!btn) break;
      btn.click(); clicked++; await sleep(550);
    }
    tapKey('Escape'); await sleep(300);
    if (!clicked) { bot.soldCapKey = capKey; log('军营面板没找到战士招募按钮'); return; }
    const st2 = await fetchState().catch(() => null);
    if (st2) {
      bot.state = st2;
      const now = Array.isArray(st2.squad) ? st2.squad.filter(u => u && u.t !== 'worker').length : null;
      if (now !== null && now <= soldiers) { bot.soldCapKey = capKey; log('点了招战士但人数没涨(多半军营满员或金不够),战士 ' + soldiers + '/4'); }
      else if (now !== null) log('✅ 招了 ' + (now - soldiers) + ' 个战士(现有 ' + now + '/4)');
    }
  }
  // 军营满员后自动升军营(v5.3):不升军营,矿工永远卡在容积上限(Lv3=12)。
  // 在军营面板里找升级按钮点一次,读存档验 st.barracks 涨没涨;每个"满员状态"只试一次,不死磕。
  async function upgradeBarracks() {
    const st = bot.state; if (!st) return;
    const capKey = (st.barracks || 0) + '/' + st.shelter.lv;
    if (bot.barrUpKey === capKey) return;
    bot.barrUpKey = capKey;
    const before = st.barracks || 0;
    tapKey('Escape'); await sleep(300);
    tapKey('h'); await sleep(1000); // 打开军营/队伍面板
    const btns = visibleBtns();
    const btn = btns.find(b => /升级军营|军营升级|Upgrade Barracks/i.test(b.textContent || ''))
      || btns.find(b => {
        const row = (b.closest('div') || b).textContent || '';
        const t = b.textContent || '';
        return /军营|Barracks/i.test(row) && /升级|Upgrade/i.test(t) && !/招|雇|Hire|Recruit/i.test(t);
      });
    if (!btn) { log('军营满员,但面板里没找到军营升级按钮'); tapKey('Escape'); await sleep(300); return; }
    btn.click(); await sleep(1200);
    tapKey('Escape'); await sleep(300);
    const st2 = await fetchState().catch(() => null);
    if (st2) {
      bot.state = st2;
      const after = st2.barracks || 0;
      if (after > before) { bot.hireCapKey = null; log('✅ 军营升级 ' + before + '→' + after + ' 级,下次回家接着招矿工'); }
      else log('军营升级未生效(多半资源不够或老家等级不够),现 ' + after + ' 级');
    } else log('军营升级已点,读不到存档验证');
  }
  // 外派状态以游戏界面按钮文字为准(存档 mo 字段实测不可靠):
  // 按钮显示 "N out gathering"=已外派;"N miners at home"=未外派。返回 true/false/null(没找到按钮)
  function minersOutDOM() {
    const els = document.querySelectorAll('button,div,span');
    for (const el of els) {
      if (el.offsetParent === null) continue;
      const t = el.textContent || '';
      if (/out gathering/.test(t) && t.length < 80) return true;
      if (/miners at home/.test(t) && t.length < 80) return false;
    }
    return null;
  }
  // 派矿工出去:游戏键 K(开关!),条件=主角在营地内 + 老家>=6级 + 有矿工。
  // K 是 toggle:只在界面显示未外派时才按,按完盯界面确认,按过 20 秒内不再按(防反复拨动)。
  async function sendMiners() {
    if (bot.sendingMiners) return; // 防重入:监视每帧都可能喊,不能叠着按
    const st = bot.state; if (!st) return;
    const squad = Array.isArray(st.squad) ? st.squad : [];
    const workers = squad.filter(u => u && u.t === 'worker').length;
    // 营地判定双保险:存档坐标有约 15 秒滞后,刚到家时会误判不在家而跳过派工(v5.7 修)
    const inCamp = Math.hypot(st.hero.x, st.hero.z) < 8.3 || Math.hypot(bot.est.x, bot.est.z) < 8.3;
    const dom = minersOutDOM();
    if (dom === true) { bot.moKnown = true; return; }
    if (!workers) { log('没有矿工可派,先招矿工'); return; }
    if (st.shelter.lv < 6) { log('老家 ' + st.shelter.lv + ' 级 <6 级,矿工还不能外派,先升级老家'); return; }
    if (!inCamp) return; // 不在家就不提这事,回家再派
    if (Date.now() - bot.lastKPress < 20000) return; // 刚按过,等界面/游戏稳定,绝不连拨(v5.7:45→20秒)
    bot.sendingMiners = true;
    bot.lastKPress = Date.now();
    try {
      tapKey('Escape'); await sleep(300);
      tapKey('k');
      for (let i = 0; i < 6; i++) { // 盯界面最多 6 秒确认真的开了
        await sleep(1000);
        if (minersOutDOM() === true) { bot.moKnown = true; log('✅ 已派 ' + workers + ' 个矿工出去全图挖矿(界面确认)'); return; }
      }
      bot.moKnown = false;
      log('按K后界面仍显示未外派,20秒后再试');
    } finally { bot.sendingMiners = false; }
  }
  function wallMax(st) { // 存档可能不带 max,按游戏公式 gi(lv).hp 推算
    return st.shelter.max || Math.round(160 + 140 * Math.pow(Math.max(0, st.shelter.lv - 1), 1.3));
  }
  // 抢修城墙:墙血<60% 时连按 R,每按一次修一段;修满/连续两次没涨/资源见底就停
  async function repairBurst() {
    const st = bot.state; if (!st || !st.shelter || st.shelter.lv === 0) return;
    const mx = wallMax(st);
    if (st.shelter.hp >= mx * 0.6) return;
    log('城墙告急 ' + st.shelter.hp + '/' + mx + ',先抢修');
    // 只认两个停条件:修满,或木石都见底。夜袭时边打边修净值不动、存档又滞后 15 秒,
    // 旧版"没涨就停"会误判早退(实测墙掉到 54 还停手)。
    let last = st.shelter.hp;
    for (let i = 0; i < 12; i++) {
      tapKey('r'); await sleep(1300);
      const s2 = await fetchState().catch(() => null);
      if (!s2) break;
      bot.state = s2; last = s2.shelter.hp;
      if (s2.shelter.hp >= wallMax(s2)) { log('城墙修满 ' + s2.shelter.hp + '/' + wallMax(s2) + ' ✅'); return; }
      if ((s2.inv.wood || 0) <= 0 && (s2.inv.stone || 0) <= 0) { log('木石耗尽,修墙停'); return; }
    }
    log('城墙修到 ' + last + '/' + (bot.state ? wallMax(bot.state) : '?'));
  }
  async function homeChores() {
    if (bot.busy) return;
    if (bot.homeStay) return; // v5.5:同一次 home 停留只连着干一趟,离开营地才重置
    bot.homeStay = true;
    bot.busy = true; releaseAll();
    try {
      log('到家干活:招矿工/抢修城墙/升级老家/武器/派矿工…');
      await hireMiners();
      if (bot.hireCapKey) await upgradeBarracks(); // 满员就试着升军营,突破容积上限
      await hireSoldiers();
      await repairBurst();
      // 老家升级最优先(冲6级解锁外派):<6级按两次B,之后每次回家按一次
      const lv = bot.state ? bot.state.shelter.lv : 0;
      await directUpgrade('b', '升级老家', s => s.shelter.lv);
      if (lv < 6) await directUpgrade('b', '升级老家(冲6级)', s => s.shelter.lv);
      await directUpgrade('f', '升级武器', s => s.hero.w);
      await directUpgrade('r', '补修城墙', s => s.shelter.hp);
      await sendMiners();
      bot.homeDoneAt = Date.now();
    } catch (e) { log('干活出错:' + e.message); }
    bot.busy = false; bot.target = null; bot.mode = 'idle';
    poll().then(decide);
  }

  /* ============ 5. 主循环 ============ */
  function tick(now) {
    if (!bot.on) return;
    const dt = Math.min(0.25, (now - bot.lastTick) / 1000 || 0); bot.lastTick = now;
    bot.modeT += dt;
    if (now - bot.lastPoll > POLL) {
      bot.lastPoll = now;
      poll().then(() => {
        if (bot.mode !== 'gather') decide();
        // v5.5:派矿工等家务只在 home 状态由 homeChores/ home 分支执行,这里不再顺手按 K(会跟走路抢按键)
      });
    }
    if (bot.busy) { releaseAll(); return; }
    const st = bot.state; if (!st) { releaseAll(); return; }
    // 复活/出生直接落在家里:立刻切 home 状态,把家务连续干完
    if (bot.mode === 'idle' && Math.hypot(st.hero.x, st.hero.z) < 8.3) { bot.mode = 'home'; bot.modeT = 0; homeChores(); }
    // 矿工外派常驻监视(v5.7):人在营地就时刻盯着,界面显示没派就立刻补派,保持一直采集
    if (!bot.busy && st.shelter.lv >= 6 && Math.hypot(bot.est.x, bot.est.z) < 8.3
      && Array.isArray(st.squad) && st.squad.some(u => u && u.t === 'worker')
      && minersOutDOM() === false) sendMiners();

    if (bot.mode === 'go') {
      const leg = currentLeg(); if (!leg) { bot.mode = 'idle'; return; }
      const dx = leg.x - bot.est.x, dz = leg.z - bot.est.z, dist = Math.hypot(dx, dz);
      const isFinal = leg === bot.target;
      const stopDist = !isFinal ? 1.7 : (leg.kind === 'home' ? 2.4 : (leg.r + 1.15));
      if (dist <= stopDist) {
        releaseAll();
        if (!isFinal) { bot.route.shift(); bot.modeT = 0; }
        else if (leg.kind === 'home') { bot.mode = 'home'; bot.modeT = 0; log('已到家'); homeChores(); }
        else { bot.mode = 'gather'; bot.modeT = 0; log('到点开采:' + KIND_CN[leg.kind]); }
      } else {
        const want = new Set();
        if (dx > 0.6) want.add('d'); else if (dx < -0.6) want.add('a');
        if (dz > 0.6) want.add('s'); else if (dz < -0.6) want.add('w');
        want.add(' '); // v5.5:走路也全程按住空格,边走边打/施法,不站着不动
        setKeys(want);
        const mx = (want.has('d') ? 1 : 0) - (want.has('a') ? 1 : 0);
        const mz = (want.has('s') ? 1 : 0) - (want.has('w') ? 1 : 0);
        const m = Math.hypot(mx, mz);
        if (m > 0) {
          bot.est.x += mx / m * SPEED * SPEED_FUDGE * dt;
          bot.est.z += mz / m * SPEED * SPEED_FUDGE * dt;
          bot.est.x = Math.max(-WORLD, Math.min(WORLD, bot.est.x));
          bot.est.z = Math.max(-WORLD, Math.min(WORLD, bot.est.z));
        }
      }
    } else if (bot.mode === 'gather') {
      const t = bot.target;
      // 黄昏/夜里立刻收手回家:采集中 decide 不跑,旧版会采到天黑死在野外(Night 24 实测)
      if (st.phase === 'night' || (st.phase === 'day' && (90 - st.clock) < homeEta() + 10) || st.hero.hp < 28) {
        releaseAll(); bot.target = null; bot.mode = 'idle'; bot.modeT = 0;
        goHome('采集中到点,收手回家');
        return;
      }
      setKeys(new Set([' ']));
      const nodeDead = t && t.id != null && bot.state.nodes && bot.state.nodes[t.id] > 0;
      const limit = t && t.kind === 'gem' ? 32 : 22;
      if (nodeDead || bot.modeT > limit) {
        releaseAll();
        log(nodeDead ? '采完一个:' + KIND_CN[t.kind] : '采集超时,换下一个');
        if (t && t.id != null && !nodeDead) bot.blacklist.set(t.id, Date.now() + 20000);
        bot.target = null; bot.mode = 'idle'; bot.modeT = 0;
        poll().then(decide);
      }
    } else if (bot.mode === 'home') {
      // v5.5:在家不分昼夜全程按住空格(攻击/施法),不站着发呆
      setKeys(new Set([' ']));
      if (!bot.busy) {
        // 家务补漏(只在 home 状态):夜里墙血<40% 紧急抢修(外派补派由上面的常驻监视统一管)
        if (st.phase === 'night' && st.shelter && st.shelter.lv > 0 && st.shelter.hp < wallMax(st) * 0.4 && performance.now() - bot.lastEmerRepair > 20000) { bot.lastEmerRepair = performance.now(); repairBurst(); }
      }
      // 白天放行:天亮+白天还剩>25秒+血量够就出去采。
      // v5 修复:旧版要求"干完活20秒内",错过窗口就永久窝家(实测主角一整天没出门)。
      if (st.phase === 'day' && (90 - st.clock) > 25 && st.hero.hp > 45 && !bot.busy) {
        bot.target = null; bot.mode = 'idle'; decide();
      }
    } else { setKeys(new Set([' '])); } // 待命也按住空格,身边有敌/资源就自动打
  }
  function loop(now) { tick(now); if (bot.on) requestAnimationFrame(loop); }

  /* ============ 6. 面板 UI ============ */
  const ui = document.createElement('div');
  ui.id = 'scb-panel';
  ui.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:99999;width:235px;background:rgba(18,12,6,.92);color:#f0d9a8;border:1px solid #8a6a30;border-radius:10px;padding:10px;font:12px/1.5 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.5)';
  ui.innerHTML = '<div id="scb-head" style="font-weight:bold;font-size:13px;cursor:move;user-select:none">⛏ Suncrown 自动挖矿 v5.7 <span id="scb-fold" style="float:right;cursor:pointer;padding:0 6px">—</span></div>'
    + '<div id="scb-body">'
    + '<div id="scb-status" style="margin:6px 0;white-space:pre-line">未启动</div>'
    + '<button id="scb-btn" style="width:100%;padding:6px;background:#c8871a;color:#fff;border:0;border-radius:6px;cursor:pointer;font-size:13px">▶ 开始自动挖矿</button>'
    + '<div id="scb-log" style="margin-top:6px;max-height:150px;overflow:hidden;color:#cbb27a;white-space:pre-line;font-size:11px"></div>'
    + '<div style="margin-top:4px;color:#8a7a55">面板可拖动/折叠;后台保活已开(切走也能跑);点停止后下次进页面不自启</div>'
    + '</div>';
  document.body.appendChild(ui);
  const elStatus = ui.querySelector('#scb-status'), elLog = ui.querySelector('#scb-log'), elBtn = ui.querySelector('#scb-btn');
  // 折叠 + 拖动(v5.4:面板别挡游戏界面,用户可自己挪位置)
  const elBody = ui.querySelector('#scb-body'), elFold = ui.querySelector('#scb-fold'), elHead = ui.querySelector('#scb-head');
  elFold.onclick = () => { const hidden = elBody.style.display === 'none'; elBody.style.display = hidden ? '' : 'none'; elFold.textContent = hidden ? '—' : '+'; };
  elHead.addEventListener('mousedown', e => {
    if (e.target === elFold) return;
    const r = ui.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    function mv(ev) { ui.style.left = Math.max(0, Math.min(innerWidth - 60, ev.clientX - ox)) + 'px'; ui.style.top = Math.max(0, Math.min(innerHeight - 30, ev.clientY - oy)) + 'px'; ui.style.bottom = 'auto'; ui.style.right = 'auto'; }
    function up() { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  });
  function log(s) {
    bot.logLines.unshift(new Date().toLocaleTimeString('zh-CN', { hour12: false }) + ' ' + s);
    bot.logLines = bot.logLines.slice(0, 6);
    elLog.textContent = bot.logLines.join('\n');
  }
  function render() {
    const st = bot.state; if (!st) return;
    const inv = bot.stats.lastInv || st.inv, s0 = bot.stats.startInv || st.inv;
    const gain = k => (inv[k] || 0) - (s0[k] || 0);
    const workers = Array.isArray(st.squad) ? st.squad.filter(u => u && u.t === 'worker').length : '?';
    const soldiers = Array.isArray(st.squad) ? st.squad.filter(u => u && u.t !== 'worker').length : '?';
    elStatus.textContent =
      (st.phase === 'day' ? '☀ 白天' : '🌙 夜晚') + ' 第' + st.day + '天 ' + Math.round(st.clock) + 's'
      + '\n位置推算 (' + bot.est.x.toFixed(0) + ',' + bot.est.z.toFixed(0) + ') HP ' + st.hero.hp + ' 饱食 ' + st.hero.food
      + '\n💎钻石 ' + (inv.gem || 0) + ' (+' + gain('gem') + ')  金 ' + (inv.gold || 0) + ' (+' + gain('gold') + ')'
      + '\n木 ' + (inv.wood || 0) + ' 石 ' + (inv.stone || 0) + '  矿工 ' + workers + '/20 战士 ' + soldiers + '/4'
      + '\n外派:' + (minersOutDOM() === true || (minersOutDOM() === null && bot.moKnown === true) ? '✅开' : minersOutDOM() === false || bot.moKnown === false ? '关' : '未知') + (st.shelter.lv < 6 ? '(老家需6级)' : '') + '  老家 ' + st.shelter.lv + '级 墙 ' + st.shelter.hp + '/' + wallMax(st)
      + '\n后台保活 心跳' + (bot.hbGap ? Math.round(bot.hbGap) + 'ms' : '-') + ' 音频' + (bot.audioOn ? '开' : '关')
      + (bot.target ? '\n目标:' + (KIND_CN[bot.target.kind] || '') + ' 模式:' + bot.mode + (bot.route.length > 1 ? ' 经城门' : '') : '');
  }
  async function start() {
    if (bot.on || bot.starting) return; // 防重入:自启续跑和手点开始撞车会双启动(日志出现两次)
    bot.starting = true;
    tapKey('Escape');
    await poll();
    if (!bot.state) { bot.starting = false; log('还没进游戏/未登录,读不到状态'); return; }
    bot.on = true; bot.starting = false; bot.lastTick = performance.now(); bot.lastPoll = 0; bot.homeDoneAt = 0;
    startKeepAliveAudio();
    elBtn.textContent = '⏹ 停止'; log('Bot v5.7 启动,资源点 ' + bot.nodes.length + ' 个已推算');
    try { localStorage.setItem('scb_auto', '1'); } catch (e) {} // 记住开着:页面刷新后自动续跑
    requestAnimationFrame(loop);
    // 启动时人就在家里:先把活干了(招人/升级/派矿工)再出去采
    if (Math.hypot(bot.state.hero.x, bot.state.hero.z) < 8.3) { bot.mode = 'home'; homeChores(); }
    else decide();
  }
  function stop() { bot.on = false; releaseAll(); elBtn.textContent = '▶ 开始自动挖矿'; log('Bot 已停'); try { localStorage.setItem('scb_auto', '0'); } catch (e) {} }
  elBtn.onclick = () => (bot.on ? stop() : start());
  window.__scBot = { start, stop, show: () => { ui.style.display = ''; }, bot, genNodes, ver: VER };
  log('v5.7 就绪:进游戏自动开启(点过停止的除外)。');
  // 进页面自动开启(v5.4):除非用户手动点过停止(scb_auto=0),进游戏后自动开始;
  // 刷新/崩溃/换版本同样自动续跑。
  try {
    if (localStorage.getItem('scb_auto') !== '0') {
      let tries = 0;
      const iv = setInterval(async () => {
        tries++;
        if (bot.on || tries > 15) { clearInterval(iv); return; }
        await start();
        if (bot.on) { log('♻️ 进页面自动开启'); clearInterval(iv); }
      }, 4000);
    }
  } catch (e) {}
})();
