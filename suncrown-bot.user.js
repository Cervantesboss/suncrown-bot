// ==UserScript==
// @name         Suncrown 自动挖矿 Bot
// @namespace    suncrown-bot
// @version      6.13.30
// @description  烈日王城自动采集:实时游戏状态直读(无存档滞后)+A*级城门绕行+自动招矿工/弩手/派矿工/修墙/升级+后台保活
// @match        https://suncrown.tapegame.org/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/Cervantesboss/suncrown-bot/main/suncrown-bot.user.js
// @downloadURL  https://raw.githubusercontent.com/Cervantesboss/suncrown-bot/main/suncrown-bot.user.js
// ==/UserScript==
/*
 * v6.13.5:用户拍板再强打一次峡谷据点(换记账键重新武装,只强打一次)。配合 v6.13.3 抢早出发+v6.13.4 天黑后 10 秒撤退,上次差 3 只,这次应能拿下并记下实测杀速。
 * v6.13.28:击杀奖励定量(2026-12-14 晚,接 v6.13.27 实测的诊断盲区:hook 没拿 e.got,杀一只到底给几颗钻只能估算)。hookArenaResult 记 e.got(服务器回包的实际奖励,got.gem=钻、got.gold=金;报错时 got={});击杀时日志写"💎 大怪奖励:LvX 钻 +N(金 +M)",没给钻也写 +0 以区分"杀了没给"和"没杀";gone 时写实际拿到的金币数;累计 gotGemTotal/killCount(本次启动累计击杀奖励钻)。
 * v6.13.30:开箱子纳入开箱开关控制(用户 2026-12-22 令:开箱子也关掉)。v6.13.29 把金宝箱写进钻石候选池是写死的,开箱开关关了 Bot 还在采宝箱(只出绑定钻,占采钻石矿的时间)。改法:宝箱/木箱只在开箱开关开时才进钻石候选池和通用池;decide/cycleStep/看门狗的"本图还有钻石矿"判定也只在开箱开时才把宝箱算进去——开关关时有活宝箱也不留图、不拦切图。开关开时行为与 v6.13.29 完全一致。
 * v6.13.29:金宝箱和钻石矿同权重(用户 2026-12-14 令:这种箱子有钻,和矿一样权重)。源码核实:金宝箱(chest)开箱走服务器 econ(客户端只发 open 事件,奖励服务器算),游戏 haveGemB 明文列 gold chests 为绑定钻来源(任务/签到/通行证/排名/金宝箱/VIP 礼包/充值奖励/礼包);客户端掉落表 chest:{gold:10,weapon:.4} 只写了金币+40%武器,每只到底给几颗绑定钻源码看不到;钻石矿仍是唯一出可交易钻的节点。改法:pickTarget 钻石候选池加宝箱(和矿同分 距离-16,矿另有矿群加分),BONUS chest 12→16;decide/cycleStep/看门狗的"本图还有钻石矿"判定也把宝箱算进去(有活宝箱就不切图、不回家待命);毛计数仍只数钻石矿(宝箱给的是绑定钻,不进可交易,不污染毛净差)。
 * v6.13.27:秒杀诊断 + vg 基线修复(用户 2026-12-14 令)。①结算捕获拿服务器认的伤害:hookArenaResult 记 e.dmg(服务器认的),结算日志同时写客户端报的 dealt 和服务器认的,算认的比例——认的/报的 ≈1/倍数 就实锤服务器按存档阵容算伤害上限;没拿到 sec 也记一笔。②rt.dps 上限 20000→500000(10 倍下真实 DPS 约 20–30 万,旧帽让"预计几秒打完"和狙击排序全算错)。③vg 基线修复:只在 vg 和 gathered 都 >0(存档已加载、服务器已回包)后才抓基线,修"本次"显示成累计数。④两处写死版本号改走 VER(就绪日志、启动日志、面板标题),以后改 VER 不会再残留。
 * v6.13.26:vg 表 + fix.inv 日志(用户 2026-12-14 令,回退研究 S2)。①面板新增一行"📊服务器认采集":服务器每次存档回包带 v:{vk,vg}(验证后击杀/采集数),显示累计接受率 vg/gathered 和本次(脚本启动后新增部分,新增采集 ≥20 才显示);vg 是全种类采集验证数(树/石/金/钻全混),不是单算钻石的,看接受率趋势。②包一层游戏存档回包的 onFix(服务器纠正库存的唯一入口):每次 fix.inv 纠正钻石都记一条"🔧服务器纠正库存 fix.inv: 钻 X→Y (±N)",fix.full(整存档重载)也记;原先只看库存涨跌,小额纠正常被其他进账掩盖(静默)。
 * v6.13.25:大怪发现零间隔(用户 2026-12-14 令:找到怪和打之间尽量不要有任何间隔)。分片快扫改四扇区并行拉:原先每轮只拉一个扇区,全图一圈要 4 次请求(约 0.4–0.8 秒);并行后一圈只要一次往返,发现延迟降到一次请求的时间。某扇区失败(限流/超时)只影响该扇区,下轮重拉。注意:请求量涨到约 4 倍,看有没有限流。
 * v6.13.24:大怪抢怪四处(用户 2026-12-14 令:改了攻击力不用过滤、所有怪直接上找最高级的打;跳过进场前存档直接调 bossStart;记下进场失败的真实原因)。①狙击判定:血量上限取消(原血>10 万不进),等级优先、同级按预计击杀耗时最短。②进场直调 bossStart:tryEnterBoss/tryEnterWorldBoss 改调 w.net.bossStart 再调 game.startArena,跳过游戏原入口的 flush 存档(省约半秒到 1 秒);直调不可用时回退原入口。③进场被拒记原因:直调失败时日志写服务器返回的状态码/错误码(如 404/not_found=怪已死)。④进场快照撤退已删:原 v6.11 快照血量>10 万 5 秒内撤退,10 倍伤害下高血怪也能打、且直调拿到的已是服务器新鲜血量,撤退会浪费一次进场;打不死就打满到时结束。注意:服务器可能拿存档阵容算伤害上限,改完看 cut 有没有变多。
 * v6.13.23:两处(用户 2026-12-14 令:不打 5 级以下大怪;攻击力可以输入数值调整倍数)。①狙击判定加等级过滤:Lv<5 直接跳过(原“低级抢进”分支删掉),只打 Lv5+;cut 补刀也加同级过滤;世界首领走单独通道(lv:0 直进)不受影响。②伤害倍数可输入:开关改名 atk、倍数存 cfg.atkMul(默认 10),面板「💥伤害」按钮旁加数字输入框,回车或失焦生效(<1 或非数字恢复原值);强制逻辑按当前倍数算,日志写实际倍数。
 * v6.13.22:伤害 10x(用户 2026-12-14 令:仅主角的话搞个 10 倍)。3x 改 10x,开关改名 atk10、标签「💥伤害×10」,其余同 v6.13.21(按武器序号记底值、伤害与采集都 ×10、关时还原、只改主角武器)。
 * v6.13.21:伤害 3x(用户 2026-12-14 令:攻击力太低,搞 3 倍)。源码核实:主角伤害 = weapon.dmg×(1+0.15×狮心层数)×(狂怒/力量倍率),采集每下 = weapon.gather+磁石层数;武器是静态表引用 weapons[hero.w],改 weapon.dmg/gather 即改表。新开关「💥伤害×3」默认开:每 tick 按武器序号记底值(换武器重读),伤害与采集都 ×3,关时还原。只改主角武器,小弟伤害不变;服务器只校验收获账本、不模拟战斗,伤害改动只表现为打得快(实测看大怪 dealt/sec)。
 * v6.13.20:强制切图间隔 10 秒(用户 2026-12-14 令:测切图是否造成钻回滚)。cycleStep 里切图前卡一道:上次切成后 10 秒内不切,到点再试(天亮待切标志一直挂着,不会丢窗口;采空切图在营地等,先采金/木/石或待命)。切成后记 lastTravelAt,冷却中日志 5 秒节流。用途:对比 2x 走路组(净 9.0/分钟、入账 46.2%、回退 4 次 -15),看回退是否减少、入账率是否上升;若间隔把整轮拉到 200 秒以上(复活时间),服务器账本也可能对上。
 * v6.13.19:毛收益计数(用户 2026-12-14 令:测出上限)。refreshLive 里每次重建 bot.nodes 时对钻石矿做活→死差分:同一章内活钻石矿 id 消失就记 1 颗(主角+矿工都算,切图换章只对基线不计数,复活不扣);计数存 bot.gemMined,面板钻石行显示“采完 N 颗(毛)”。用途:毛收益(采完数)对净收益(钻石涨数),差值就是服务器扣的(含回退警告没抓到的 -1 小扣与 60 秒内节流掉的警告);测上限时关大怪(大怪掉落会污染毛净差)。
 * v6.13.18:删大怪熔断(用户 2026-12-14 令:不要熔断,失败继续就行了)。删 bossFailStreak(连败计数+3 次后暂停狙击 60 秒+熔断强制出门)、两处进场失败的调用、instantBossCheck 与周期扫描里的熔断期门禁、bossRt 的 consecFail/snipePauseUntil 字段与启动重置;进场失败只剩同一只怪 5 分钟不重进的黑名单(failIds),失败了继续扫下一只、主角照常挖矿。
 * v6.13.17 特别版:瞬移挖矿+多图切换(用户 2026-12-14 令:直接出特别版尝试一下)。①瞬移挖矿(新开关「🌀瞬移挖矿」默认开):钻石矿直接瞬移到矿点旁(改主角坐标,走路/城门/寻路全跳过),只对钻石矿、距离>5 格时生效;风险是服务器可能按“不可能移动”纠正库存(回退检测会报,实测看净收益)。②多图切换(新开关「🔀多图轮切」默认开):可去章节全列出来按章序轮切(沙漠→草地→…→海岸,低章矿血薄破得快;一轮约 10 章,回到第一章时矿已复活 200 秒),天亮切图与采空切图都切下一章;关掉回退到最高两章对切。③两开关都在面板上,随时可关,不用降版。
 * v6.13.16:提速“超越极限”(用户 2026-12-14 令)。①钻石矿采完不绕圈:钻石采完直接进包,绕矿点 3 个点白跑 2-4 秒/矿,采完直接 decide 下一个(金矿/宝箱仍绕圈)。②主角贴矿群走:选钻石矿时附近 14 格内每多 1 个活钻石矿减 3 分(最多 12 分),主角留在矿群里、35 矿工同时啃(矿工只在主角 20 格内才采)。③回退检测:可交易钻无故掉 2-50 颗就打一条 ⚠ 钻石回退日志(挂单一次扣几百颗且 120 秒内有挂单记录的不报,家务花钻另有日志);2026-12-14 01:08 查实大回退是 00:43 测 3x 留下的 t1 标签页在抢号(已关),单会话复测 681→713 净 +32、无弹窗,小回退 -2/-3 疑似服务器 fix.inv 静默纠正。
 * v6.13.15:失焦后人物采矿停摆修复(用户 2026-12-14 令:失焦后矿工照涨、人物不涨)。根因(源码核实):游戏在 window blur 时清空按键集(this.keys.clear()),人物走路/攻击全靠按键,矿工不靠按键所以照常;Bot 的 setKeys 按自己 bot.keys 差分,失焦后永远不再重按,antiDesync 补按键又只在 tick 里跑,而 tick 是页面 setInterval,失焦后被 Chrome 节流到 1 秒甚至 1 分钟。修法两处:(1)Worker 心跳(失焦仍约 100ms)也驱动 tick,去重防与页面定时器双跑;(2)blur 记标志,下个 tick 把按住的键全重按一遍。
 * v6.13.14:疾行可选倍数(用户 2026-12-13 令:2x/3x/4x)。改法:fastWalk 由布尔改数值(0=关,2/3/4=倍数),面板按钮点一下循环换挡 关→2x→3x→4x→关,直接显示当前倍数;旧存档 true/false 自动当 2x/关。
 * v6.13.13:钻石采空直接切(用户 2026-12-13 令:切地图如果不需要回家,钻采完直接切)。源码核实游戏切图要求人在营地(travelOk 含 inCamp),走正常接口必须回家;改法:采空后不等走回去,直接把主角瞬移到营地(0,2)再切,没采空不动;瞬移改坐标,服务端是否校验移速不清楚。
 * v6.13.12:跳过黑夜+疾行(用户 2026-12-13 令:跳过黑夜永远白天、人物行走加速)。跳黑夜:tick 里夜里把时钟拨到阶段末,下一帧游戏自己走正常 dawn() 切白天;竞技场/倒地时不动,免得清掉竞技场敌人;代价是夜首领不来了、夜里圣物也没了,换全天白天挖矿。疾行:游戏移速读 cfg.hero.speed(基准 8.64),改成 2 倍,每 tick 重设防游戏重置配置,小弟跟随也用同一速度;开关关掉恢复基准。
 * v6.13.11:天亮切图改死磕到底(用户 2026-12-13 实测:天亮后主角站基地不动也不切图)。根因:天亮窗口只有 2–15 秒,但 cycleStep 在家务 busy 时不跑,家务一趟占 50 多秒直接把窗口占满;且 2 秒等待一过主角就出门挖矿,窗口一过再也不切。改法:①天亮待切标志 dawnPending,天亮后 1 秒就切,不限 15 秒窗口,标志一直挂着、在营地就 1 秒一试直到切成,夜里清标志;②tick 里天亮待切时家务 busy 也不拦 cycleStep,家务进行中只许天亮切图、其他切图等家务干完;③主角天亮待切没切成之前待在营地等(家务照做),60 秒还没切成先出门挖矿,下次回营再切;④据点出发也等天亮切图(待切时 60 秒内不出发)。
 * v6.13.10:切图被拒不再拉黑(用户 2026-12-13 拍板:不要拉黑,1 秒后再试直到成功)。改法:删掉 70 秒拉黑(badCh),切图尝试节流从 8 秒改 1 秒,被拒 1 秒后重试直到切成;拒绝日志仍 2 分钟节流,防 1 秒一次刷屏。
 * v6.13.9:新增「🏠守家」开关(用户 2026-12-13 拍板:根本不需要守家;默认开,保持老行为)。关掉时抛弃守家模式:天黑不回家、夜里也在野外采矿;单图钻石采空就回营等切图,天亮切对切的另一张继续采。改法:守家开关默认开;关时 homeDeadline 不触发回营(血<28 保命撤退保留)、idle 在营地不再进 home 模式、decide() 在营地只做一次轻家务(不修墙)不进 home、野外钻石采空夜里也回营等切图、切图规则 3(天黑前切回最高章守夜)停用、采空切图不再要求白天剩≥40 秒、home 模式放行不再要求白天、forceGoMine 夜里也能叫出门。血<45 时在营地等回血再出门。
 * v6.13.8:补 v6.13.7 实测短板(2026-12-13 19:40–19:46 验证:强制出门触发 1 次,主角出门采了 4 个钻石矿含北边(0,-33),钻石 5 分钟 +14;但前 4 分半主角白白站了两个白天,熔断 60 秒里也没去挖矿)。根因:①看门狗强制出门先把 homeStay 置 false 再调 decide(),decide() 见 homeStay false 又把主角按回 home 干家务,家务 busy 时出不了门;②熔断只停狙击,没人叫主角去挖矿。改法:新增 forceGoMine()(家务算干完,直接选最近钻石矿出发,不走 decide() 的回家务分支);看门狗与大怪熔断都改调它;在家站桩阈值 15 秒→10 秒;家务 busy TTL 180 秒→90 秒(家务合法最长约 56 秒);home 模式每 30 秒打一条待命原因日志(白天剩余/血量/活钻石矿数/busy),下次站桩直接看日志定原因。
 * v6.13.7:修切图不正常+角色卡住不采矿(用户 2026-12-13 报,电脑1实测 19:28 去(0,-33)钻石矿走路超时后主角在家 0,-8 站桩 4 分钟,钻石 3 分钟只涨 7 颗,面板重启也没恢复)。根因三处:①出城寻路只绕南城门,去北边/东边/西边的矿要直穿城墙,主角顶墙 40 秒走路超时;②start() 不重置 mode/target/homeStay/busy,重启后 decide() 在 home 模式直接返回,重启等于没重启;③实时模式没有坐标不动检测,只有走路 40 秒/采集 32 秒超时。改法:出城后目标不在南边时沿墙外弧线(半径 12.5)绕到目标方向再过去,野外到野外直线穿墙时也绕弧线;tick 里加卡住看门狗(走路/回程 12 秒坐标不动就拉黑目标换下一个,在家白天站桩 15 秒就强制出门);start/stop 重置模式/目标/homeStay/busy/据点阶段/进场锁;大怪连续进场失败 3 次就暂停狙击 60 秒先去挖矿。
 * v6.13.6:用户拍板普通大怪+cut补刀黄昏守卫都改成 1.5 秒(原普通 3 秒、cut 补刀 8 秒)。世界首领仍守 3 秒不动。
 * v6.13.4:回营截止放宽(用户拍板:城堡够强,天黑后 10 秒再回都可以)。挖矿/采集/绕圈的回家判定改按「天黑+10 秒」截止算路程,不再提前十几秒往回赶;打据点可打到天黑后 10 秒再撤,杀速投影按新截止算;在家放行出门放宽到白天剩>15 秒。切图天黑前切回最高章不变(切图只能白天)。
 * v6.13.3:据点估算校准(强打实测:49 秒杀 25/28 只守军、主角血最低 89%,旧估算 754 秒严重偏低,撤退因出发太晚天黑前差 3 只)。改:战斗结束记录实测杀速存 localStorage 供下次估算;出发要求白天剩≥60 秒且天亮只等 3 秒抢早;撤退线放宽(天黑剩<12 秒、打>85 秒、杀速投影留 8 秒)。
 * v6.13.2:用户拍板强打一次峡谷据点(阶 43):估算清场超 70 秒门槛也出发一次,localStorage 记账只强打这一次(刷新不重复),其余阶仍守门槛;强打要求白天剩≥60 秒,撤退线不变(血<55%/天黑/杀速不够立刻撤)。
 * v6.13.1:据点触发修复(实测 10 分钟没触发也没日志):出发窗口太窄(白天剩≥65 秒+天亮跳过 15 秒只剩 10 秒)且评估被家务/大怪忙碌挡在前面。改:先评估候选并日志报拦截原因,出发条件放宽到白天剩≥50 秒、天亮跳过 8 秒。实测确认低章据点已全清,最低未打是峡谷第 1 个(阶 43,推荐战力 355,977),估算清场超 70 秒被门槛挡下。
 * v6.13.0:新增自动拿据点(用户令,面板「🏳️据点」开关默认开)。源码核实机制:每章 6 个据点顺序打,主角进 20 格刷守军(阶 t=章*6+序+1,守军数/血/伤随阶涨),跑出 40 格守军重置,打光服务器发金+钻(第 3/6 个给圣物)。打法:营地出发切到最低阶未打据点章节,走到据点中心站桩输出,血<55%/天黑/打太久/杀速不够撤退回营再切回原章;按守军总血与实测 DPS 估算清场>70 秒不打(日志报原因),失败冷却 1 小时。打据点期间不进大怪场不切图,免得守军重置。
 * v6.12.8:实测(2026-12-11 17:57–18:09)天亮切火山被游戏拒绝、拉黑 10 分钟连挡约 4 个天亮窗口整窗没轮换:切图被拒拉黑改 70 秒(下个天亮/天黑前还能试),拒绝日志带诊断(位置半径/白天剩余/canTravel/travelOk)。老家升级失败日志带成本与现有木石金钻,看清卡在哪样材料。
 * v6.12.7:采纳 Neon 审查建议的安全子集(用户令换问法再问 Neon,Neon 按收益排序给了并发/长跑/请求量/状态管理四类;逐条对代码核实后落地):①家务与卖钻/圣物巡检互斥(巡检跑着时家务延后重试,两巡检也不重叠),防并发挂单与家务打架;②删周期扫描里重复的世界首领分支(快查+即时进场已覆盖,旧分支提前释放进场锁有重复进场窗口);③修墙加防重入,紧急修墙与家务修墙不叠跑;④网络请求统一加超时(大怪扫描/世界首领/市场接口/进场/存档拉取),await 挂死不再永久卡住模块;tick 里加 busy 标志 TTL 自愈兜底;⑤大怪拉黑/次数 Map 定期清过期,防 24 小时长跑膨胀;⑥世界首领今日次数打完后快查从 2 秒降到 30 分钟一次;⑦大怪扫描在不可能进场时(进场中/战后冷却/黄昏)跳过请求。不采纳:放慢大怪扫描(用户要最低延迟,发现就进)、市场订单簿提前停翻页(排序按总价时可能漏掉更低单价,省的请求可忽略)、setMode 大重构(改动面大易回归,暂缓)。另招兵宝石附加费守卫一并放开,与 v6.12.6 升级可花可交易钻口径一致,免得绑定钻花光后招兵停摆。
 * v6.12.6:用户拍板升武器默认开、老家可花可交易钻冲级解锁新地图:升武器开关默认改开,并一次性把升武器/升老家开关打开存盘(存档配置会盖掉默认值,且两开关可能已被旧看门狗误关);升老家去掉绑定钻守卫,绑定钻不够时直接花可交易钻冲级(每级约 320+ 钻,材料不够游戏自己拒绝);武器和军营的绑定钻守卫一并放开(钻成本小,几十颗,免得老家把绑定钻花光后武器被卡住升不动),升级花钻在日志里标明。看门狗日志改中性提示(升级花可交易钻已授权,不再报警)。
 * v6.12.5:修自动升级有时不生效(用户 2026-12-11 报:自动升级武器这些貌似有时不生效):查源码确诊三处——①锻造武器和升军营没有钻石守卫(第 8 把武器起要钻、军营 4 级起要钻),绑定钻不够时直接烧可交易钻;②钻石看门狗一见家务期间可交易钻减少就把升老家/升武器开关关掉并存盘,但绑定钻是服务器同步的、本地扣款后账面可交易钻会假性减少,看门狗误触发把自动升级关掉;③锻造/军营有老家等级门槛(第 e 把武器要老家 e-1 级、军营 21 级要老家 60 级),升不动也一声不吭。改法:锻造和军营加绑定钻守卫+门槛检查+失败报原因,锻造改连锻 3 次,看门狗改只报警不关开关(守卫在付款前拦,不会烧可交易钻)。注意:升武器开关默认关(用户 v6.1 拍板),要自动锻造须在面板打开;若开关已被看门狗关掉,更新后手动打开一次即可,之后不会再被误关。
 * v6.12.4:修切图不认最新地图(用户 2026-12-11 报:不能自动获取当前最新地图、天黑前朝老地图切):游戏共 16 章(沙漠…火山 50 级解锁、峡谷 58、沼泽 67、海岸 76、雨林 86、月漠 96、冰川 107、遗迹 118、神殿 130、王座 141),老代码把章节表写死只到火山,老家升过 58 解锁峡谷后 Bot 还把火山当最高章,人在峡谷时天黑前被切回火山旧地图。改成直接问游戏 canTravel 探最高两章(含老家等级+主线门槛),解锁新章自动上移,天黑前守最新地图、天亮在最新两张对切;canTravel 不可用时回退到写死的 16 章解锁表。
 * v6.12.3:抢怪全链路最低延迟(用户 2026-12-11 口径:发现就进,优化一切发现抢怪链路):发现端:白天分片快扫 200ms→100ms/扇区(全图约 0.4 秒一圈),扇区数据一回来立刻跑狙击判定(不等下一 tick,省最多 100ms),世界首领快查 5 秒→2 秒;进场端:战后冷却 3 秒→1 秒(普通/世界首领/周期扫描三处),进场验证 5 秒→2 秒(竞技场 1 秒内就开,早放 fightBusy、下一只抢得更快),黄昏守卫 8 秒→3 秒(竞技场内时钟暂停,进场约 1 秒,多抢黄昏怪)。
 * v6.12.2:修天亮切图 2 秒延迟的坑(2026-12-11 实测:v6.12.1 三天天亮都没切成):天亮后主角立刻出门挖矿,不到 1 秒就走出营地,2 秒延迟一到主角已不在营地、切图切不成。改成天亮后 2 秒内主角待在营地等切图(家务照做),2 秒一到切图先切、切完再出门;切不成(被拒)2 秒后也照常出门,不死等。
 * v6.12.0:切图新机制(用户 2026-12-11 口径,只做规则 1 和 3;规则 2 定时切、规则 4 扩到 4 张暂不做):1)黑夜转白天立刻切图(天亮时主角已在营地,立刻切对切的另一张,不管本图还有没有矿);3)天黑前切回收益最大=最高章(白天剩≤25 秒且不在最高章,就切回最高章守夜;天黑前切不拦 left<40)。仍只在最高两章之间对切。
 * v6.11.8:高血怪也不等了(用户 2026-12-11 口径:延迟进场会被高级玩家先秒掉):黄金/补刀/次选区全部取消残血(≤25%)与停手门槛,血≤10 万见怪就进;5 级下仍见怪就进;血>10 万(7 级满血以上)仍不进,按现在 DPS 打不死会超时。
 * v6.11.7:低级抢进从 Lv1–Lv3 扩到 5 级下（Lv1–Lv4）:都是秒杀,等就抢不到(用户 2026-12-10 口径)。
 * v6.11.6:低级怪见怪就进(用户 2026-12-10 口径:低级的怪不要停,要不根本抢不到):Lv1–Lv3 不等停手也不等残血,见怪就进——血太少(2000–8820),等就抢不到;高等级怪仍按狙击阈值。
 * v6.11.5:狙击改见怪就进(三窗 0 进场后重估):黄金/补刀区取消“停手”等待,残血(≤25%)一出现就进场——等 2 次不变读数再进太慢,怪早被别人占了;次选(长仗)仍要求已受伤且停手。
 * v6.11.4:次选区加已受伤条件(不满血):满血刚刷新的大怪不再触发——v6.11.3 测试 4 次 Lv6 满血次选全没进成场(已被别人先占);只打被人打过又停手(被放弃)的。
 * v6.11.3:卖钻改按单价定颗数(用户 2026-12-10 口径):每单固定总价 0.12 USDT(按全服最低单价挂),颗数=12 美分÷最低单价,随市价变;不再固定 300 颗一批;持有<300 仍停挂、每单前仍复查可交易钻够不够本单颗数。
 * v6.11.2:修两个实测 bug(2026-12-10 22:29-22:42 观察):①补刀区加真残血条件(≤25%),满血刚刷新的低级怪不再触发——12 次补刀全是这种,进场时怪早死了;②卖钻可交易钻算错:市场模块 bound() 返回的是钱包地址(0x…串),Math.floor 当十六进制数算出恒为 0,巡检永远不挂单,改只用 g.gemBound。
 * v6.11.1:低级怪也要(用户定:蚊子腿也是肉):狙击等级过滤取消,1-10 级全打,仍按 DPS 阈值与停手判定进场。
 * v6.11.0:大怪改残血狙击(Gemini Neon 2026-12-10 方案+源码核实+用户定按等级打高级怪):只打 Lv6+ 高级怪,按实测 DPS 定阈值(黄金 1.2-4.8 万且≤25%且停手/补刀 <1.2 万/次选 4.8-10 万且停手/>10 万不进);DPS 每场实测自校准(初值 3960);进场快照>10 万立刻撤退;cut 结算 200ms 后补刀(最多 2 次);黄昏守卫放宽到 8 秒(竞技场内时钟暂停已核实);世界首领仍立刻进场打满。
 * v6.10.8:最低价取全市场实时最低(含自己在架的单):之前算最低价排除了自己的单,自己在架的单就是全场最低时新补的单会按别人更高的价挂;现在新单/改价都按全市场最低价挂。定价每轮都向游戏服务器实时拉订单簿,不缓存、不写死。
 * v6.10.7:卖钻改 300 颗一批(用户 2026-12-10 口径):300 颗按最低价折合 0.24 USDT;3 单在架共押 900 颗;巡检 10 分钟改 5 分钟;改价不限满 3 单,在架最高价高于最低价就下架重挂。
 * v6.10.6:卖钻改 200 颗一批(用户 2026-12-10 口径):100 颗按最低价折合 0.08 USDT 低于服务器最低 0.10,200 颗折合 0.16 可正常挂;10 美分下限保留作兜底。
 * v6.10.5:修卖钻 bad_price(2026-12-10 实测):钻石价跌到 0.0008/颗,100 颗折合 8 美分被服务器拒单(最低 0.10 USDT/单);挂单总价下限从 1 美分提到 10 美分,圣物同理。
 * v6.10.4:修卖圣物口径(用户 2026-12-10 追问):「保持 5 件」是指每种保持 5 层在身上,多余的进仓库;v6.10.3 误写成身上总共留 5 件,把满层圣甲虫也卖了。
 * 本版只卖仓库里未绑定的多余件(rw-rwb),绝不动身上已装备层数;身上某层不满 5 且仓库有货时自动从仓库取回(rwTake)补满;取回当轮不卖(等服务器回数,下轮再卖)。
 * v6.10.3:自动挂圣物(用户 2026-12-10 口径):身上圣物总数>5 的部分挂出去、保持 5 件;一件一单、USDT 计价、按该种类的全服 USDT
 * 最低价挂(BEM 单一律不看,钻石本来也只看 USDT);在架圣物单高于该种最低价就下架重挂;每 10 分钟巡检,与卖钻同节奏。卖的顺序:稀有度低
 * 的先出(rar 2→3→4)、同稀有度数量多的先出,留下的 5 件是最稀有的。可卖数用游戏自己的 rwSellable(未绑定圣物)。面板加「🔮圣物」开关(默认开)。
 * v6.10.2:卖钻加持有底线(用户 2026-12-10 口径):持有钻石总数<300 就停止挂单(本轮不补单、不改价);补单循环里每单前也验一次,
 * 上一单挂完持有掉到 300 以下就停,不硬凑满 3 单。
 * v6.10.1:顺路开箱补途中改道——实测 v6.10 只在选点时看脚边箱子,走路途中路过箱子不改道,10 分钟 0 箱;本版走路
 * 去钻石矿时也盯脚边 6 格内箱子(比目标矿更近才改道,宝箱优先),敲完自动回头继续挖矿。
 * v6.10.0:顺路开箱+自动当前目标任务(用户 2026-12-10 口径):(1)📦开箱——去钻石矿路上宝箱/木箱在 8 格内就顺手敲掉,
 * 宝箱优先(40% 出武器,木箱 14%),不绕远路;(2)🎯任务——每 5 秒读左上角任务栏(button.h-quest),做完(done)点它自动领奖,
 * 目标按关键词分流:升武器/升老家/升军营复用家务(但尊重对应开关,开关关着就不升只打日志)、活过夜晚被动完成、
 * 大地图/攻城占点不接管只打日志、采集打怪类日常行为已覆盖。每日任务暂不在任务栏里,不含在这版。
 * v6.9.1:切图改口径(用户 2026-12-10 口径):只在已解锁的最高两章之间对切(当前老家 36 级=城池/雪原,解锁新章后自动上移)。
 * v6.9.0:卖钻改版(用户 2026-12-09 23:38 口径):在架保持 3 单(原 2 单);加改价机制——巡检时已满 3 单,
 * 把自己最高价的那单下架(POST /market/cancel,与游戏下架按钮同一接口),按当前全服最低价重新挂 100 颗;
 * 自己最高价已不高于全服最低价时不动。下架授权只限此机制内自己的 USDT 钻石单。
 * v6.8.4:修正 v6.8.3 的漏改——6.8.3 只改了日志文案,定价代码仍取第二低(pool[1]);本版代码真正改按最低价(pool[0],与最低价同价)。
 * v6.8.3:卖钻定价改口径(用户 2026-12-09 23:22 拍板):直接按全服当前最低单价挂,不再取第二低。
 * v6.8.2:卖钻通道就绪重试——实测启动瞬间市场/大地图实例都还没构造完(游戏 init 在 Bot 启动后才建完),
 * 通道不可用时不占 10 分钟名额,改 60 秒后重试,实例一就绪就自动接上;查挂单失败等真错误仍按 10 分钟节奏。
 * v6.8.1:卖钻通道兜底——实测市场模块要打开过市场面板才构造,没打开时改借大地图的 net 直连(全游戏共用一个网络层,
 * 接口/参数与市场面板完全一致),flush 用游戏存档保存代替、bound 用 g.gemBound;市场模块在时仍优先用模块自己的通道。
 * v6.8.0:自动卖钻(用户 2026-12-09 明确授权,参数照用户口径):每 10 分钟巡检市场——只卖可交易钻、100 颗一单、
 * USDT 计价、单价取全服在售 USDT 钻石单的最低单价(v6.8.4 起,用户口径:与最低价同价;排除自己的单)、在架不足 2 单才补齐到 2 单。走游戏市场模块
 * 自己的 net/flush/onChanged(与手动挂单同一条路);只挂单,不买、不下架、不领钱、不提现。面板加「💰卖钻」开关(默认开)。
 * v6.7.2:招募宝石附加费守卫——源码+实测坐实:招兵除了金币还按招募等级另收宝石(floor(recruitLv/5),当前 6 颗/人,
 * 先扣绑定)。绑定钻够抵就照常招;不够就跳过不招,免得附加费吃掉可交易钻(观察实证:战士 5→7 时绑定钻两次各 -6)。
 * v6.7.1:修主角白天出不了门的大 bug——decide 在营地内无条件回家务,主角被困家里(实测整轮快照全在 0,2,
 * 产钻全靠矿工+大怪)。改:家务干完(homeStay)就放行出门扫矿;切图开时本图钻石采空则在家等切图,不出去砍树。
 * 另:任务栏「领取」奖励自动领(去雪原任务实测给 81 绑定钻+金币,是升老家的燃料);黄昏(白天剩<15s)不发起大怪进场,免边缘失败。
 * v6.7.0:切图循环(用户拍板实测):切图零成本无冷却、一落地全图资源点刷新=每图 7 个钻石矿重置。
 * 主角白天扫完本图钻石矿→回营→切到另一张已解锁图→再扫,两张最高的图对切;大怪/世界首领优先(进场传送不冲突),
 * 落地自动重派矿工、清黑名单(节点 id 跨图重号);面板加「🗺️切图」开关(默认开)。注意:章节倍率 mul 不作用于钻石,切图赚的是刷新不是倍率。
 * v6.6.1:省钻守卫改绑定钻口径(用户定):绑定钻卖不掉(市场校验实证),升老家成本能被绑定钻覆盖就照常升;
 * 看门狗同步改盯"可交易钻"(总数−绑定),绑定钻花掉不报警;万一游戏先扣可交易钻,看门狗会逮住并自动关开关。
 * v6.6.0:最大化钻石专项(2026-12-09 晚观察 11.5 分钟实测 +48 钻后定):
 * ①省钻守卫:老家 14 级起升级成本含钻(下一级 188 颗),升老家前先读游戏 nextLevel 成本,含钻就不升;另加家务钻石看门狗,
 *   家务期间钻石变少就报警并自动关掉升老家/升武器开关。②世界首领即时优先:观察实证旧版忙着打普通怪把首领窗口错过了——
 *   改 /world/wboss 每 5 秒快查、存活有次数立刻进场且压过普通大怪,次数打完会打日志不再静默。③战士目标 4→8,提竞技场输出。
 * v6.5.1:用户调参:白天扫图 400ms→200ms 一块(全图约 0.8 秒一圈);一场打完的冷却 6 秒→3 秒(即时反应那条的 5 秒同步改 3 秒)。
 * v6.5.0:大怪 1-10 级全打(用户定:都有奖励,不只挑推荐等级那只)——选怪改成先打血最少的清场最快,
 * 一场打完立刻扫下一只连着打;周期扫描的战后冷却 45 秒→6 秒。
 * v6.4.0:抢怪速度(用户实测:发现大怪必须第一时间点,慢了被抢)——扫描改毫秒级:白天 400ms 轮扫一个扇区(全图约 1.6 秒一圈),
 * 外加每帧(100ms)盯大怪名单,新面孔一出现(游戏实时推送/快扫扫到)立刻进场,不再等 12 秒周期扫描;周期扫描降到 3 秒做补漏。
 * v6.3.0:修"只打世界首领、普通大怪一只不打"——大地图数据按区域给,旧版只刷老家半径 30 那块,别处的大怪根本不进数据。
 * 改成全图分片扫描:轮流用 worldArea 扫 4 个扇区(半径 40)拼全图,走游戏自己的 merge 合并;扫描不分昼夜先行,
 * 这样白天一到就能立刻挑怪进场。顺带加扫描日志(大怪数量变化/有怪却暂不打的原因)。
 * v6.2.1:打完大怪的结算弹窗(.d-arenacard)自动关——点它自带的 .rmclose(不是「回大地图」),出现约 1 秒后关,
 * 还在"正在报给服务器"阶段(无关闭按钮)时不关。用户实测世界首领打完后结算画面一直挂着挡事。
 * v6.2.0(用户拍板):大怪全自动——面板加「👹大怪」开关(默认开)。捕获大地图实例(world),静默刷新大地图数据,
 * 发现大怪按游戏推荐等级(老家lv/4+1)选等级最接近的一只,立刻调 onBossFight 进场;世界首领走 /world/wboss 接口轮询,
 * 存活且今日有次数就优先打(奖励极品矿+圣物)。进场后集火 arenaBoss 本体(它一倒战斗立刻结束),主角追打+空格连击;
 * 攻城演武不接管。同一只大怪 5 分钟内没进场不再试、半小时内打满 3 次先放过,防打不过死循环耽误挖矿。
 * v6.1.1:修攻击假死脉冲的写法——旧写法把空格松开后隔一帧(100ms)才重按,游戏采样不到"按住",等于没攻击;
 * 改成同帧松开+立刻重按(状态保持按住,300ms 最多一次),移动键假死同理。用户实测"攻击开了依然不攻击"就是这个坑。
 * v6.1.0(用户拍板):面板加一排开关按钮(攻击/升武器/升老家/招募/派矿工/修墙,点一下切换,存本地记住);
 * 升武器默认关(不再自动锻造);一直自动攻击默认开——走路/在家/待命都按住空格(采集本身必须攻击,不受开关影响),干活那几秒除外。
 * v6.0.0 改版说明(架构级重构,思路来自 GitHub 上 vectorisvector/suncrown-helper 的公开实现):
 * - document-start 抢先挂 Object.assign 钩子,捕获游戏内部实例(game/hud):主角真实坐标/HP/饱食、
 *   每个资源点存活、背包、部队、老家/城墙、矿工外派状态,全部实时直读,不再靠滞后约 15 秒的存档+航位推算。
 *   这是旧版"人乱跑、回不了家、到点空挥"的总根源。
 * - 家务改走游戏方法直调:g.repair() 修墙、g.build() 升老家、g.forge() 升武器、g.hire('worker'/'archer')
 *   招人、g.upgradeBarracks() 升兵营、hud.onMiners() 派矿工;每次调用后读实时状态验证。方法不可用时回退按键/点面板。
 * - 战士改招弩手 archer(兵营2级解锁、远程、32金,同类助手的配兵核心),目标 4 个。
 * - 按键防失步:按住 WASD 但游戏里主角没在动(>250ms,游戏按键集被弹窗/失焦清掉)→松开重按;
 *   按住空格但攻击冷却早已就绪(atkT<-0.25)→空格脉冲重发。治"按键假死"。
 * - 空格只在真采集/真打怪时按:走路不再按(边走边挥会拖慢移动、放大位置误差,旧版教训)。
 * - 钻石:有活钻石矿就直奔(不限距离);采完钻石/金矿/宝箱绕矿点走一圈捡掉落。
 * - 后台保活三件套保留(伪装可见+rAF 心跳接管+微声音频);Bot 主循环 setInterval 100ms;v6.13.15 起 Worker 心跳也驱动 tick(失焦时页面定时器被 Chrome 节流,人物采矿全靠 tick 里的 antiDesync 补按键)。
 * - 钩子万一没抓到游戏实例,自动回退旧存档模式(4 秒轮询+推算),功能不缺。
 * v5.7.0:矿工外派常驻监视+营地双判+补派冷却 20 秒。
 * v5.6.0:后台保活三件套。v5.5.0:家务只在 home 干+全程空格(已废)。v5.4.0:自动开启+面板左下+买战士+寻钻。
 */
(function () {
  'use strict';
  const VER = '6.13.30';

  // ---------- 1. document-start:捕获游戏内部实例(必须赶在游戏初始化前) ----------
  const REFS = (window.__SCB_REFS__ = window.__SCB_REFS__ || { game: null, hud: null, world: null, market: null });
  if (!window.__SCB_HOOK__) {
    window.__SCB_HOOK__ = true;
    const origAssign = Object.assign;
    Object.assign = function (target) {
      const res = origAssign.apply(this, arguments);
      try {
        if (target && typeof target === 'object') {
          if (target.game && typeof target.game === 'object') {
            if (target.stage && target.cfg && !REFS.game) REFS.game = target.game;
            if (typeof target.onTravel === 'function' && typeof target.onClaim === 'function') { REFS.hud = target; REFS.game = target.game; }
            if (typeof target.onBossFight === 'function' && typeof target.onSiegeFight === 'function') { REFS.world = target; REFS.game = target.game; }
            if (typeof target.flush === 'function' && typeof target.elitesOut === 'function') { REFS.game = target.game; REFS.market = target; }
            if (!REFS.game && target.net) REFS.game = target.game;
          }
        }
      } catch (e) { /* 永不干扰游戏初始化 */ }
      return res;
    };
  }

  // 热替换:同页已有旧版在跑就先停掉它(控制台粘贴更新用;油猴刷新页面天然干净)
  if (window.__scBot && window.__scBot.stop) { try { window.__scBot.stop(); } catch (e) {} }

  // ---------- 2. 常量与资源点生成(与游戏 Ya 1:1,6 组对拍全一致) ----------
  const WALL_R = 9, CAMP_R = 8.3;
  const KIND_CN = { tree: '树', palm: '椰树', rock: '石头', gold: '金矿', gem: '钻石矿', crate: '木箱', chest: '宝箱' };
  const RADII = { tree: .85, palm: .5, rock: 1.15, gold: 1, gem: 1, crate: .75, chest: .8 };
  const CFGS = [
    ['tree', 44, 3, 0], ['palm', 10, 2, 0], ['rock', 40, 4, 0], ['gold', 14, 6, 18],
    ['gem', 7, 10, 30], ['crate', 12, 2, 12], ['chest', 2, 8, 36]
  ];
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function genNodes(seed, ch) {
    let h = 2166136261;
    const s = seed + ':' + ch;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    const rnd = mulberry32(h >>> 0);
    const out = [], placed = [];
    let id = 0;
    for (const [kind, base, hp, far] of CFGS) {
      const count = base + (kind === 'chest' ? (ch - 1) * 1 : 0);
      for (let n = 0; n < count; n++) {
        let x = 0, z = 0, ok = false, tries = 0;
        while (!ok && tries++ < 200) {
          const ang = rnd() * Math.PI * 2;
          const rr = far + rnd() * (56 - far);
          x = Math.cos(ang) * rr; z = Math.sin(ang) * rr;
          ok = Math.hypot(x, z) > 11.5;
          if (ok) for (const p of placed) { if (Math.hypot(p.x - x, p.z - z) < 3.2) { ok = false; break; } }
        }
        const node = { id: id++, kind, x, z, r: RADII[kind], hp };
        out.push(node); placed.push(node);
      }
    }
    return out;
  }

  // ---------- 3. Bot 状态 ----------
  const bot = {
    running: false, starting: false, mode: 'idle', modeT: 0,
    state: null,          // 统一快照(实时优先): {day,phase,left,hero:{x,z,hp,food,w},maxHp,inv,shelter:{lv,hp,max},barracks,squad,seed,ch}
    live: false,          // 本帧是否拿到实时状态
    nodes: [],            // 资源点(含 alive 标记,live 时来自游戏,回退时来自 seed 生成)
    pos: { x: 0, z: 0 },  // 决策用位置:live=真实坐标;回退=推算坐标
    est: { x: 0, z: 0 },  // 回退模式航位推算
    target: null, route: [], keys: new Set(),
    blacklist: new Map(), lastPoll: 0, lastSaveSnap: 0, lastTickMs: 0,
    lastKPress: 0, sendingMiners: false, busy: false, homeStay: false,
    lastEmerRepair: 0, moveDesyncSince: 0, atkDesyncCheck: 0, lastAtkPulse: 0,
    stats: { startInv: null, kills: 0 }, gemMined: 0, // v6.13.19:钻石矿采完数(毛收益)
    moKnown: null, fullBarracksKey: null, panel: null, logEl: null, statEl: null,
    startedAt: 0, tickTimer: null, uiTimer: null, lastUiMs: 0,
    cfg: { attack: true, boss: true, cycle: true, crate: true, quest: true, post: true, sell: true, relic: true, forge: true, build: true, hire: true, miners: true, repair: true, guard: true, skipNight: true, fastWalk: 2, teleport: true, multiMap: true, atk: true, atkMul: 10 },
    keepAlive: { lastNativeFrame: 0, heartbeatMs: 0, audioOn: false, worker: null }
  };
  try { const savedCfg = JSON.parse(localStorage.getItem('scb_cfg') || 'null'); if (savedCfg) Object.assign(bot.cfg, savedCfg); } catch (e) {}
  // v6.12.6:用户拍板升武器默认开、老家冲级。存档配置会盖掉默认值,且升老家/升武器开关可能已被旧看门狗误关并存盘;一次性把两开关打开存盘,之后尊重用户手动切换。
  try {
    if (!localStorage.getItem('scb_mig_6126')) {
      bot.cfg.forge = true; bot.cfg.build = true;
      localStorage.setItem('scb_cfg', JSON.stringify(bot.cfg));
      localStorage.setItem('scb_mig_6126', '1');
    }
  } catch (e) {}
  function saveCfg() { try { localStorage.setItem('scb_cfg', JSON.stringify(bot.cfg)); } catch (e) {} renderCfgButtons(); }
  window.__scBot = { version: VER, stop: () => stop(), bot };

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  // v6.12.7(Neon 审查):网络 await 统一加超时,请求挂死时 Promise 能 settle,busy 标志靠 finally 正常释放,不再永久卡住模块
  function withTimeout(p, ms) {
    return Promise.race([Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout ' + ms + 'ms')), ms))]);
  }
  function log(msg) {
    const line = '[' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + '] ' + msg;
    console.log('[SCBot] ' + msg);
    if (bot.logEl) {
      const div = document.createElement('div');
      div.textContent = line;
      bot.logEl.appendChild(div);
      while (bot.logEl.children.length > 40) bot.logEl.removeChild(bot.logEl.firstChild);
      bot.logEl.scrollTop = bot.logEl.scrollHeight;
    }
  }

  // v6.13.26 fix.inv 日志(用户 2026-12-14 令:vg 表 + fix.inv 日志)。包一层游戏存档回包的 onFix(服务器纠正库存的唯一入口,send() 里 r.fix 到达时调):纠正前先读客户端库存、纠正值从 e.inv 取,钻石变了就记一条;原先只看库存涨跌,小额纠正常被其他进账掩盖(静默)。游戏初始化后才把 onFix 从空函数换成真处理(np),每 tick 凭标记重检,被游戏覆盖后下一 tick 会重新包上
  function ensureFixHook() {
    try {
      const net = (REFS.world && REFS.world.net) || (REFS.hud && REFS.hud.net) || (REFS.market && REFS.market.net) || null;
      if (!net || typeof net.onFix !== 'function' || net.onFix.__scbWrapped) return;
      const orig = net.onFix;
      const wrapped = function(e) {
        try {
          if (e && e.inv) {
            const g = REFS.game;
            const before = (g && g.inv && typeof g.inv.gem === 'number') ? g.inv.gem : null;
            const after = (typeof e.inv.gem === 'number') ? e.inv.gem : null;
            if (before !== null && after !== null && after !== before) {
              log('🔧服务器纠正库存 fix.inv: 钻 ' + before + '→' + after + ' (' + (after - before > 0 ? '+' : '') + (after - before) + ')');
            }
          } else if (e && e.full) {
            log('🔧服务器纠正: 整存档重载 fix.full');
          }
        } catch (err) {}
        return orig.call(this, e);
      };
      wrapped.__scbWrapped = true;
      net.onFix = wrapped;
    } catch (err) {}
  }
  // ---------- 4. 状态获取:实时直读优先,存档回退 ----------
  function refreshLive() {
    ensureFixHook();
    const g = REFS.game;
    if (!g || !g.hero || typeof g.hero.x !== 'number') { bot.live = false; return false; }
    try {
      const hero = g.hero;
      const phaseLen = g.phase === 'night' ? 65 : 90;
      bot.state = {
        day: g.day, phase: g.phase, left: (typeof g.left === 'number' ? g.left : phaseLen),
        hero: { x: hero.x, z: hero.z, hp: hero.hp, food: hero.food, w: hero.w },
        maxHp: g.maxHp || 100,
        inv: g.inv || {}, shelter: g.shelter || { lv: 0, hp: 0, max: 99999 },
        barracks: g.barracks || 0, squad: Array.isArray(g.squad) ? g.squad : [],
        seed: g.seed, ch: g.ch
      };
      // v6.13.23 伤害倍数可输入(用户 2026-12-14 令:攻击力可以输入数值调整倍数)。倍数存 cfg.atkMul(默认 10),面板输入框改数;开关 cfg.atk。游戏武器是静态表引用 weapons[hero.w],改 weapon.dmg/gather 即改表;按武器序号记底值,换武器重读,开关关时还原。只改主角武器(战斗伤害+采集每下),小弟伤害不变;服务器只校验收获账本、不模拟战斗,伤害改动只表现为打得快
      const wp = g.weapon;
      if (wp && typeof wp.dmg === 'number') {
        if (bot._atkBaseIdx !== hero.w || !bot._atkBase) { bot._atkBaseIdx = hero.w; bot._atkBase = { dmg: wp.dmg, gather: (typeof wp.gather === 'number' ? wp.gather : 0) }; }
        const atkOn = !!bot.cfg.atk, atkMul = (typeof bot.cfg.atkMul === 'number' && Number.isFinite(bot.cfg.atkMul) && bot.cfg.atkMul >= 1) ? bot.cfg.atkMul : 10;
        const wantDmg = atkOn ? bot._atkBase.dmg * atkMul : bot._atkBase.dmg;
        const wantGather = atkOn ? bot._atkBase.gather * atkMul : bot._atkBase.gather;
        if (wp.dmg !== wantDmg || wp.gather !== wantGather) {
          wp.dmg = wantDmg; wp.gather = wantGather;
          log('⚔️伤害×' + atkMul + ':' + (atkOn ? '开' : '关') + ',武器伤害 ' + bot._atkBase.dmg + '→' + wantDmg + ',采集 ' + bot._atkBase.gather + '→' + wantGather);
        }
      }
      if (Array.isArray(g.nodes) && g.nodes.length) {
        // v6.13.19 毛收益计数:钻石矿由活变死就记 1 颗(主角+矿工都算);节点 id 跨图重号,只在同一章内差分,切图换章只对基线不计数;复活(死→活)不扣
        const prevAlive = bot._gemAlivePrev, prevCh = bot._gemChPrev;
        bot.nodes = g.nodes.map(n => ({ id: n.id, kind: n.kind, x: n.x, z: n.z, r: n.r || RADII[n.kind] || 0.8, alive: !!n.alive }));
        const curAlive = new Set();
        for (const n of bot.nodes) if (n.kind === 'gem' && n.alive) curAlive.add(n.id);
        if (prevAlive && prevCh === g.ch) for (const id of prevAlive) if (!curAlive.has(id)) bot.gemMined = (bot.gemMined || 0) + 1;
        bot._gemAlivePrev = curAlive; bot._gemChPrev = g.ch;
      }
      // v6.13.16 回退检测:可交易钻无故掉 2-50 颗就报(挂单一次扣几百颗且 120 秒内有挂单记录的不报,家务花钻另有日志)
      const trad = (g.inv && g.inv.gem) || 0;
      if (typeof bot.lastGem === 'number' && trad < bot.lastGem - 1 && trad >= bot.lastGem - 50 && Date.now() - (bot.lastListAt || 0) > 120000 && Date.now() - (bot.lastRbWarnAt || 0) > 60000) { bot.lastRbWarnAt = Date.now(); log('⚠ 钻石回退:' + bot.lastGem + '→' + trad + '(-' + (bot.lastGem - trad) + '),疑似服务器覆写/另一会话'); }
      bot.lastGem = trad;
      // v6.13.26 vg 表(用户 2026-12-14 令):服务器每次存档回包带 v:{vk,vg}(验证后击杀/采集数),客户端存 J.vg/J.vk;vg 是全种类采集验证数(树/石/金/钻全混),不是单算钻石的——看接受率趋势,不当钻石单项口径。vg0/gathered0 是本次脚本启动后的基线,用来算"本次"接受率
      if (typeof g.vg === 'number' && Number.isFinite(g.vg)) bot.vg = g.vg;
      if (typeof g.gathered === 'number' && Number.isFinite(g.gathered)) bot.gathered = g.gathered;
      // v6.13.27 vg 基线修复:存档还没加载完时 vg/gathered 都是 0,旧写法在那一刻抓基线(0/0),导致"本次"显示成累计数。只在两者都 >0(存档已加载、服务器已回包)后才抓基线
      if (typeof bot.vg0 !== 'number' && typeof bot.vg === 'number' && bot.vg > 0 && typeof bot.gathered === 'number' && bot.gathered > 0) { bot.vg0 = bot.vg; bot.gathered0 = bot.gathered; }
      bot.pos.x = hero.x; bot.pos.z = hero.z;
      bot.live = true;
      return true;
    } catch (e) { bot.live = false; return false; }
  }
  async function fetchState() {
    const r = await withTimeout(fetch('/api/state', { credentials: 'same-origin' }), 8000);
    const j = await r.json();
    return j.state;
  }
  function applySaveState(st) {
    bot.state = {
      day: st.day, phase: st.phase,
      left: st.phase === 'night' ? Math.max(0, 65 - (st.clock || 0)) : Math.max(0, 90 - (st.clock || 0)),
      hero: { x: st.hero.x, z: st.hero.z, hp: st.hero.hp, food: st.hero.food, w: st.hero.w },
      maxHp: 0, inv: st.inv || {}, shelter: st.shelter || { lv: 0, hp: 0 },
      barracks: (st.barracks != null ? st.barracks : 0), squad: Array.isArray(st.squad) ? st.squad : [],
      seed: st.seed, ch: st.ch
    };
    if (!bot.nodes.length && st.seed != null) bot.nodes = genNodes(st.seed, st.ch || 1);
    if (Array.isArray(st.nodes)) for (const n of bot.nodes) n.alive = !(st.nodes[n.id] > 0);
    if (!bot.live) { /* 位置由 tick 里的推算+校正维护 */ }
  }
  async function poll() {
    try {
      const st = await fetchState();
      if (!bot.live) applySaveState(st); else if (!bot.nodes.length && st.seed != null) { bot.nodes = genNodes(st.seed, st.ch || 1); }
      if (!bot.stats.startInv) bot.stats.startInv = { ...(bot.state ? bot.state.inv : st.inv) };
      // 回退模式:存档坐标与推算差太多就校正并重规划(卡死检测)
      if (!bot.live && bot.state) {
        const dx = st.hero.x - bot.est.x, dz = st.hero.z - bot.est.z;
        if (Math.hypot(dx, dz) > 3) {
          bot.est.x = st.hero.x; bot.est.z = st.hero.z;
          if (bot.mode === 'go' && bot.target) { setTarget(bot.target, '位置校正重规划'); }
        }
        bot.pos.x = bot.est.x; bot.pos.z = bot.est.z;
      }
      // 存档确认已到家(回退模式兜底):目标是家且存档显示人在营地,直接切 home 干活
      if (!bot.live && bot.target && bot.target.kind === 'home' && bot.mode === 'go' && Math.hypot(st.hero.x, st.hero.z) < CAMP_R) {
        bot.est.x = st.hero.x; bot.est.z = st.hero.z; bot.pos.x = st.hero.x; bot.pos.z = st.hero.z;
        bot.route = []; bot.mode = 'home'; bot.modeT = 0; log('已到家(存档确认)'); homeChores();
      }
      if (bot.mode !== 'gather' && bot.mode !== 'sweep') decide();
    } catch (e) { /* 网络抖动忽略 */ }
  }
  function workers() { return (bot.state ? bot.state.squad : []).filter(u => u && u.t === 'worker').length; }
  function soldiers() { return (bot.state ? bot.state.squad : []).filter(u => u && u.t !== 'worker').length; }
  function nodeAlive(t) { const n = bot.nodes.find(n => n.id === t.id); return n ? n.alive !== false : false; }

  // ---------- 5. 按键驱动(完整 KeyboardEvent 元数据,与游戏原生事件一致) ----------
  const KEY_META = {
    w: { key: 'w', code: 'KeyW', keyCode: 87 }, a: { key: 'a', code: 'KeyA', keyCode: 65 },
    s: { key: 's', code: 'KeyS', keyCode: 83 }, d: { key: 'd', code: 'KeyD', keyCode: 68 },
    ' ': { key: ' ', code: 'Space', keyCode: 32 },
    k: { key: 'k', code: 'KeyK', keyCode: 75 }, b: { key: 'b', code: 'KeyB', keyCode: 66 },
    f: { key: 'f', code: 'KeyF', keyCode: 70 }, r: { key: 'r', code: 'KeyR', keyCode: 82 },
    Escape: { key: 'Escape', code: 'Escape', keyCode: 27 }
  };
  function emitKey(type, k) {
    const m = KEY_META[k]; if (!m) return;
    try {
      window.dispatchEvent(new KeyboardEvent(type, { key: m.key, code: m.code, keyCode: m.keyCode, which: m.keyCode, bubbles: true, cancelable: true }));
    } catch (e) {}
  }
  function setKeys(want) {
    for (const k of Array.from(bot.keys)) if (!want.has(k)) { bot.keys.delete(k); emitKey('keyup', k); }
    for (const k of want) if (!bot.keys.has(k)) { bot.keys.add(k); emitKey('keydown', k); }
  }
  function releaseAll() { setKeys(new Set()); }
  function tapKey(k) { emitKey('keydown', k); setTimeout(() => emitKey('keyup', k), 60); }

  // ---------- 6. 后台保活三件套(沿用 v5.6,实测思路不变) ----------
  // (a) 伪装页面可见,骗过游戏自身的切后台暂停
  try {
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
    document.addEventListener('visibilitychange', (e) => { e.stopImmediatePropagation(); }, true);
  } catch (e) {}
  // (b) 接管 rAF:原生帧停 >500ms 时用 Web Worker 心跳顶上,驱动游戏主循环
  const rafQueue = new Map();
  let rafSeq = 0;
  const origRAF = window.requestAnimationFrame.bind(window);
  const origCancelRAF = window.cancelAnimationFrame.bind(window);
  function flushRaf(ts) {
    if (!rafQueue.size) return;
    const cbs = Array.from(rafQueue.values());
    rafQueue.clear();
    for (const cb of cbs) { try { cb(ts); } catch (e) {} }
  }
  window.requestAnimationFrame = function (cb) { const id = ++rafSeq; rafQueue.set(id, cb); return id; };
  window.cancelAnimationFrame = function (id) { rafQueue.delete(id); origCancelRAF(id); };
  (function pump(ts) {
    bot.keepAlive.lastNativeFrame = performance.now();
    flushRaf(ts);
    origRAF(pump);
  })(performance.now());
  try {
    const wsrc = 'let last=Date.now();setInterval(()=>{const n=Date.now();postMessage(n-last);last=n;},100);';
    const wk = new Worker(URL.createObjectURL(new Blob([wsrc], { type: 'text/javascript' })));
    bot.keepAlive.worker = wk;
    wk.onmessage = (e) => {
      bot.keepAlive.heartbeatMs = e.data;
      if (performance.now() - bot.keepAlive.lastNativeFrame > 500) flushRaf(performance.now());
      // v6.13.15:Worker 心跳驱动 Bot 主循环——页面 setInterval 失焦后被 Chrome 节流(1 秒,5 分钟后可到 1 分钟),tick 里的 antiDesync/寻路/采集全慢下来;Worker 心跳失焦时仍约 100ms,拿它顶 tick;按 lastTickMs 去重,焦点时不与页面定时器双跑
      if (bot.running && performance.now() - (bot.lastTickMs || 0) >= 90) tick();
    };
  } catch (e) {}
  setInterval(() => { if (performance.now() - bot.keepAlive.lastNativeFrame > 500) flushRaf(performance.now()); }, 250);
  // (c) 微声音频防深度节流
  let audioCtx = null;
  function ensureAudio() {
    try {
      if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); bot.keepAlive.audioOn = audioCtx.state === 'running'; return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.frequency.value = 25; gain.gain.value = 0.015;
      osc.connect(gain); gain.connect(audioCtx.destination); osc.start();
      bot.keepAlive.audioOn = true;
    } catch (e) {}
  }
  document.addEventListener('pointerdown', ensureAudio, true);
  // v6.13.15:游戏在 window blur 时清空按键集(源码核实:this.keys.clear()),Bot 的 setKeys 按自己 bot.keys 差分,失焦后永远不再重按→人物站着不动/不攻击;矿工不靠按键所以照常涨。blur 只记标志,下个 tick(Worker 驱动,约 100ms)立刻把按住的键全重按一遍(游戏的 clear 在同一次 blur 事件里先跑完,重按不会被它清掉)
  window.addEventListener('blur', () => { bot.keysNeedRepress = true; });

  // ---------- 7. 寻路:跨墙绕城门(回城沿墙外弧线,出城直穿门缝) ----------
  function planRoute(tx, tz) {
    const px = bot.pos.x, pz = bot.pos.z;
    const pr = Math.hypot(px, pz), tr = Math.hypot(tx, tz);
    const pIn = pr < CAMP_R, tIn = tr < CAMP_R;
    const pts = [];
    if (pIn !== tIn) {
      if (pIn) { // 出城:人在墙内,先到门内侧再穿出去
        pts.push({ x: 0, z: 7.5, kind: 'gate' });
        pts.push({ x: 0, z: 13.5, kind: 'gate' });
        // v6.13.7:目标不在南边时,出门后沿墙外弧线(半径 12.5)绕到目标方向再过去——旧写法出门后直奔目标,去北边/东边/西边的矿要直穿城墙,主角顶墙 40 秒走路超时(2026-12-13 实测去(0,-33)钻石矿超时,随后在家站桩 4 分钟)。南边目标(夹角<0.6 弧度)不用绕。
        const aT = Math.atan2(tx, tz);
        if (Math.abs(aT) > 0.6) {
          const steps = Math.max(1, Math.ceil(Math.abs(aT) / 0.55));
          for (let i = 1; i <= steps; i++) {
            const a = aT * (i / steps);
            pts.push({ x: Math.sin(a) * 12.5, z: Math.cos(a) * 12.5, kind: 'gate' });
          }
        }
      } else { // 回城:沿墙外弧线(半径 12.5)绕到城门正南方,避免贴墙滑动卡在门柱
        let a0 = Math.atan2(px, pz);
        const steps = Math.max(1, Math.ceil(Math.abs(a0) / 0.55));
        for (let i = 1; i <= steps; i++) {
          const a = a0 * (1 - i / steps);
          pts.push({ x: Math.sin(a) * 12.5, z: Math.cos(a) * 12.5, kind: 'gate' });
        }
        pts.push({ x: 0, z: 13.5, kind: 'gate' });
        pts.push({ x: 0, z: 7.5, kind: 'gate' });
      }
    } else if (!pIn && !tIn) {
      // v6.13.7:野外到野外,直线会穿城墙(线段到原点距离<13)时也绕墙外弧线,别直穿。家门口(0,2)目标走回城分支,不进这里。
      const dx = tx - px, dz = tz - pz, len2 = dx * dx + dz * dz;
      let t = len2 > 0 ? Math.max(0, Math.min(1, (-(px * dx + pz * dz)) / len2)) : 0;
      const cx = px + dx * t, cz = pz + dz * t;
      if (Math.hypot(cx, cz) < 13 && Math.hypot(tx, tz) > 13) {
        const a0 = Math.atan2(px, pz), aT = Math.atan2(tx, tz);
        let da = aT - a0;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        const steps = Math.max(1, Math.ceil(Math.abs(da) / 0.55));
        for (let i = 1; i <= steps; i++) {
          const a = a0 + da * (i / steps);
          pts.push({ x: Math.sin(a) * 12.5, z: Math.cos(a) * 12.5, kind: 'gate' });
        }
      }
    }
    pts.push({ x: tx, z: tz, kind: 'final' });
    return pts;
  }
  function currentLeg() {
    while (bot.route.length > 1) {
      const p = bot.route[0];
      if (Math.hypot(p.x - bot.pos.x, p.z - bot.pos.z) <= 1.7) bot.route.shift(); else break;
    }
    return bot.route[0] || bot.target;
  }
  function setTarget(node, why) {
    bot.target = node;
    // v6.13.17 特别版瞬移挖矿:钻石矿直接瞬移到矿点旁(省走路),只对钻石矿、距离>5 格时生效;走路的门、墙、寻路全跳过
    if (node && node.kind === 'gem' && bot.cfg.teleport && Math.hypot(node.x - bot.pos.x, node.z - bot.pos.z) > 5) {
      const g = REFS.game;
      try { if (g && g.hero) { g.hero.x = node.x; g.hero.z = node.z; } } catch (e) {}
      bot.pos.x = node.x; bot.pos.z = node.z;
      bot.route = [];
      bot.mode = 'gather'; bot.modeT = 0;
      log('出发→' + (KIND_CN[node.kind] || node.kind) + '(' + Math.round(node.x) + ',' + Math.round(node.z) + ')' + (why ? ' ' + why : '') + ' 🌀瞬移');
      return;
    }
    bot.route = node ? planRoute(node.x, node.z) : [];
    bot.mode = 'go'; bot.modeT = 0;
    if (node) log('出发→' + (node.kind === 'home' ? '回家' : (KIND_CN[node.kind] || node.kind)) + '(' + Math.round(node.x) + ',' + Math.round(node.z) + ')' + (why ? ' ' + why : ''));
  }
  function homeEta() {
    const d = Math.hypot(bot.pos.x, bot.pos.z);
    const cross = d >= CAMP_R ? 5 : 0;
    return d / 8.64 + cross + 4;
  }
  // v6.13.9 守家开关:默认开(老行为,天黑回营守夜);关掉=抛弃守家模式,夜里也在野外采矿
  function guardOn() { return bot.cfg.guard !== false; }
  // v6.13.4 用户拍板:城堡够强,天黑后 10 秒再回都可以,不用急着赶在天黑前到家
  function homeDeadline(margin) {
    if (!guardOn()) return false; // v6.13.9:守家一关,天黑不回家(血<28 的保命撤退在 decide/gather 里另有判断,不走这里)
    const st = bot.state; if (!st) return false;
    const toDeadline = st.phase === 'day' ? st.left + 10 : st.left - 55; // 夜长 65 秒,天黑后 10 秒=夜里剩 55 秒
    return toDeadline < homeEta() + (margin || 0);
  }
  function goHome(why) {
    if (bot.target && bot.target.kind === 'home' && bot.mode === 'go') return;
    setTarget({ id: null, kind: 'home', x: 0, z: 2, r: 2 }, why || '回家');
  }

  // ---------- 8. 选点:钻石直奔(不限距离),其余就近+价值加分 ----------
  function pickTarget() {
    const st = bot.state; if (!st) return null;
    const now = Date.now();
    const alive = bot.nodes.filter(n => n.alive !== false && !(bot.blacklist.get(n.id) > now));
    if (!alive.length) return null;
    // v6.13.16 矿群加分:钻石矿附近 14 格内每多 1 个活钻石矿减 3 分(最多 12 分),主角贴矿群走、35 矿工同时啃(矿工只在主角 20 格内才采)
    const clusterBonus = n => { let c = 0; for (const m of alive) { if (m !== n && m.kind === 'gem' && Math.hypot(m.x - n.x, m.z - n.z) <= 14) c++; } return Math.min(c, 4) * 3; };
    const food = st.hero.food;
    if (food >= 15) {
      // v6.13.30:宝箱只在开箱开关开时进钻石候选池(开关关时只采钻石矿)
      const gems = alive.filter(n => n.kind === 'gem' || (bot.cfg.crate && n.kind === 'chest'));
      if (gems.length) {
        // v6.10 顺路开箱:宝箱/木箱就在脚边(8 格内)先顺手敲掉,不绕远路;宝箱优先(40% 出武器,木箱 14%)
        if (bot.cfg.crate) {
          const boxes = alive.filter(n => (n.kind === 'chest' || n.kind === 'crate') && Math.hypot(n.x - bot.pos.x, n.z - bot.pos.z) <= 8);
          if (boxes.length) { boxes.sort((a, b) => ((a.kind === 'chest' ? 0 : 1) - (b.kind === 'chest' ? 0 : 1)) || (Math.hypot(a.x - bot.pos.x, a.z - bot.pos.z) - Math.hypot(b.x - bot.pos.x, b.z - bot.pos.z))); return boxes[0]; }
        }
        gems.sort((a, b) => (Math.hypot(a.x - bot.pos.x, a.z - bot.pos.z) - (a.kind === 'gem' ? clusterBonus(a) : 0)) - (Math.hypot(b.x - bot.pos.x, b.z - bot.pos.z) - (b.kind === 'gem' ? clusterBonus(b) : 0)));
        return gems[0];
      }
    }
    let pool = alive;
    if (!bot.cfg.crate) pool = pool.filter(n => n.kind !== 'chest' && n.kind !== 'crate'); // v6.13.30:开箱关时通用池也不碰宝箱/木箱
    if (food < 15) { const palms = alive.filter(n => n.kind === 'palm'); if (palms.length) pool = palms; }
    const BONUS = { gem: 16, chest: 16, gold: 7, crate: 3, tree: 0, rock: 0, palm: 0 };
    let best = null, bestScore = 1e9;
    for (const n of pool) {
      const score = Math.hypot(n.x - bot.pos.x, n.z - bot.pos.z) - (BONUS[n.kind] || 0) - (n.kind === 'gem' ? clusterBonus(n) : 0);
      if (score < bestScore) { bestScore = score; best = n; }
    }
    return best;
  }
  function decide() {
    const st = bot.state; if (!st || !bot.running) return;
    if (bot.mode === 'go' || bot.mode === 'gather' || bot.mode === 'home' || bot.mode === 'sweep' || bot.mode === 'post') {
      const t = bot.target;
      if (bot.mode === 'go' && t && t.kind !== 'home' && t.id != null && !nodeAlive(t)) { bot.target = null; bot.mode = 'idle'; }
      else return;
    }
    const needHome = homeDeadline(2) || st.hero.hp < 28;
    if (needHome) { goHome(st.phase === 'night' ? '天黑回家' : '提前回家'); return; }
    if (Math.hypot(bot.pos.x, bot.pos.z) < CAMP_R && (st.phase === 'day' || !guardOn())) { // v6.13.9:守家关时夜里在营地也走这支——钻石采空就等天亮切图,别出门砍树错过天亮切图窗口
      if (!guardOn()) {
        // v6.13.9 守家关:路过营地只做一次轻家务(不修墙),不进 home 模式;血<45 在营地等回血再出门;钻石采空就在营地等 cycleStep 切图,不出去砍树挖石;有钻石就直接出门(夜里也采)
        if (!bot.homeStay) { bot.homeStay = true; homeChores(true); }
        if (st.hero.hp < 45) { bot.mode = 'idle'; bot.modeT = 0; return; }
        if (bot.cfg.cycle && !bot.nodes.some(n => (n.kind === 'gem' || (bot.cfg.crate && n.kind === 'chest')) && n.alive !== false && !(bot.blacklist.get(n.id) > Date.now()))) { bot.mode = 'idle'; bot.modeT = 0; return; }
      } else {
        // 在营地:家务还没干完先干家务;干完必须放行出门(v6.7.1 修复:旧写法无条件回家务,主角白天被困家里)
        if (!bot.homeStay) { bot.mode = 'home'; bot.modeT = 0; homeChores(); return; }
        if (bot.cfg.cycle && !bot.nodes.some(n => (n.kind === 'gem' || (bot.cfg.crate && n.kind === 'chest')) && n.alive !== false && !(bot.blacklist.get(n.id) > Date.now()))) { bot.mode = 'home'; bot.modeT = 0; return; } // 本图钻石采空:在家等 cycleStep 切图,不出去砍树挖石
      }
    }
    // v6.7 切图循环:本图钻石矿采空了就回营切图(而不是去砍树挖石头耗时间)
    if (bot.cfg.cycle && (st.phase === 'day' || !guardOn()) && Math.hypot(bot.pos.x, bot.pos.z) >= CAMP_R) { // v6.13.9:守家关时夜里钻石采空也回营等天亮切图,别在野外砍树耗到天亮
      const gemAlive = bot.nodes.some(n => (n.kind === 'gem' || (bot.cfg.crate && n.kind === 'chest')) && n.alive !== false && !(bot.blacklist.get(n.id) > Date.now()));
      if (!gemAlive) { goHome('切图循环:本图钻石采完,回营切图'); return; }
    }
    const t = pickTarget();
    if (t) setTarget(t); else goHome('附近没资源了,回家等刷新');
  }
  // v6.13.8 强制出门挖矿(看门狗/大怪熔断用):直接选最近钻石矿出发,不走 decide()——decide() 在营地见 homeStay false 会把主角按回 home 干家务,家务 busy 时出不了门,这是 v6.13.7 实测站了两个白天才出门的根因。只在营地、非据点运行时可用;v6.13.9:守家关时夜里也能叫出门(守家开时仍只白天)。
  function forceGoMine(reason) {
    const st = bot.state; if (!st || !bot.running) return false;
    if (bot.mode === 'post' || bot.postRt.phase !== 'idle') return false;
    if (Math.hypot(bot.pos.x, bot.pos.z) >= CAMP_R) return false;
    if (guardOn() && (st.phase !== 'day' || st.left <= 20)) return false;
    const t = pickTarget();
    if (!t) return false;
    bot.homeStay = true; // 家务早干完了,直接出门,别再回 home
    bot.mode = 'idle'; bot.modeT = 0;
    log('⛏ 强制出门挖矿(' + reason + ')');
    setTarget(t, reason);
    return true;
  }

  // ---------- 9. 矿工外派:实时状态优先,DOM 兜底;K 是 toggle 绝不盲按 ----------
  function minersOutDOM() {
    const els = document.querySelectorAll('button, [role="button"], div, span');
    for (const el of els) {
      const t = (el.textContent || '').trim();
      if (/out gathering|Recall miners/i.test(t)) return true;
      if (/miners at home|Send miners/i.test(t)) return false;
    }
    return null;
  }
  function minersOutLive() {
    const g = REFS.game;
    if (g && typeof g.minersOut === 'boolean') return g.minersOut;
    return null;
  }
  async function sendMiners() {
    if (bot.sendingMiners) return;
    const st = bot.state; if (!st) return;
    if (!workers()) return;
    if (st.shelter.lv < 6) return;
    const inCamp = Math.hypot(bot.pos.x, bot.pos.z) < CAMP_R;
    if (!inCamp) return;
    const live = minersOutLive();
    if (live === true) { bot.moKnown = true; return; }
    if (live === null && minersOutDOM() === true) { bot.moKnown = true; return; }
    if (Date.now() - bot.lastKPress < 20000) return;
    bot.sendingMiners = true;
    bot.lastKPress = Date.now();
    try {
      const hud = REFS.hud;
      let triedHud = false;
      if (hud && typeof hud.onMiners === 'function' && live === false) {
        triedHud = true;
        hud.onMiners();
        await sleep(600);
        if (minersOutLive() === true) { bot.moKnown = true; log('✅ 已派 ' + workers() + ' 个矿工出去全图挖矿(实时确认)'); return; }
        log('onMiners 调用后状态未变,20秒后再试(不补按 K,防误拨关)');
        return;
      }
      if (!triedHud) { // 没抓到 hud:按 K,按完用实时状态/DOM 确认(绝不盲按连拨)
        tapKey('Escape'); await sleep(300);
        tapKey('k');
        for (let i = 0; i < 6; i++) {
          await sleep(1000);
          if (minersOutLive() === true) { bot.moKnown = true; log('✅ 已派 ' + workers() + ' 个矿工出去全图挖矿(实时确认)'); return; }
          if (live === null && minersOutDOM() === true) { bot.moKnown = true; log('✅ 已派 ' + workers() + ' 个矿工出去全图挖矿(界面确认)'); return; }
        }
        bot.moKnown = false;
        log('派矿工未确认成功,20秒后再试');
      }
    } finally { bot.sendingMiners = false; }
  }

  // ---------- 10. 家务:游戏方法直调优先,按键/点面板回退;只在 home 执行 ----------
  function econ(fn) { if (!fn) return false; try { fn(); return true; } catch (e) { return false; } } // 成功=没抛错(游戏方法多无返回值),效果靠调用后读实时状态验证
  async function repairWall() {
    if (bot.repairing) return; // v6.12.7(Neon 审查):防重入,紧急修墙与家务修墙不叠跑
    const st = bot.state; if (!st || !st.shelter.lv) return;
    const g = REFS.game;
    const max = (bot.live && g && g.shelter && g.shelter.max) || st.shelter.max || 0;
    let hp = st.shelter.hp;
    if (max && hp >= max) return;
    bot.repairing = true;
    try {
      log('修墙:当前 ' + Math.round(hp) + (max ? '/' + max : ''));
      for (let i = 0; i < 15; i++) {
        const cur = bot.state; if (!cur) break;
        const cmax = (bot.live && REFS.game && REFS.game.shelter && REFS.game.shelter.max) || cur.shelter.max || 0;
        if (cmax && cur.shelter.hp >= cmax) break;
        if (!(cur.inv.wood > 0 || cur.inv.stone > 0)) { log('修墙停:木石见底'); break; }
        if (!(bot.live && REFS.game && econ(() => REFS.game.repair()))) tapKey('r');
        await sleep(1300);
        if (!refreshLive()) await poll();
      }
      if (bot.state) log('修墙后:' + Math.round(bot.state.shelter.hp) + (bot.state.shelter.max ? '/' + bot.state.shelter.max : ''));
    } finally { bot.repairing = false; }
  }
  async function hireUnits() {
    const g = REFS.game;
    // 招兵宝石附加费(按招募等级 floor(recruitLv/5)/人,先扣绑定):v6.12.7 起与升级口径一致可花可交易钻,不再因绑定钻不够整趟停招(免得老家冲级把绑定钻花光后招兵停摆、矿工战士补不上)
    // 矿工:目标 20
    let guard = 0;
    while (workers() < 20 && guard++ < 22) {
      const cur = bot.state; if (!cur || !(cur.inv.gold >= 15)) break;
      const before = workers();
      if (!(bot.live && g && econ(() => g.hire('worker')))) {
        if (!clickRecruit('worker')) break;
      }
      await sleep(700);
      if (!refreshLive()) await poll();
      if (workers() <= before) {
        const key = 'b' + (bot.state ? bot.state.barracks : 0) + 's' + (bot.state ? bot.state.shelter.lv : 0);
        if (bot.fullBarracksKey !== key) { bot.fullBarracksKey = key; log('招矿工没涨人:军营可能满员'); }
        break;
      }
    }
    if (workers() > 0) log('矿工 ' + workers() + '/20');
    // 战士:弩手优先(兵营≥2),目标 4;金币要留矿工钱
    guard = 0;
    while (soldiers() < 8 && guard++ < 9) {
      const cur = bot.state; if (!cur) break;
      const bk = cur.barracks || 0;
      const unit = bk >= 2 ? 'archer' : (bk >= 3 ? 'sword' : null);
      if (!unit) break;
      const cost = unit === 'archer' ? 32 : 20;
      if (!(cur.inv.gold >= cost + (workers() < 20 ? 15 : 0))) break;
      const before = soldiers();
      if (!(bot.live && g && econ(() => g.hire(unit)))) {
        if (!clickRecruit(unit)) break;
      }
      await sleep(700);
      if (!refreshLive()) await poll();
      if (soldiers() <= before) break;
      log('战士 ' + soldiers() + '/8(' + (unit === 'archer' ? '弩手' : '弯刀兵') + ')');
    }
  }
  function clickRecruit(unit) {
    const label = unit === 'worker' ? /采矿工|矿工|Worker/i : (unit === 'archer' ? /弩手|Archer/i : /弯刀|战士|士兵|Sword/i);
    const btns = document.querySelectorAll('button, [role="button"]');
    for (const b of btns) {
      if (!label.test(b.textContent || '')) continue;
      let row = b;
      for (let i = 0; i < 4 && row; i++) {
        const rb = Array.from(row.querySelectorAll('button')).find(x => /招募|雇佣|训练|Hire|Recruit|\+/.test(x.textContent || ''));
        if (rb) { rb.click(); return true; }
        row = row.parentElement;
      }
      b.click(); return true;
    }
    // 军营面板可能没开:点军营建筑/按钮再试一次
    const open = Array.from(document.querySelectorAll('button, [role="button"], div, span')).find(el => /军营|兵营|Barracks/i.test(el.textContent || '') && (el.textContent || '').length < 30);
    if (open) { open.click(); }
    return false;
  }
  async function upgradeBarracks() {
    const g = REFS.game;
    const before = bot.state ? bot.state.barracks : 0;
    const next = before + 1;
    // v6.12.5:军营升级有老家等级门槛(2 级要老家 2、3 级要 4、之后 (级-1)*3,如 21 级要老家 60)和钻石成本(4 级起 2*(级-3) 颗);老代码不查不报,升不动也一声不吭,绑定钻不够时还会烧可交易钻触发看门狗。先查门槛和绑定钻,够了才升,不够报原因。
    const homeNeed = next <= 1 ? 0 : next === 2 ? 2 : next === 3 ? 4 : (next - 1) * 3;
    if (bot.state && bot.state.shelter.lv < homeNeed) {
      if (Date.now() - (bot.lastBarracksGateLog || 0) > 600000) { bot.lastBarracksGateLog = Date.now(); log('🏯 军营下一级(' + next + ' 级)要老家 ' + homeNeed + ' 级,现 ' + bot.state.shelter.lv + ' 级,暂不能升'); }
      return;
    }
    const gemCost = next >= 4 ? 2 * (next - 3) : 0;
    // v6.12.6:用户拍板升级可花可交易钻冲级,军营钻成本小,一并放开,不再用绑定钻守卫拦;材料/钻不够游戏自己拒绝。
    if (bot.live && g && econ(() => g.upgradeBarracks())) {
      await sleep(700); refreshLive();
      if (bot.state && bot.state.barracks > before) { bot.fullBarracksKey = null; log('✅ 军营升级→' + bot.state.barracks + ' 级' + (gemCost ? '(花 ' + gemCost + ' 钻)' : '')); return; }
    }
    const btns = document.querySelectorAll('button, [role="button"]');
    for (const b of btns) {
      const t = b.textContent || '';
      if (/军营|兵营|Barracks/i.test(t) && /升级|Upgrade/i.test(t)) {
        b.click(); await sleep(700); if (!refreshLive()) await poll();
        if (bot.state && bot.state.barracks > before) { bot.fullBarracksKey = null; log('✅ 军营升级→' + bot.state.barracks + ' 级' + (gemCost ? '(花 ' + gemCost + ' 钻)' : '')); }
        return;
      }
    }
    if (Date.now() - (bot.lastBarracksFailLog || 0) > 600000) { bot.lastBarracksFailLog = Date.now(); log('🏯 军营升级没成(多半木/石/金/钻不够),攒够再升'); }
  }
  // 绑定钻读取(v6.6.1):绑定钻不能在市场卖(游戏 sell 校验实证),花它不亏可交易钻;只在实时模式读得到,读不到返回 null
  function boundGems() {
    const g = REFS.game;
    if (bot.live && g && typeof g.gemBound === 'number' && isFinite(g.gemBound)) return Math.max(0, Math.floor(g.gemBound));
    return null;
  }
  async function upgradeShelterWeapon() {
    const g = REFS.game;
    const st = bot.state; if (!st) return;
    // 老家:连升(冲级优先,方法/按键后读实时等级验证);面板开关关了就跳过
    // v6.12.6:用户拍板老家可花可交易钻冲级解锁新地图,去掉绑定钻守卫;绑定钻不够时直接花可交易钻,材料/钻不够游戏自己拒绝,下面报原因。
    if (bot.cfg.build) for (let i = 0; i < 3; i++) {
      const cur = bot.state; if (!cur) break;
      let gemCost = 0;
      if (bot.live && g) { try { const nl = g.nextLevel; if (nl && nl.cost) gemCost = nl.cost.gem || 0; } catch (e) {} }
      const lvB = cur.shelter.lv;
      if (!(bot.live && g && econ(() => g.build()))) tapKey('b');
      await sleep(600);
      if (!refreshLive()) await poll();
      if (bot.state && bot.state.shelter.lv > lvB) log('✅ 老家升级→' + bot.state.shelter.lv + ' 级' + (gemCost ? '(花 ' + gemCost + ' 钻)' : ''));
      else {
        // v6.12.5:升不动报原因,别一声不吭让用户以为自动升级坏了;v6.12.8 带上成本与现有材料,看清卡在哪样
        if (Date.now() - (bot.lastBuildFailLog || 0) > 600000) {
          bot.lastBuildFailLog = Date.now();
          let detail = '';
          try {
            const cost = (bot.live && g && g.nextLevel && g.nextLevel.cost) || null;
            const inv = (bot.state && bot.state.inv) || {};
            if (cost) detail = ' 需木' + (cost.wood || 0) + '/石' + (cost.stone || 0) + '/金' + (cost.gold || 0) + '/钻' + (cost.gem || 0) + ',现有木' + Math.floor(inv.wood || 0) + '/石' + Math.floor(inv.stone || 0) + '/金' + Math.floor(inv.gold || 0) + '/钻' + Math.floor(inv.gem || 0);
          } catch (e) {}
          log('🏠 老家升级没成(多半材料不够),攒够再升' + detail);
        }
        break;
      }
    }
    // 武器(v6.12.6 起默认开,用户拍板自动锻造;面板可关)
    // v6.12.5:锻造有老家等级门槛(第 e 把要老家 e-1 级,35 把后每把 +3 级)和钻石成本(第 8 把起 floor((e-4)*1.5) 颗),查门槛+连锻 3 次+报原因;v6.12.6 钻石守卫放开,可花可交易钻(成本小,免得老家把绑定钻花光后武器被卡住)。
    if (bot.cfg.forge) for (let i = 0; i < 3; i++) {
      const cur = bot.state; if (!cur) break;
      const next = (cur.hero.w || 0) + 1; // 下一把武器的序号(游戏内部编号,显示为第 next+1 把)
      const homeNeed = next <= 35 ? Math.max(0, next - 1) : 35 + (next - 35) * 3;
      if (cur.shelter.lv < homeNeed) {
        if (Date.now() - (bot.lastForgeGateLog || 0) > 600000) { bot.lastForgeGateLog = Date.now(); log('🔨 下一把武器(第 ' + (next + 1) + ' 把)要老家 ' + homeNeed + ' 级,现 ' + cur.shelter.lv + ' 级,暂不能锻造'); }
        break;
      }
      const gemCost = next < 8 ? 0 : next <= 35 ? Math.max(1, Math.floor((next - 4) * 1.5)) : 46 + 2 * (next - 35);
      // v6.12.6:钻石守卫放开,可花可交易钻锻造(成本小);金/石/钻不够游戏自己拒绝,下面报原因。
      const wB = cur.hero.w;
      if (!(bot.live && g && econ(() => g.forge()))) tapKey('f');
      await sleep(600);
      if (!refreshLive()) await poll();
      if (bot.state && bot.state.hero.w > wB) log('✅ 武器升级→第 ' + (bot.state.hero.w + 1) + ' 把' + (gemCost ? '(花 ' + gemCost + ' 钻)' : ''));
      else {
        if (Date.now() - (bot.lastForgeFailLog || 0) > 600000) { bot.lastForgeFailLog = Date.now(); log('🔨 武器锻造没成(多半金/石/钻不够),攒够再锻'); }
        break;
      }
    }
  }
  async function homeChores(light) {
    if (bot.busy || !bot.running) return;
    // v6.12.7(Neon 审查):卖钻/圣物巡检跑着时家务延后,防巡检挂单与家务升级并发打架(旧看门狗误杀的并发根源);3 秒后重试,巡检有超时不会无限占
    if ((bot.mktRt && bot.mktRt.busy) || (bot.relicRt && bot.relicRt.busy)) { setTimeout(() => { if (bot.running) homeChores(light); }, 3000); return; }
    bot.busy = true;
    const gemBefore = bot.state && bot.state.inv ? bot.state.inv.gem : null;
    const boundBefore = boundGems();
    const tradableBefore = (gemBefore !== null && boundBefore !== null) ? gemBefore - boundBefore : null;
    try {
      releaseAll();
      if (bot.cfg.repair && !light) await repairWall(); // v6.13.9:轻家务(守家关时路过营地)不修墙,修墙是守家的一部分
      if (bot.cfg.hire) await hireUnits();
      if (bot.cfg.miners) await sendMiners();
      const key = 'b' + (bot.state ? bot.state.barracks : 0) + 's' + (bot.state ? bot.state.shelter.lv : 0);
      if (bot.cfg.hire && bot.fullBarracksKey === key && workers() < 20) await upgradeBarracks();
      await upgradeShelterWeapon();
      if (bot.cfg.repair && !light) await repairWall();
      log('家务干完一趟');
    } catch (e) { log('家务出错:' + e.message); }
    bot.busy = false;
    // v6.6 钻石看门狗(v6.6.1 改盯可交易钻;v6.12.5 改只报警不关开关,见下):家务期间可交易钻账面变少就报警留痕;只花绑定钻不报警
    const boundAfter = boundGems();
    const tradableAfter = (bot.state && bot.state.inv && boundAfter !== null) ? bot.state.inv.gem - boundAfter : null;
    const tradableLost = (tradableBefore !== null && tradableAfter !== null) ? tradableBefore - tradableAfter
      : (gemBefore !== null && bot.state && bot.state.inv ? gemBefore - bot.state.inv.gem : 0);
    if (tradableLost > 0) {
      // v6.12.5:看门狗改只记录不关开关(老逻辑误触发把升老家/升武器关掉,是自动升级有时不生效的主因);v6.12.6 用户拍板升级可花可交易钻冲级,家务期间可交易钻减少多半是升级花钻,中性记录留痕即可。
      log('家务期间可交易钻石减少 ' + tradableLost + ' 颗(升级花钻/挂单占用/绑定钻同步延迟)');
    }
  }

  // ---------- 10.5 大怪全自动·残血狙击(v6.11:Gemini Neon 方案+源码核实:1-10 级全打,按实测 DPS 定阈值狙击残血,不再见怪就进;世界首领仍立刻进场打满) ----------
  bot.bossRt = { lastScan: 0, lastFightAt: 0, lastRefresh: 0, lastWbPoll: 0, scanBusy: false, failIds: new Map(), tries: new Map(), wasArena: false, dealt: 0, lastPopupScan: 0, resultSeenAt: 0, sectorIdx: 0, lastBossCount: -1, lastSkipLog: 0, fightBusy: false, sweepBusy: false, lastSweep: 0, wbPollBusy: false, wbInfo: null, lastWbZeroLog: 0, hpHist: new Map(), dps: 3960, cutRetry: null, currentBossId: null, currentBossLv: 0, lastFightDealt: 0, lastResult: null, retreated: false, gotGemTotal: 0, gotKillCount: 0 };
  function worldRef() { const w = REFS.world; return (w && typeof w.onBossFight === 'function') ? w : null; }
  function maybeBossScan() {
    const rt = bot.bossRt, now = Date.now();
    if (rt.scanBusy || now - rt.lastScan < 3000) return;
    rt.lastScan = now; rt.scanBusy = true;
    bossScan().catch(() => {}).finally(() => { rt.scanBusy = false; });
  }
  // 全图分片快扫(v6.4,v6.5.1 调参;v6.12.3 白天 200ms→100ms/扇区;v6.13.25 四扇区并行):大怪要抢,慢了就没了
  function bossSweep() {
    const w = worldRef(), rt = bot.bossRt;
    if (!w || rt.sweepBusy) return;
    const now = Date.now();
    const gap = (bot.state && bot.state.phase === 'day') ? 100 : 2000;
    if (now - rt.lastSweep < gap) return;
    // v6.12.7(Neon 审查):不可能进场时跳过扫描请求(进场中/战后 1 秒冷却/黄昏剩<1.5 秒),不增加发现延迟;条件一解除下一 tick 立刻扫
    if (rt.fightBusy || now - rt.lastFightAt < 1000 || (bot.state && bot.state.phase === 'day' && bot.state.left < 1.5)) return;
    // v6.12.7(Neon 审查):拉黑/次数 Map 定期清过期,防 24 小时长跑膨胀(判定处本就忽略过期,这里只回收内存)
    if (now - (rt.lastMapClean || 0) > 600000) {
      rt.lastMapClean = now;
      for (const [id, t] of rt.failIds) if (now - t > 300000) rt.failIds.delete(id);
      for (const [id, v] of rt.tries) if (!v || now - v.t > 1800000) rt.tries.delete(id);
    }
    rt.lastSweep = now;
    if (!(w.net && typeof w.net.worldArea === 'function' && typeof w.merge === 'function')) {
      if (typeof w.refresh === 'function') { rt.sweepBusy = true; withTimeout(w.refresh(), 8000).catch(() => {}).finally(() => { rt.sweepBusy = false; }); }
      return;
    }
    rt.sweepBusy = true;
    const SECTORS = [[30, 30], [90, 30], [30, 90], [90, 90]];
    // v6.13.25 四扇区并行拉(用户令:找到怪和打之间尽量不要有任何间隔)。原先每轮只拉一个扇区,全图一圈要 4 次请求(约 0.4–0.8 秒);并行后一圈只要一次往返,发现延迟降到一次请求的时间。某扇区失败(限流/超时)只影响该扇区,allSettled 保证其余扇区照常处理、下轮重拉
    Promise.allSettled(SECTORS.map(sec => withTimeout(w.net.worldArea(sec[0], sec[1], 40), 5000))).then(results => {
      try {
        let freshBosses = [];
        for (const r of results) {
          if (r.status !== 'fulfilled' || !r.value) continue;
          try { w.merge(r.value); } catch (e) {}
          if (Array.isArray(r.value.bosses)) freshBosses = freshBosses.concat(r.value.bosses);
        }
        trackBossHp(freshBosses); // v6.11:只用本轮刚拉回的扇区数据记血量(合图后的全表含 stale 扇区,会把没刷新误判成停手)
        const all = (w.data && Array.isArray(w.data.bosses)) ? w.data.bosses.filter(b => b && b.hp > 0) : [];
        const aliveIds = new Set(all.map(b => b.id));
        for (const id of [...rt.hpHist.keys()]) { if (!aliveIds.has(id)) rt.hpHist.delete(id); } // 死了的怪清掉血量记录
        if (all.length !== rt.lastBossCount) {
          rt.lastBossCount = all.length;
          if (all.length) log('👹 大地图现有大怪 ' + all.length + ' 只(' + all.map(b => 'Lv' + b.lv).join('/') + ')');
        }
        if (bot.cfg.boss && bot.live && !bot.busy) instantBossCheck(); // v6.12.3:发现就进——扇区数据一回来立刻跑狙击判定,不等下一 tick(省最多 100ms)
      } catch (e) {}
    }).catch(() => {}).finally(() => { rt.sweepBusy = false; });
  }
  // ---------- 10.5b 残血狙击(v6.11):血量追踪 + DPS 自校准 + 狙击判定 ----------
  // DPS 初值 3960:Lv8 实测一场打 356493 伤害(按 90 秒计);每场打完用 dealt/sec 实测重算,阈值跟着 DPS 走,不写死
  function trackBossHp(fresh) {
    const rt = bot.bossRt, now = Date.now();
    if (!Array.isArray(fresh)) return;
    for (const b of fresh) {
      if (!b || !b.id || !(b.hp > 0)) continue;
      const prev = rt.hpHist.get(b.id);
      if (!prev) { rt.hpHist.set(b.id, { hp: b.hp, ts: now, still: 0, drop: 0 }); continue; }
      const dt = Math.max(0.1, (now - prev.ts) / 1000);
      if (b.hp === prev.hp) { prev.still++; prev.drop = 0; } // 血量没变:停手计数+1,掉血速率清零
      else if (b.hp < prev.hp) { const r = (prev.hp - b.hp) / dt; prev.drop = prev.drop > 0 ? prev.drop * 0.5 + r * 0.5 : r; prev.still = 0; }
      else { prev.still = 0; prev.drop = 0; } // 血量涨了(刷新/换怪),速率清零
      prev.hp = b.hp; prev.ts = now;
    }
  }
  // 狙击判定:输入当前大怪列表,返回 {b, why, killSec} 或 null。v6.13.24:用户令,所有怪直接上、找最高级的打(等级优先,同级按预计击杀耗时最短);血量上限取消(原血>10 万不进,10 倍伤害下高血怪也能打)。Lv<5 已在循环顶部跳过(v6.13.23)
  function snipeEval(bosses) {
    const rt = bot.bossRt, now = Date.now(), dps = rt.dps || 3960;
    let best = null;
    for (const b of bosses) {
      if (!b || !(b.hp > 0)) continue;
      if ((b.lv || 0) < 5) continue; // v6.13.23:用户令,不打 5 级以下大怪(只打 Lv5+)
      const f = rt.failIds.get(b.id); if (f && now - f <= 300000) continue;
      const tr = rt.tries.get(b.id); if (tr && tr.n >= 3 && now - tr.t <= 1800000) continue;
      const h = rt.hpHist.get(b.id);
      if (!h || now - h.ts > 3000) continue; // 没新鲜血量读数不进(读数过期可能是死了或已不在)
      const killSec = b.hp / dps, ratio = b.max > 0 ? b.hp / b.max : 1;
      let why = '';
      if (b.hp >= 12000 && b.hp <= 48000) why = '黄金狙击';
      else if (b.hp >= 1 && b.hp < 12000) why = '补刀';
      else why = '次选'; // v6.13.24:血量上限取消(原血>10 万不进的 else continue 删掉),高血怪也打
      if (!best || (b.lv || 0) > (best.b.lv || 0) || ((b.lv || 0) === (best.b.lv || 0) && killSec < best.killSec)) best = { b, why, killSec }; // v6.13.24:等级优先(原预计耗时最短优先),同级再按耗时最短
    }
    return best;
  }
  // 结算捕获(v6.11):包一层 HUD 的 arenaResult,拿 killed/gone/sec;算实测 DPS;cut 就安排补刀
  function hookArenaResult() {
    const hud = REFS.hud, rt = bot.bossRt;
    if (!hud || typeof hud.arenaResult !== 'function' || hud.__scbArenaHooked) return;
    hud.__scbArenaHooked = true;
    const orig = hud.arenaResult.bind(hud);
    hud.arenaResult = function (e) {
      try {
        // v6.13.27 秒杀诊断(用户 2026-12-14 令):拿服务器回包的 e.dmg(服务器认的伤害),和客户端报的 dealt 对比算认的比例——认的/报的 ≈1/倍数 就实锤服务器按存档阵容算伤害上限,倍数再高也没用
        // v6.13.28:记 e.got(服务器回包的实际奖励,got.gem=钻、got.gold=金;报错时 got={});源码:bossEnd 回包 spread 进 arenaResult,结算弹窗按 got 的 inv 键渲染奖励
        const r = { killed: !!e.killed, gone: !!e.gone, err: !!e.err, reason: e.reason || '', sec: (typeof e.sec === 'number' ? e.sec : null), lv: e.lv, world: !!e.world, at: Date.now(), bossId: rt.currentBossId, dmgCredited: (typeof e.dmg === 'number' ? e.dmg : null), dealt: Math.round(rt.lastFightDealt || 0), gotGem: (e.got && typeof e.got.gem === 'number' ? e.got.gem : null), gotGold: (e.got && typeof e.got.gold === 'number' ? e.got.gold : null) };
        rt.lastResult = r;
        if (r.sec && r.sec > 0 && rt.lastFightDealt > 0) {
          const m = Math.round(rt.lastFightDealt / r.sec);
          if (m > 0) {
            // v6.13.27:rt.dps 上限 20000→500000(10 倍下真实 DPS 约 20–30 万,旧帽让"预计几秒打完"和狙击排序全算错)
            rt.dps = Math.max(1000, Math.min(500000, Math.round(rt.dps * 0.7 + m * 0.3)));
            let s = '📏 大怪战结算:本场伤害 ' + Math.round(rt.lastFightDealt) + ',用时 ' + r.sec + 's,实测有效 DPS 约 ' + m + '/秒(狙击阈值已按 DPS ' + rt.dps + ' 重算)';
            if (typeof r.dmgCredited === 'number') s += ',服务器认 ' + Math.round(r.dmgCredited) + '(认的 ' + Math.round(r.dmgCredited / rt.lastFightDealt * 100) + '%)';
            log(s);
          }
        } else if (typeof r.dmgCredited === 'number' && rt.lastFightDealt > 0) {
          // 没拿到 sec 也记一笔认的比例(只读诊断)
          log('📏 大怪战结算:本场伤害 ' + Math.round(rt.lastFightDealt) + ',服务器认 ' + Math.round(r.dmgCredited) + '(认的 ' + Math.round(r.dmgCredited / rt.lastFightDealt * 100) + '%)');
        }
        // cut:本地杀了(reason=kill)但服务器没认(!killed),且不是被抢(!gone)也不是网络错(!err) → 怪还剩一丝血,马上补刀(最多 2 次)
        if (!r.world && r.reason === 'kill' && !r.killed && !r.gone && !r.err && rt.currentBossId) {
          const prev = rt.cutRetry && rt.cutRetry.id === rt.currentBossId ? rt.cutRetry.n : 0;
          if (prev < 2) {
            rt.cutRetry = { id: rt.currentBossId, lv: r.lv, n: prev + 1, at: Date.now() };
            log('✂️ 服务器只认了一部分伤害(cut),怪还剩一丝血,马上对同一只补刀(第 ' + (prev + 1) + ' 次)');
          }
        }
        if (!r.world) {
          if (r.killed) {
            log('👑 大怪击杀成功!(Lv' + (r.lv || '?') + ')');
            // v6.13.28:奖励定量——没给钻也写 +0,区分"杀了没给"和"没杀";累计本次启动击杀奖励钻
            if (typeof r.gotGem === 'number' || typeof r.gotGold === 'number') {
              rt.gotKillCount++; rt.gotGemTotal += (r.gotGem || 0);
              log('💎 大怪奖励:Lv' + (r.lv || '?') + ' 钻 +' + (r.gotGem || 0) + '(金 +' + (r.gotGold || 0) + '),本次累计击杀奖励钻 +' + rt.gotGemTotal + '(共 ' + rt.gotKillCount + ' 只)');
            } else log('💎 大怪奖励:Lv' + (r.lv || '?') + ' 未拿到 got(回包没给奖励字段)');
          }
          else if (r.gone) log('💨 大怪被别人先打死了(gone),只拿到金币' + (typeof r.gotGold === 'number' ? ' +' + r.gotGold : ''));
        }
      } catch (err) {}
      rt.currentBossId = null;
      return orig(e);
    };
  }
  // 进场开打(普通大怪,狙击):记次数→直调 bossStart 开竞技场→2 秒后验有没有真进场(v6.12.3:原 5 秒),没进成拉黑 5 分钟
  async function tryEnterBoss(b, why) {
    const w = worldRef(), rt = bot.bossRt;
    if (!w || rt.fightBusy) return;
    if (bot.state && bot.state.phase === 'day' && bot.state.left < 1.5) return; // v6.13.6:黄昏守卫 3 秒→1.5 秒(普通大怪)
    rt.fightBusy = true;
    rt.currentBossId = b.id; rt.currentBossLv = b.lv || 0; rt.fightStartAt = Date.now(); rt.retreated = false;
    try {
      const prev = rt.tries.get(b.id);
      rt.tries.set(b.id, { n: (prev && Date.now() - prev.t <= 1800000 ? prev.n : 0) + 1, t: Date.now() });
      log('👹 狙击 Lv' + b.lv + ' 大怪(血 ' + Math.ceil(b.hp) + '/' + Math.ceil(b.max) + ',' + (why || '进场') + ',预计 ' + Math.ceil(b.hp / (rt.dps || 3960)) + ' 秒打完),立刻进场!');
      const g = REFS.game;
      if (w.net && typeof w.net.bossStart === 'function' && g && typeof g.startArena === 'function') {
        // v6.13.24 直调 bossStart(用户令:跳过进场前存档,省约半秒到 1 秒)。游戏原入口 onBossFight 先 flush 存档再调 bossStart,失败还吞进飘窗;直调省 flush 时间、且拿到服务器拒单原因。服务器可能拿存档阵容算伤害上限,改完看 cut 有没有变多
        const t = await withTimeout(w.net.bossStart(b.id), 10000);
        const ok = g.startArena({ fightId: t.fight.id, bossId: t.boss.id, lv: t.boss.lv, hp: t.boss.hp, max: t.boss.max, atk: t.boss.atk, sec: t.fight.sec, world: !!t.boss.world });
        if (!ok) throw new Error('arena-not-started');
      } else {
        await withTimeout(w.onBossFight(b), 10000); // 直调不可用时回退游戏原入口(失败原因只进飘窗,日志记不到)
      }
      rt.lastFightAt = Date.now();
      await sleep(2000); // v6.12.3:进场验证 5 秒→2 秒(竞技场 1 秒内就开,2 秒没开就是没进成);早放 fightBusy,下一只抢得更快
      const g2 = REFS.game;
      if (!g2 || !g2.arena) { rt.failIds.set(b.id, Date.now()); rt.currentBossId = null; log('大怪没进成场(可能被抢/夜里/次数问题),这只先跳过'); }
    } catch (e) { rt.failIds.set(b.id, Date.now()); rt.currentBossId = null; log('大怪进场被拒 Lv' + (b.lv || '?') + ':' + (e && e.status ? e.status + '/' : '') + (e && (e.message || e))); }
    rt.fightBusy = false;
  }
  // 狙击触发(v6.11,每 tick):先处理 cut 补刀,再对当前名单跑狙击判定;不再见新怪就进
  function instantBossCheck() {
    const g = REFS.game, w = worldRef(), rt = bot.bossRt, st = bot.state;
    if (!g || !w || !st || rt.fightBusy) return;
    // cut 补刀优先:结算说怪还剩一丝血,200ms 后对同一只再进一次(不走 3 秒冷却与狙击阈值)
    if (rt.cutRetry) {
      const cr = rt.cutRetry;
      if (Date.now() - cr.at >= 200) {
        rt.cutRetry = null;
        if (st.phase === 'day' && st.left >= 1.5 && !g.arena && !g.down) {
          const b = (w.data && Array.isArray(w.data.bosses)) ? w.data.bosses.find(x => x && x.id === cr.id && x.hp > 0) : null;
          if (b && (b.lv || 0) < 5) log('✂️ 补刀目标 Lv' + b.lv + ' 是 5 级以下大怪,放弃补刀'); // v6.13.23:不打 5 级以下大怪
          else if (b) {
            if (b.hp > 100000) { log('✂️ 补刀目标血量已回升到 ' + Math.ceil(b.hp) + ',放弃补刀'); }
            else { log('✂️ 补刀进场 Lv' + (b.lv || cr.lv || '?') + '(血 ' + Math.ceil(b.hp) + ')'); tryEnterBoss(b, 'cut 补刀'); }
          } else log('✂️ 补刀目标已不在地图上(死了),放弃');
        }
      }
      return;
    }
    const bosses = (w.data && Array.isArray(w.data.bosses)) ? w.data.bosses.filter(b => b && b.hp > 0) : [];
    if (!bosses.length) return;
    if (st.phase !== 'day' || st.left < 1.5 || g.arena || g.down) return; // v6.13.6:黄昏守卫 3 秒→1.5 秒(普通大怪,竞技场内时钟暂停)
    if (Date.now() - rt.lastFightAt < 1000) return; // v6.12.3:战后只缓 1 秒(原 3 秒),抢怪最低延迟
    const hit = snipeEval(bosses);
    if (!hit) return;
    log('🎯 狙击条件命中:' + hit.why);
    tryEnterBoss(hit.b, hit.why + ',预计 ' + hit.killSec.toFixed(1) + ' 秒');
  }
  // 世界首领快查(v6.6):/world/wboss 每 5 秒查一次存活与剩余次数,不再 60 秒一轮错过窗口
  function pollWorldBoss() {
    const w = worldRef(), rt = bot.bossRt;
    if (!w || rt.wbPollBusy) return;
    const now = Date.now();
    // v6.12.7(Neon 审查):今日次数打完后快查降到 30 分钟一次(次数重置后最多晚 30 分钟发现,省掉整天 2 秒一查的无效请求);有次数时仍 2 秒快查抢窗口
    const gap = (rt.wbInfo && rt.wbInfo.left === 0) ? 1800000 : 2000;
    if (now - rt.lastWbPoll < gap) return; // v6.12.3:世界首领快查 5 秒→2 秒,早发现早进场
    rt.lastWbPoll = now;
    if (w.net && typeof w.net.api === 'function') {
      rt.wbPollBusy = true;
      withTimeout(w.net.api('/world/wboss'), 8000).then(res => {
        if (res) {
          rt.wbInfo = { wb: res.wboss || null, left: (typeof res.left === 'number' ? res.left : null) };
          if (res.wboss && res.wboss.state === 'live' && res.left === 0 && Date.now() - rt.lastWbZeroLog > 1800000) {
            rt.lastWbZeroLog = Date.now();
            log('🐉 世界首领存活,但今日次数已打完(每天 8 次),跳过');
          }
        }
      }).catch(() => {}).finally(() => { rt.wbPollBusy = false; });
    } else if (w.data && w.data.wboss && w.data.wboss.state === 'live') {
      rt.wbInfo = { wb: w.data.wboss, left: 1 }; // 没接口时回退:按数据里的存活状态,次数先记 1
    }
  }
  // 世界首领即时优先(v6.6):存活+有次数→立刻进场,优先级压过普通大怪
  function instantWorldBoss() {
    const g = REFS.game, w = worldRef(), rt = bot.bossRt, st = bot.state;
    if (!g || !w || !st || rt.fightBusy) return;
    const wb = (w.data && w.data.wboss && w.data.wboss.state === 'live') ? w.data.wboss : (rt.wbInfo && rt.wbInfo.wb && rt.wbInfo.wb.state === 'live' ? rt.wbInfo.wb : null);
    if (!wb || !(wb.hp > 0)) return;
    const left = rt.wbInfo && typeof rt.wbInfo.left === 'number' ? rt.wbInfo.left : null;
    if (left === null || left <= 0) return; // 次数未知等快查(≤5 秒),次数用完不抢
    if (st.phase !== 'day' || st.left < 3 || g.arena || g.down) return; // v6.12.3:黄昏守卫 8 秒→3 秒
    if (Date.now() - rt.lastFightAt < 1000) return; // v6.12.3:战后只缓 1 秒
    const f = rt.failIds.get('world'); if (f && Date.now() - f <= 300000) return;
    const allies = (st.squad || []).filter(u => u && u.t !== 'worker' && (u.hp == null || u.hp > 0)).length;
    if (st.hero.hp < (st.maxHp || 100) * 0.7 || allies < 1) return;
    tryEnterWorldBoss(wb, left);
  }
  async function tryEnterWorldBoss(wb, left) {
    const w = worldRef(), rt = bot.bossRt;
    if (!w || rt.fightBusy) return;
    if (bot.state && bot.state.phase === 'day' && bot.state.left < 3) return; // v6.12.3:黄昏守卫 8 秒→3 秒(世界首领)
    rt.fightBusy = true;
    rt.currentBossId = 'world'; rt.currentBossLv = 0; rt.fightStartAt = Date.now(); rt.retreated = false;
    try {
      log('🐉 世界首领存活(血 ' + Math.ceil(wb.hp) + '/' + Math.ceil(wb.max) + '),今日还剩 ' + left + ' 次,立刻进场抢极品矿!');
      const g = REFS.game;
      if (w.net && typeof w.net.bossStart === 'function' && g && typeof g.startArena === 'function') {
        // v6.13.24:同普通大怪,直调 bossStart 跳过进场前存档;世界首领同理(原入口的 hf 时间戳是游戏内提醒用,直调不设,不影响 Bot)
        const t = await withTimeout(w.net.bossStart('world'), 10000);
        const ok = g.startArena({ fightId: t.fight.id, bossId: t.boss.id, lv: t.boss.lv, hp: t.boss.hp, max: t.boss.max, atk: t.boss.atk, sec: t.fight.sec, world: !!t.boss.world });
        if (!ok) throw new Error('arena-not-started');
      } else {
        await withTimeout(w.onBossFight({ id: 'world', lv: 0, hp: wb.hp, max: wb.max }), 10000);
      }
      rt.lastFightAt = Date.now();
      await sleep(2000); // v6.12.3:进场验证 5 秒→2 秒
      const g2 = REFS.game;
      if (!g2 || !g2.arena) { rt.failIds.set('world', Date.now()); rt.currentBossId = null; log('世界首领没进成场,5 分钟后再试'); }
    } catch (e) { rt.failIds.set('world', Date.now()); rt.currentBossId = null; log('世界首领进场被拒:' + (e && e.status ? e.status + '/' : '') + (e && (e.message || e))); }
    rt.fightBusy = false;
  }
  async function bossScan() {
    const g = REFS.game, w = worldRef(), rt = bot.bossRt, st = bot.state;
    if (!g || !w || !st || rt.fightBusy) return;
    const now = Date.now();
    if (st.phase !== 'day' || st.left < 1.5 || g.arena || g.down) return; // v6.13.6:黄昏守卫 3 秒→1.5 秒(普通大怪)
    if (now - rt.lastFightAt < 1000) return; // v6.12.3:战后只缓 1 秒,场上还有怪就接着打下一只
    // v6.12.7(Neon 审查):删掉这里重复的世界首领分支——pollWorldBoss(2 秒快查)+instantWorldBoss+tryEnterWorldBoss 已完全覆盖;旧分支进场后立刻释放 fightBusy、2 秒后才验证,有重复进场窗口。世界首领统一只走 tryEnterWorldBoss(进场锁持有到验证完)。
    const bosses = (w.data && Array.isArray(w.data.bosses)) ? w.data.bosses.filter(b => b && b.hp > 0) : [];
    if (!bosses.length) return;
    const hit = snipeEval(bosses); // v6.11:周期扫描也走狙击判定(instant 每 tick 已抢先,这里是兜底)
    if (!hit) {
      if (now - rt.lastSkipLog > 300000) { rt.lastSkipLog = now; log('大怪共 ' + bosses.length + ' 只,都没到狙击条件,暂不打'); }
      return;
    }
    log('🎯 狙击条件命中:' + hit.why);
    await tryEnterBoss(hit.b, hit.why + ',预计 ' + hit.killSec.toFixed(1) + ' 秒');
  }
  // ---------- 10.6 切图循环(v6.7:切图刷新全图钻石矿;v6.9.1 起只在已解锁的最高两章之间对切;v6.12.0 加规则 1 天亮立刻切、规则 3 天黑前切回最高章;v6.12.1 天亮切图延迟 2 秒) ----------
  bot.cycleRt = { lastTry: 0, lastBadLog: 0, prevPhase: null, dawnAt: 0, dawnPending: false, lastTravelAt: 0, lastCoolLog: 0 };
  function cycleStep() {
    const g = REFS.game, st = bot.state, rt = bot.cycleRt;
    if (!g || !st || g.arena || g.down) return;
    // v6.12.0 天亮检测:每 tick 更新上一阶段(放最前,哪怕后面提前返回也不丢天亮那一刻);v6.12.1 天亮切图延迟 2 秒(用户口径:天亮不要立即切图):天亮后 2–15 秒才算天亮窗口(主角万一刚到家也能补切)
    const isDawn = rt.prevPhase === 'night' && st.phase === 'day';
    rt.prevPhase = st.phase;
    if (isDawn) { rt.dawnAt = Date.now(); rt.dawnPending = true; }
    if (st.phase === 'night') rt.dawnPending = false; // v6.13.11:夜里清待切标志,下个天亮重挂
    if (st.phase !== 'day') return; // 只能白天切
    if (Math.hypot(bot.pos.x, bot.pos.z) >= CAMP_R) {
      // v6.13.13:钻石采空直接切(用户令)——游戏切图要求人在营地(travelOk 含 inCamp),采空后不等走回去,直接把主角瞬移到营地(0,2)再切;没采空不动,等回营再说。瞬移改坐标,服务端是否校验移速不清楚
      const gemAlivePre = bot.nodes.some(n => (n.kind === 'gem' || (bot.cfg.crate && n.kind === 'chest')) && n.alive !== false);
      if (!gemAlivePre && st.phase === 'day' && !g.arena && !g.down) {
        try { g.hero.x = 0; g.hero.z = 2; bot.pos.x = 0; bot.pos.z = 2; } catch (e) {}
        bot.route = []; bot.target = null; bot.mode = 'idle'; bot.modeT = 0;
        log('🗺️ 钻石采空直接切图:野外瞬移回营');
      } else return;
    }
    if (st.hero.hp < (st.maxHp || 100) * 0.5) return; // 血太少先在家养好
    if (Date.now() - rt.lastTry < 1000) return; // v6.13.10:切图被拒 1 秒后重试(原 8 秒节流+70 秒拉黑,用户令删掉拉黑)
    const now = Date.now();
    // v6.12.4:自动获取当前最新地图——直接问游戏 canTravel,不写死章节表。游戏共 16 章(…火山 50 级解锁、峡谷 58、沼泽 67、海岸 76、雨林 86、月漠 96、冰川 107、遗迹 118、神殿 130、王座 141),老表只写到火山,老家升过 58 解锁峡谷后 Bot 还把火山当最高章,人在峡谷时天黑前被切回火山旧地图。canTravel 含老家等级+主线门槛,探到的就是真能去的,解锁新章自动上移。
    // v6.13.17 特别版多图切换:可去章节全列出来按章序轮切(低章矿血薄、破得快;一轮约 10 章、每章 7 矿,回到第一章时矿已复活 200 秒),天亮切图与采空切图都切下一章;开关关掉回退到最高两章对切
    const NAMES = ['沙漠', '草地', '戈壁', '城池', '雪原', '盐湖', '火山', '峡谷', '沼泽', '海岸', '雨林', '月漠', '冰川', '遗迹', '神殿', '王座'];
    const nameOf = i => NAMES[i] || ('第' + (i + 1) + '章');
    let chapters;
    if (typeof g.canTravel === 'function') {
      const travelable = [];
      for (let i = 0; i <= 15; i++) {
        let ok = false;
        try { ok = !!g.canTravel(i); } catch (e) {}
        if (ok) travelable.push(i);
      }
      if (!travelable.length) return;
      chapters = bot.cfg.multiMap ? travelable : travelable.slice(-2);
    } else {
      const UNLOCK = [0, 6, 13, 21, 36, 42, 50, 58, 67, 76, 86, 96, 107, 118, 130, 141];
      const all = UNLOCK.map((u, i) => i).filter(i => st.shelter.lv >= UNLOCK[i]);
      if (!all.length) return;
      chapters = bot.cfg.multiMap ? all : all.slice(-2);
    }
    const best = chapters[chapters.length - 1]; // 收益最大=最高章=最新地图(用户 2026-12-11 口径:做 1 3 最高章)
    const nextCh = () => { const idx = chapters.indexOf(g.ch); if (idx < 0) return best; return chapters[(idx + 1) % chapters.length]; }; // 轮切下一章,到头回第一章
    const gemAlive = bot.nodes.some(n => (n.kind === 'gem' || (bot.cfg.crate && n.kind === 'chest')) && n.alive !== false);
    const inDawnWindow = rt.dawnPending && now - rt.dawnAt >= 1000; // v6.13.11:天亮后 1 秒就切,不限 15 秒窗口——待切标志一直挂着,在营地就 1 秒一试直到切成;夜里清标志
    let target = null, why = '';
    // 规则 3:天黑前切回收益最大(最高章)——白天剩≤25 秒且不在最高章,就切回最高章守夜;天黑前切不拦 left<40(守夜不出去,切完就待在营地);v6.13.9:守家关时停用,不用回最高章守夜
    if (guardOn() && st.left <= 25 && g.ch !== best) { target = best; why = '天黑前切回最高章'; }
    // 规则 1:黑夜转白天立刻切图——天亮时主角已在营地,立刻切轮切的下一张,不管本图还有没有矿
    else if (inDawnWindow) {
      target = nextCh(); why = '天亮切图';
    }
    // 原逻辑:本图钻石采空才切(白天剩太少不折腾,回营+再出门来不及)
    else {
      if (guardOn() && st.left < 40) return; // v6.13.9:守家关时不拦——切完夜里也能接着采,不用等白天剩够 40 秒
      if (gemAlive) return; // 本图还有钻石矿:让 decide 带主角出去扫,扫空回来再切
      target = nextCh(); why = '钻石采空切图';
    }
    if (target == null || target === g.ch) return;
    if (bot.busy && why !== '天亮切图') return; // v6.13.11:家务进行中只许天亮切图,其他切图等家务干完
    // v6.13.20 强制切图间隔 10 秒(用户令:测切图是否造成钻回滚)。上次切成后 10 秒内不切,到点再试;天亮待切标志一直挂着,不会丢窗口
    if (rt.lastTravelAt && now - rt.lastTravelAt < 10000) {
      if (now - rt.lastCoolLog > 5000) { rt.lastCoolLog = now; log('切图冷却中:距上次切图 ' + Math.round((now - rt.lastTravelAt) / 1000) + ' 秒,再等 ' + Math.ceil((10000 - (now - rt.lastTravelAt)) / 1000) + ' 秒'); }
      return;
    }
    rt.lastTry = now;
    const fromCh = g.ch, hud = REFS.hud;
    let ok = false;
    try { ok = !!(hud && typeof hud.onTravel === 'function' && hud.onTravel(target)); } catch (e) {}
    if (ok && REFS.game && REFS.game.ch === target) {
      if (why === '天亮切图') { rt.dawnAt = 0; rt.dawnPending = false; } // 天亮切成了,待切标志清掉
      rt.lastTravelAt = Date.now(); // v6.13.20:记上次切成时间,供 10 秒切图间隔用
      log('🗺️ 切图:' + nameOf(fromCh) + '→' + nameOf(target) + '(' + why + '),新图 7 个钻石矿已刷新');
      bot.blacklist.clear(); // 节点 id 跨图重号,旧黑名单作废
      bot.target = null; bot.mode = 'idle'; bot.modeT = 0;
      sendMiners(); // 切图会把外派重置为关,落地立刻重派(它自己会验营地/冷却)
    } else {
      // v6.13.10:用户令不要拉黑,被拒 1 秒后重试直到成功(节流在 cycleStep 入口的 lastTry 1000ms)。拒绝日志仍 2 分钟节流,防 1 秒一次刷屏;诊断照打(位置/剩余/canTravel/travelOk),下次被拒能定位原因。
      if (now - rt.lastBadLog > 120000) {
        rt.lastBadLog = now;
        let diag = '位置半径 ' + Math.hypot(bot.pos.x, bot.pos.z).toFixed(1) + ' 白天剩 ' + Math.round(st.left) + ' 秒';
        try { if (typeof g.canTravel === 'function') diag += ' canTravel=' + !!g.canTravel(target); } catch (e) {}
        try { if (typeof g.travelOk === 'function') diag += ' travelOk=' + !!g.travelOk(target); } catch (e) {}
        log('切图去' + nameOf(target) + '被游戏拒绝(' + why + ',' + diag + '),1 秒后重试');
      }
    }
  }
  // ---------- 10.6b 自动拿据点(v6.13.0 用户令新增,面板「🏳️据点」开关默认开) ----------
  // 机制(源码核实):每章 6 个据点(k0-5,半径 24-49),按顺序打 cleared[ch];主角进 20 格刷守军(n=min(28,4+t),阶 t=ch*6+k+1,血倍率 1.6*1.24^t、t>24 后放缓,伤倍率 1.09^t),守军拴在据点 14 格内,主角跑出 40 格守军重置满血;打光守军服务器发奖励(金+钻,第 3/6 个给圣物)并推进 cleared。打法:营地出发→切到最低阶未打据点的章节→走到据点中心站桩输出(小弟跟随)→血低/天黑/打太久撤退回营→切回原章节。估算清场太久不打,失败冷却防死循环送死。
  bot.postRt = { phase: 'idle', ch: -1, k: -1, x: 0, z: 0, originCh: -1, startAt: 0, fightAt: 0, lastCheck: 0, lastBlockLog: 0, failUntil: new Map(), guardHp0: 0, clearedBefore: 0, reward: null, tier: 0 };
  const POST_FOE = [[44.7, 10], [43.5, 8.4], [68.6, 9.1], [77.2, 11.3], [114.2, 13], [54.6, 9.1], [125, 12.3], [123.6, 11.8], [93.2, 10.2], [61.6, 7.5], [117.2, 10.4], [125, 11.8], [210, 15], [176, 13.6], [176, 13.6], [183.3, 13.5]]; // 各章守军基础血/伤均值(源码 enemies 表+chapter.foes)
  const POST_CH_NAMES = ['沙漠', '草地', '戈壁', '城池', '雪原', '盐湖', '火山', '峡谷', '沼泽', '海岸', '雨林', '月漠', '冰川', '遗迹', '神殿', '王座'];
  function postTierInfo(ch, k) {
    const t = ch * 6 + k + 1;
    const n = Math.min(28, 4 + t);
    const hpMul = t <= 24 ? 1.6 * Math.pow(1.24, t) : 1.6 * Math.pow(1.24, 24) * Math.pow(1.045, t - 24);
    const foe = POST_FOE[ch] || [100, 12];
    const totalHp = n * foe[0] * hpMul * 1.07; // 精英首领血 x3,约 +7%
    const reward = { gold: Math.round(t <= 24 ? 30 * Math.pow(1.17, t) : 30 * Math.pow(1.17, 24) * Math.pow(1.04, t - 24)), gem: 1 + Math.floor(t / 3) };
    return { t, n, hpMul, totalHp, reward };
  }
  function postCandidate() {
    const g = REFS.game; if (!g || !Array.isArray(g.cleared)) return null;
    let best = null;
    for (let ch = 0; ch < 16; ch++) {
      const k = g.cleared[ch] || 0;
      if (k >= 6) continue;
      let can = ch === g.ch;
      if (!can) { try { can = typeof g.canTravel === 'function' && !!g.canTravel(ch); } catch (e) {} }
      if (!can) continue;
      const info = postTierInfo(ch, k);
      if (!best || info.t < best.info.t) best = { ch, k, info };
    }
    return best;
  }
  function postStep() {
    const g = REFS.game, st = bot.state, rt = bot.postRt;
    if (!g || !st || !bot.live || rt.phase !== 'idle') return;
    if (!bot.cfg.post || g.arena || g.down) return;
    if (bot.mode !== 'home' && bot.mode !== 'idle') return;
    if (Math.hypot(bot.pos.x, bot.pos.z) >= CAMP_R) return; // 只从营地出发(切图也要在营地)
    const now = Date.now();
    if (now - rt.lastCheck < 5000) return;
    rt.lastCheck = now;
    if (st.phase !== 'day') return;
    // 先评估候选并把拦截原因打日志(v6.13.1:旧版出发窗口太窄+被大怪/家务忙碌挡在评估之前,10 分钟一声不吭)
    const cand = postCandidate();
    if (!cand) return;
    if ((rt.failUntil.get(cand.info.t) || 0) > now) return;
    // v6.13.3:据点实测杀速校准(强打实测 49 秒杀 25/28 只,主角弧形攻击打一群远快于大怪单体 DPS,旧估算 754 秒严重偏低);用实测值估算,没实测过才用大怪 DPS
    let measured = 0;
    try { measured = +localStorage.getItem('scb_post_dps') || 0; } catch (e) {}
    const dps = measured > 0 ? Math.max(3000, measured * 0.8) : Math.max(3000, Math.min(24000, (bot.bossRt.dps || 3960) * 0.8));
    const clearSec = cand.info.totalHp / dps;
    // v6.13.2:用户拍板强打一次峡谷据点(阶 43)试试——估算超门槛也出发一次,localStorage 记账防刷新重复强打;其余阶仍守 70 秒门槛
    let forceOnce = false;
    try { forceOnce = cand.info.t === 43 && !localStorage.getItem('scb_post_force43b'); } catch (e) {}
    if (clearSec > 70 && !forceOnce) {
      if (now - rt.lastBlockLog > 600000) { rt.lastBlockLog = now; log('🏳️ 据点:最低未打是' + POST_CH_NAMES[cand.ch] + '第' + (cand.k + 1) + '个(阶' + cand.info.t + ',守军' + cand.info.n + '只总血约' + Math.round(cand.info.totalHp / 1000) + 'k),按现战力估算要打' + Math.round(clearSec) + '秒太久,先不打,等战力涨'); }
      return;
    }
    if (bot.busy || bot.bossRt.fightBusy) return; // 家务/大怪进场中不出发,免得冲突
    if (st.left < 60) return; // 白天剩太少不出发:打一趟约需 60 秒,出发太晚天黑前打不完(强打实测教训);撤退线 left<12 兜底
    if (bot.cycleRt.dawnPending && bot.cycleRt.dawnAt && now - bot.cycleRt.dawnAt < 60000) return; // v6.13.11:天亮待切没切成之前据点也不出发,等切图走完(60 秒还没切成再出发,下次回营再切)
    if (st.hero.hp < (st.maxHp || 100) * 0.85 || st.hero.food < 20) return;
    if (forceOnce) { try { localStorage.setItem('scb_post_force43b', '1'); } catch (e) {} log('🏳️ 强打一次峡谷据点(用户拍板):估算' + Math.round(clearSec) + '秒超门槛也试,血<55%/天黑/杀速不够立刻撤'); }
    startPostRun(cand, clearSec);
  }
  function startPostRun(cand, clearSec) {
    const g = REFS.game, rt = bot.postRt, hud = REFS.hud;
    rt.originCh = g.ch; rt.ch = cand.ch; rt.k = cand.k; rt.tier = cand.info.t; rt.reward = cand.info.reward;
    rt.clearedBefore = g.cleared[cand.ch] || 0;
    if (cand.ch !== g.ch) {
      let ok = false;
      try { ok = !!(hud && typeof hud.onTravel === 'function' && hud.onTravel(cand.ch)); } catch (e) {}
      if (!ok || REFS.game.ch !== cand.ch) { rt.failUntil.set(cand.info.t, Date.now() + 600000); log('🏳️ 据点:切去' + POST_CH_NAMES[cand.ch] + '被游戏拒绝,10 分钟后再试'); return; }
      bot.blacklist.clear(); sendMiners(); // 切图重置外派,落地重派
    }
    const post = (REFS.game.posts || [])[cand.k];
    if (!post) { log('🏳️ 据点:没找到据点坐标,放弃本轮'); return; }
    rt.x = post.x; rt.z = post.z; rt.phase = 'go'; rt.startAt = Date.now(); rt.fightAt = 0; rt.guardHp0 = 0;
    bot.target = { id: null, kind: 'post', x: post.x, z: post.z, r: 4 };
    bot.route = planRoute(post.x, post.z);
    bot.mode = 'post'; bot.modeT = 0;
    log('🏳️ 自动拿据点:' + POST_CH_NAMES[cand.ch] + '第' + (cand.k + 1) + '/6 个(阶' + cand.info.t + ',守军' + cand.info.n + '只,估算' + Math.round(clearSec) + '秒,奖励约金' + cand.info.reward.gold + '+钻' + cand.info.reward.gem + ((cand.k === 2 || cand.k === 5) ? '+圣物' : '') + '),出发');
  }
  function endPostRun(ok, why) {
    const rt = bot.postRt;
    releaseAll();
    // v6.13.3:记录实测杀速供下次估算(守军总血减少量/战斗秒数)
    if (rt.fightAt && rt.guardHp0 > 0) {
      const sec = (Date.now() - rt.fightAt) / 1000;
      const dealt = rt.guardHp0 - (rt.lastGuardHp || 0);
      if (sec > 10 && dealt > 0) {
        const measured = Math.round(dealt / sec);
        try { localStorage.setItem('scb_post_dps', String(measured)); } catch (e) {}
        log('🏳️ 据点实测杀速约 ' + measured + ' 血/秒,已记下供下次估算');
      }
    }
    if (!ok) rt.failUntil.set(rt.tier, Date.now() + 3600000); // 失败冷却 1 小时,防死循环送死
    if (why) log('🏳️ 据点' + (ok ? '完成' : '撤退') + ':' + why);
    rt.phase = 'return'; rt.startAt = Date.now();
    bot.target = { id: null, kind: 'home', x: 0, z: 2, r: 2 };
    bot.route = planRoute(0, 2);
    bot.mode = 'post'; bot.modeT = 0;
  }
  function finishPostReturn() {
    const g = REFS.game, st = bot.state, rt = bot.postRt, hud = REFS.hud;
    rt.phase = 'idle';
    bot.target = null; bot.mode = 'idle'; bot.modeT = 0;
    // 白天还够就切回出发章节续挖矿;天黑/黄昏就留在本章守夜,天亮切图规则会切回最高章
    if (g && rt.originCh >= 0 && rt.originCh !== g.ch && st && st.phase === 'day' && st.left > 25) {
      let ok = false;
      try { ok = !!(hud && typeof hud.onTravel === 'function' && hud.onTravel(rt.originCh)); } catch (e) {}
      if (ok && REFS.game.ch === rt.originCh) { bot.blacklist.clear(); sendMiners(); log('🏳️ 据点收尾:切回' + POST_CH_NAMES[rt.originCh] + '继续挖矿'); }
    }
    decide();
  }
  // ---------- 10.7 自动卖钻(v6.8 起,用户授权:每单 0.12 USDT、颗数随市价变、最低单价同价、在架保持 3 单、5 分钟一轮;
  // v6.9 起加改价机制:满 3 单时下架自己最高价单、按当前最低价重挂,下架只限此机制内自己的钻石单) ----------
  bot.mktRt = { lastCheck: 0, busy: false, noModuleLogAt: 0 };
  function tradableNow(mk) {
    const g = REFS.game; if (!g) return 0;
    // v6.11.2:市场模块的 bound() 返回的是绑定的钱包地址(0x…十六进制串),不是绑定钻数;Math.floor 会把它当成巨大十六进制数,算出来可交易钻恒为 0,巡检永远不挂单。只用游戏实例的 g.gemBound。
    const bnd = g.gemBound || 0;
    const total = Math.floor(g.inv.gem || 0);
    return total - Math.min(total, Math.floor(bnd || 0));
  }
  async function marketPatrol() {
    const rt = bot.mktRt;
    if (rt.busy || Date.now() - rt.lastCheck < 300000) return; // 5 分钟一轮(用户 2026-12-10 口径)
    if (bot.busy || (bot.relicRt && bot.relicRt.busy)) return; // v6.12.7(Neon 审查):与家务/圣物巡检互斥,不重叠跑(不占本轮名额,空出来下一 tick 就跑)
    const g = REFS.game, mk = REFS.market;
    if (!g || !bot.live) return;
    if (g.arena) return; // 竞技场里不折腾,出来再查(不占本轮名额)
    rt.lastCheck = Date.now(); rt.busy = true;
    try {
      // 通道:优先市场模块自己的(打开过市场面板才有);没有就借大地图的 net 直连(同一个网络层,接口一致)
      let api = null, flushFn = async () => {}, changedFn = async () => {};
      if (mk && mk.net && typeof mk.net.api === 'function') {
        api = mk.net.api.bind(mk.net);
        flushFn = async () => { try { await mk.flush(); } catch (e) {} };
        changedFn = async () => { try { await mk.onChanged(); } catch (e) {} };
      } else {
        const net = (REFS.world && REFS.world.net) || (REFS.hud && REFS.hud.net) || null;
        if (net && typeof net.api === 'function') {
          api = net.api.bind(net);
          flushFn = async () => { try { if (typeof net.flush === 'function' && g.save) await net.flush(g.save()); } catch (e) {} };
          if (Date.now() - rt.noModuleLogAt > 1800000) { rt.noModuleLogAt = Date.now(); log('💰 卖钻:市场面板没打开过,改走直连通道挂单'); }
        }
      }
      if (api) { const rawApi = api; api = (path, opts) => withTimeout(rawApi(path, opts), 15000); } // v6.12.7:接口统一超时,挂死不卡巡检
      if (!api) {
        rt.lastCheck = Date.now() - 240000; // 通道还没就绪(多半是刚启动、游戏实例没建完):60 秒后重试,不占 5 分钟名额
        if (Date.now() - rt.noModuleLogAt > 1800000) { rt.noModuleLogAt = Date.now(); log('💰 卖钻:市场通道还没就绪,稍后自动重试'); }
        return;
      }
      let mine = null;
      try { mine = await api('/market/mine?lang=zh'); } catch (e) {}
      if (!mine) { log('💰 卖钻:查我的挂单失败,本轮跳过'); return; }
      const myListings = (mine.listings || []).filter(l => l && l.kind === 'gem' && l.token === 'USDT');
      const active = myListings.filter(l => !/cancel|expired|sold|done|filled/i.test(String(l.status || '')));
      const myIds = new Set(myListings.map(l => l.id));
      const tradable = tradableNow(mk);
      const held = Math.floor((g.inv && g.inv.gem) || 0); // 持有钻石总数(含绑定)
      if (held < 300) { log('💰 持有钻石 ' + held + ' 颗<300,停止挂单(本轮不补单、不改价)'); return; } // 用户 2026-12-10 口径
      // v6.11.3:每单颗数随市价变,本轮颗数要等最低价算出来才知道,早退检查移到下面(改价/补单各单前复查可交易钻够不够本单颗数)
      // 全服在售单:每轮巡检都向游戏服务器实时拉订单簿(不缓存、不写死),翻页拉全,按每颗单价(USDT 美分)取最低,别人的单和自己在架的单都算
      const pool = [];
      for (let page = 0; page < 5; page++) {
        let res = null;
        try { res = await api('/market?kind=gem&sort=price&page=' + page); } catch (e) { break; }
        const list = (res && res.list) || [];
        for (const l of list) { if (l && l.kind === 'gem' && l.token === 'USDT' && l.qty > 0 && l.price > 0 && !myIds.has(l.id)) pool.push(l); }
        if (!res || !res.more) break;
      }
      if (!pool.length && !active.length) { log('💰 市场巡检:市场上没有 USDT 钻石单,没参考价,本轮不挂'); return; }
      // 全服当前最低单价(用户口径:与最低价同价即可):取全市场最低,含自己在架的单——自己在架的单就是市场最低时,新单也要按这个价挂,不能按别人更高的价挂
      let unitCents = pool.length ? Math.min(...pool.map(l => l.price / l.qty)) : Infinity;
      for (const l of active) { if (l && l.qty > 0 && l.price > 0) unitCents = Math.min(unitCents, l.price / l.qty); }
      if (!isFinite(unitCents)) { log('💰 市场巡检:没取到有效最低价,本轮不挂'); return; }
      // 用户 2026-12-10 口径:每单固定总价 0.12 USDT(按全服最低单价挂),颗数=12 美分÷最低单价,随市价变;0.12 高于服务器最低 0.10 USDT/单,不会 bad_price
      let qty = Math.max(1, Math.round(12 / unitCents));
      if (qty * unitCents < 10) qty = Math.ceil(10 / unitCents); // 兜底:四舍五入后总价不能低于服务器最低 0.10 USDT
      const price = Math.round(qty * unitCents); // 本单总价(美分),约 0.12 USDT
      // 改价(用户 2026-12-10 口径:下架然后按当前最低价重挂):在架最高价高于全服最低价时,下架最高那单、按最低价重挂一单;已是最低就不动(不限满 3 单)
      let onShelf = active.length, repriced = false;
      if (active.length > 0) {
        const top = [...active].sort((a, b) => (b.price / b.qty) - (a.price / a.qty))[0];
        const topUnit = top.price / top.qty;
        if (topUnit > unitCents + 1e-9) {
          await api('/market/cancel', { method: 'POST', body: { id: top.id } });
          await changedFn();
          log('💰 改价:已下架自己最高价的单(单价 ' + (topUnit / 100).toFixed(4) + ' USDT/颗)');
          onShelf--;
          await sleep(1500); // 等下架的钻退回库存再重挂
          if (tradableNow(mk) < qty) { log('💰 改价:可交易钻不足 ' + qty + ' 颗,新单下一轮补上'); }
          else {
            await flushFn();
            await api('/market/list', { method: 'POST', body: { kind: 'gem', token: 'USDT', price: price, qty: qty } });
            await changedFn();
            onShelf++; repriced = true; bot.lastListAt = Date.now();
            log('💰 改价完成:按全服最低单价 ' + (unitCents / 100).toFixed(4) + ' USDT/颗重新挂出 ' + qty + ' 颗(总价 ' + (price / 100).toFixed(2) + ' USDT)');
          }
        }
      }
      let need = 3 - onShelf, made = 0;
      while (need > 0) {
        if (tradableNow(mk) < qty) { log('💰 可交易钻不足 ' + qty + ' 颗,停止继续补单'); break; }
        if (Math.floor((g.inv && g.inv.gem) || 0) < 300) { log('💰 持有钻石已低于 300,停止继续补单'); break; }
        await flushFn();
        await api('/market/list', { method: 'POST', body: { kind: 'gem', token: 'USDT', price: price, qty: qty } });
        await changedFn();
        made++; need--; bot.lastListAt = Date.now();
        log('💰 已挂出 ' + qty + ' 颗钻石,总价 ' + (price / 100).toFixed(2) + ' USDT(按全服最低单价 ' + (unitCents / 100).toFixed(4) + ' USDT/颗)');
        await sleep(600);
      }
      if (!made && !repriced) {
        if (onShelf >= 3) log('💰 市场巡检:在架 ' + onShelf + ' 单,最高单价已不高于全服最低价,不改价(可交易钻 ' + tradable + ')');
        else log('💰 市场巡检:在架 ' + onShelf + ' 单,本轮没挂成(可交易钻不足或接口拒绝)');
      }
    } catch (e) {
      log('💰 卖钻巡检出错,本轮跳过:' + (e && e.message ? String(e.message).slice(0, 60) : '未知错误'));
    } finally { rt.busy = false; }
  }
  // ---------- 10.7b 自动挂圣物(v6.10.4:用户 2026-12-10 口径修正:每种保持 5 层在身上,多的进仓库;只卖仓库里未绑定的多余件,绝不动身上层数;身上不满 5 层且仓库有货时自动取回补满;定价=该种类的全服 USDT 最低价,BEM 单一律不看;改价与钻石同一套路,每 10 分钟巡检) ----------
  // 圣物表(源码 Ui):每种上限 5 层,多余的进仓库(g.rw,不封顶);卖仓库货时稀有度低的先出、同稀有度仓库多的先出
  const RELIC_RAR = { amulet: 3, lionheart: 3, feather: 3, boots: 2, fang: 4, scarab: 3, waterskin: 2, magnet: 2, lucky: 3, crit: 4, brick: 3, sunstone: 3, warhorn: 3, thorns: 3, spring: 4, lantern: 2 };
  const RELIC_ZH = { amulet: '法老护符', lionheart: '狮心', feather: '风之羽', boots: '沙行靴', fang: '吸血獠牙', scarab: '圣甲虫甲', waterskin: '骆驼水囊', magnet: '磁石', lucky: '幸运金币', crit: '鹰眼', brick: '金砖', sunstone: '太阳石', warhorn: '战号', thorns: '荆棘墙', spring: '绿洲泉', lantern: '守夜灯' };
  const relicName = k => RELIC_ZH[k] || k;
  function relicHeldTotal() {
    const g = REFS.game; if (!g || !g.relics) return 0;
    return Object.values(g.relics).reduce((a, b) => a + (Math.floor(b) || 0), 0);
  }
  function relicSellable(key) { // 游戏自己的可卖数(rwSellable:未绑定的链上+游戏内圣物);没有就读游戏内持有数
    const g = REFS.game; if (!g) return 0;
    try { if (typeof g.rwSellable === 'function') return Math.max(0, Math.floor(g.rwSellable(key)) || 0); } catch (e) {}
    return Math.floor((g.relics && g.relics[key]) || 0);
  }
  function relicWhSellable(key) { // 只卖仓库里未绑定的多余件:rw(仓库)-rwb(仓库里绑定的);绝不碰身上已装备层数
    const g = REFS.game; if (!g) return 0;
    return Math.max(0, Math.floor((g.rw && g.rw[key]) || 0) - Math.floor((g.rwb && g.rwb[key]) || 0));
  }
  function relicEquipped(key) { // 身上已装备层数(每种上限 5)
    const g = REFS.game; if (!g) return 0;
    return Math.floor((g.relics && g.relics[key]) || 0);
  }
  function relicWhTotal() { // 仓库圣物总数
    const g = REFS.game; if (!g || !g.rw) return 0;
    return Object.values(g.rw).reduce((a, b) => a + (Math.floor(b) || 0), 0);
  }
  bot.relicRt = { lastCheck: 0, busy: false, noModuleLogAt: 0 };
  async function relicPatrol() {
    const rt = bot.relicRt;
    if (rt.busy || Date.now() - rt.lastCheck < 600000) return; // 10 分钟一轮(卖钻已改 5 分钟)
    if (bot.busy || (bot.mktRt && bot.mktRt.busy)) return; // v6.12.7(Neon 审查):与家务/卖钻巡检互斥,不重叠跑
    const g = REFS.game, mk = REFS.market;
    if (!g || !bot.live || !bot.cfg.relic) return;
    if (g.arena) return; // 竞技场里不折腾,出来再查(不占本轮名额)
    rt.lastCheck = Date.now(); rt.busy = true;
    try {
      let api = null, flushFn = async () => {}, changedFn = async () => {};
      if (mk && mk.net && typeof mk.net.api === 'function') {
        api = mk.net.api.bind(mk.net);
        flushFn = async () => { try { await mk.flush(); } catch (e) {} };
        changedFn = async () => { try { await mk.onChanged(); } catch (e) {} };
      } else {
        const net = (REFS.world && REFS.world.net) || (REFS.hud && REFS.hud.net) || null;
        if (net && typeof net.api === 'function') {
          api = net.api.bind(net);
          flushFn = async () => { try { if (typeof net.flush === 'function' && g.save) await net.flush(g.save()); } catch (e) {} };
          if (Date.now() - rt.noModuleLogAt > 1800000) { rt.noModuleLogAt = Date.now(); log('🔮 卖圣物:市场面板没打开过,改走直连通道挂单'); }
        }
      }
      if (api) { const rawApi = api; api = (path, opts) => withTimeout(rawApi(path, opts), 15000); } // v6.12.7:接口统一超时,挂死不卡巡检
      if (!api) {
        rt.lastCheck = Date.now() - 540000; // 通道还没就绪:60 秒后重试,不占 10 分钟名额
        if (Date.now() - rt.noModuleLogAt > 1800000) { rt.noModuleLogAt = Date.now(); log('🔮 卖圣物:市场通道还没就绪,稍后自动重试'); }
        return;
      }
      let mine = null;
      try { mine = await api('/market/mine?lang=zh'); } catch (e) {}
      if (!mine) { log('🔮 卖圣物:查我的挂单失败,本轮跳过'); return; }
      const myRelics = (mine.listings || []).filter(l => l && l.kind === 'relic' && l.token === 'USDT');
      const active = myRelics.filter(l => !/cancel|expired|sold|done|filled/i.test(String(l.status || '')));
      const myIds = new Set(myRelics.map(l => l.id));
      // 全服在售圣物单:一次翻页拉全,按种类算 USDT 最低价(只看 USDT,BEM 单一律忽略——用户 2026-12-10 口径),排除自己的单
      const lowByKey = {};
      for (let page = 0; page < 5; page++) {
        let res = null;
        try { res = await api('/market?kind=relic&sort=price&page=' + page); } catch (e) { break; }
        const list = (res && res.list) || [];
        for (const l of list) {
          if (l && l.kind === 'relic' && l.token === 'USDT' && l.item && l.price > 0 && !myIds.has(l.id)) {
            if (lowByKey[l.item] == null || l.price < lowByKey[l.item]) lowByKey[l.item] = l.price;
          }
        }
        if (!res || !res.more) break;
      }
      // A. 改价:在架的圣物单高于该种类的全服 USDT 最低价时,下架按最低价重挂(下架只限自己的 USDT 圣物单;持有不变,不动 5 件底线)
      for (const l of active) {
        const key = l.item; if (!key) continue;
        const low = lowByKey[key];
        if (low == null) continue; // 该种没人挂 USDT 单,无参考价不动
        if (!(l.price > low + 1e-9)) continue; // 已是最低或更低,不动
        await api('/market/cancel', { method: 'POST', body: { id: l.id } });
        await changedFn();
        log('🔮 改价:已下架' + relicName(key) + '(' + (l.price / 100).toFixed(2) + ' USDT)');
        await sleep(1500); // 等下架的圣物退回库存再重挂
        if (relicSellable(key) < 1) { log('🔮 改价:' + relicName(key) + '退回后可卖数为 0,新单下一轮补上'); continue; }
        await flushFn();
        await api('/market/list', { method: 'POST', body: { kind: 'relic', token: 'USDT', price: Math.max(10, low), item: key } });
        await changedFn();
        log('🔮 改价完成:' + relicName(key) + '按全服 USDT 最低价 ' + (Math.max(10, low) / 100).toFixed(2) + ' USDT 重挂');
      }
      // B0. 补满:身上某层不满 5 且仓库有货时,从仓库取回补满(游戏自己的 rwTake:仓库有货且该种<5 层才生效,20 秒内只取一件);
      // 取回后服务器回数有延迟,本轮不再卖(下轮再卖),避免把刚取回的那件又卖掉
      let tookOne = false;
      for (const k of Object.keys(RELIC_RAR)) {
        if (tookOne) break;
        try {
          if (relicEquipped(k) < 5 && g.rw && Math.floor(g.rw[k] || 0) > 0 && typeof g.rwTake === 'function' && !(typeof g.rwBusy === 'function' && g.rwBusy())) {
            if (g.rwTake(k)) { tookOne = true; log('🔮 已从仓库取回' + relicName(k) + ' 1 件补身上层数'); await sleep(1000); }
          }
        } catch (e) {}
      }
      // B. 补挂:只卖仓库里未绑定的多余件;身上已装备的层数一律不动;稀有度低的先卖、同稀有度仓库多的先卖
      const skipKeys = new Set();
      let guard = 0, made = 0;
      while (!tookOne && guard++ < 20) {
        const cands = Object.keys(RELIC_RAR)
          .filter(k => !skipKeys.has(k))
          .map(k => ({ key: k, rar: RELIC_RAR[k], n: relicWhSellable(k) }))
          .filter(c => c.n > 0);
        if (!cands.length) break;
        cands.sort((a, b) => a.rar - b.rar || b.n - a.n);
        const pick = cands[0];
        const low = lowByKey[pick.key];
        if (low == null) { log('🔮 ' + relicName(pick.key) + '没有 USDT 参考价(只有 BEM 单或无人挂),跳过该种'); skipKeys.add(pick.key); continue; }
        await flushFn();
        await api('/market/list', { method: 'POST', body: { kind: 'relic', token: 'USDT', price: Math.max(10, low), item: pick.key } });
        await changedFn();
        made++;
        log('🔮 已挂出仓库' + relicName(pick.key) + ' 1 件,' + (Math.max(10, low) / 100).toFixed(2) + ' USDT(按该种全服 USDT 最低价,仓库剩 ' + relicWhSellable(pick.key) + ' 件,身上 ' + relicEquipped(pick.key) + ' 层不动)');
        await sleep(600);
      }
      if (tookOne) log('🔮 本轮取回补层,卖单等下轮(等服务器回数)');
      else if (!made) log('🔮 仓库无多余圣物可卖(身上 ' + relicHeldTotal() + ' 层、仓库 ' + relicWhTotal() + ' 件),本轮不挂');
    } catch (e) {
      log('🔮 卖圣物巡检出错,本轮跳过:' + (e && e.message ? String(e.message).slice(0, 60) : '未知错误'));
    } finally { rt.busy = false; }
  }
  function arenaFight() {
    const g = REFS.game; if (!g || !g.arena) return;
    bot.mode = 'arena';
    const rt = bot.bossRt;
    rt.wasArena = true;
    if (typeof g.arena.dealt === 'number') rt.dealt = Math.max(rt.dealt, g.arena.dealt);
    // v6.13.24:进场快照撤退已删(用户令:所有怪直接上、找最高级的打)。原 v6.11 逻辑是快照血量>10 万就撤退(按当时 DPS 打满要 25 秒以上);10 倍伤害下高血怪也能打,且直调 bossStart 拿到的已是服务器新鲜血量,撤退会浪费一次进场。打不死就打满到时结束。
    const enemies = (g.enemies || []).filter(e => e && (e.hp == null || e.hp > 0));
    const boss = enemies.find(e => e.arenaBoss) || enemies[0]; // 集火大怪本体:它一倒战斗立刻结束(源码 updateArena)
    if (!boss) { releaseAll(); return; }
    const r = (g.cfg && g.cfg.enemies && g.cfg.enemies[boss.kind] && g.cfg.enemies[boss.kind].radius) || 1.2;
    steerTo(boss.x, boss.z, Math.max(1.6, r + 0.9), true);
  }
  // 打完的结算弹窗:游戏自己不会关,Bot 替它点自带的关闭按钮(.rmclose);还在上报服务器(没按钮)时等结果出来再关
  function dismissArenaResult() {
    const rt = bot.bossRt;
    try {
      const card = document.querySelector('.d-arenacard');
      const modal = card && card.parentElement;
      if (!card || !modal || modal.classList.contains('hidden')) { rt.resultSeenAt = 0; return; }
      const btn = card.querySelector('.rmclose');
      if (!btn) { rt.resultSeenAt = 0; return; } // 还在"正在报给服务器…"阶段
      const now = Date.now();
      if (!rt.resultSeenAt) { rt.resultSeenAt = now; return; }
      if (now - rt.resultSeenAt < 1000) return; // 让结果闪现约 1 秒再关,免得像没打过
      rt.resultSeenAt = 0;
      btn.click();
      log('已自动关掉大怪结算画面');
    } catch (e) { /* DOM 抖动忽略 */ }
  }
  // 任务栏「领取」:奖励点了才到账(实测去雪原任务给 81 绑定钻+5615 金,是升老家的燃料)——自动领,只点屏幕上半部的短「领取」按钮
  function claimQuestReward() {
    const rt = bot.bossRt;
    if (Date.now() - (rt.lastClaimAt || 0) < 5000) return;
    try {
      const els = document.querySelectorAll('button, [role="button"], a, div, span');
      let best = null;
      for (const el of els) {
        if (el.closest && el.closest('#scb-panel')) continue;
        const t = (el.textContent || '').trim();
        if (!/^领取/.test(t) || t.length > 24) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || r.top > innerHeight * 0.5) continue;
        if (!best || r.width * r.height < best.area) best = { el, area: r.width * r.height };
      }
      if (best) { rt.lastClaimAt = Date.now(); best.el.click(); log('🎁 已自动领奖励(任务栏「领取」)'); }
    } catch (e) { /* DOM 抖动忽略 */ }
  }

  // ---------- 11. 主循环(setInterval 100ms;实时位置驱动+按键防失步) ----------
  // ---------- 10.8 自动当前目标任务(v6.10:读左上角任务栏 button.h-quest,做完自动领;目标按类型分流到已有行为) ----------
  bot.questRt = { lastCheck: 0, lastTitle: '', lastClaimAt: 0, lastSkipLog: 0, skipKey: '' };
  function questStep() {
    if (!bot.cfg.quest) return;
    const rt = bot.questRt, now = Date.now();
    if (now - rt.lastCheck < 5000) return;
    rt.lastCheck = now;
    const box = document.querySelector('button.h-quest');
    if (!box) return;
    const title = ((box.querySelector('b') || {}).textContent || '').trim();
    const desc = ((box.querySelector('.h-qdesc') || {}).textContent || '').trim();
    const prog = ((box.querySelector('.h-qbar em') || {}).textContent || '').trim();
    const done = box.classList.contains('done');
    if (done) { // 游戏自己的领取条件就是 done:点任务栏=调 onClaim 领奖;没 done 时点它会打开任务弹窗,所以只在 done 时点
      if (now - rt.lastClaimAt > 10000) { rt.lastClaimAt = now; try { box.click(); log('🎯 任务完成,已领取:' + (title || '主线任务')); } catch (e) {} }
      return;
    }
    if (title && title !== rt.lastTitle) { rt.lastTitle = title; log('🎯 当前任务:' + title + (prog ? '(' + prog + ')' : '')); }
    const text = title + ' ' + desc;
    let kind = '';
    if (/武器/.test(text)) kind = 'forge';
    else if (/老家/.test(text)) kind = 'build';
    else if (/兵营|军营/.test(text)) kind = 'barracks';
    else if (/据点|攻城|世界|大地图/.test(text)) kind = 'world';
    else if (/夜|活过|度过/.test(text)) kind = 'night';
    if (!kind) return; // 采集/打怪/招募/攒资源类:Bot 日常挖矿打怪已覆盖,无需特别处理
    if (kind === rt.skipKey && now - rt.lastSkipLog < 600000) return;
    rt.skipKey = kind; rt.lastSkipLog = now;
    if (kind === 'forge') log('🎯 任务要升武器:' + (bot.cfg.forge ? '升武器开关开着,家务会顺手升' : '升武器开关关着,暂不自动升(开开关后家务会升)'));
    else if (kind === 'build') log('🎯 任务要升老家:' + (bot.cfg.build ? '升老家开关开着,家务会升' : '升老家开关关着,暂不自动升'));
    else if (kind === 'barracks') log('🎯 任务要升军营:满员时家务会自动升军营');
    else if (kind === 'world') log('🎯 任务要去大地图/攻城占点:攻城玩法 Bot 不接管,跳过');
    else if (kind === 'night') log('🎯 任务要活过夜晚:正常过夜即可,Bot 夜里会守家');
  }
  function steerTo(tx, tz, stopDist, attack) {
    const dx = tx - bot.pos.x, dz = tz - bot.pos.z;
    const dist = Math.hypot(dx, dz);
    const want = new Set();
    if (dist > stopDist) {
      // 迟滞阈值:已按住的方向放宽松开点,防贴着目标时按键抖动
      const on = 0.45, off = 0.22;
      if (dx > (bot.keys.has('d') ? off : on)) want.add('d'); else if (dx < -(bot.keys.has('a') ? off : on)) want.add('a');
      if (dz > (bot.keys.has('s') ? off : on)) want.add('s'); else if (dz < -(bot.keys.has('w') ? off : on)) want.add('w');
    }
    if (attack) want.add(' ');
    setKeys(want);
    return dist;
  }
  function antiDesync(wantMove, wantAttack) {
    if (!bot.live) return;
    const g = REFS.game; if (!g || !g.hero) return;
    const now = Date.now();
    // 移动假死:Bot 以为按着 WASD,游戏里主角却没在动(按键集被弹窗/失焦清掉)→同帧松开+立刻重按成脉冲,按住状态不断
    if (wantMove && !g.down && !g.arena && g.hero.moving === false) {
      if (!bot.moveDesyncSince) bot.moveDesyncSince = now;
      else if (now - bot.moveDesyncSince >= 250) {
        bot.moveDesyncSince = now;
        for (const k of ['w', 'a', 's', 'd']) if (bot.keys.has(k)) { emitKey('keyup', k); emitKey('keydown', k); }
      }
    } else bot.moveDesyncSince = 0;
    // 攻击假死:按着空格但攻击冷却早已就绪却不出刀→同帧松开+立刻重按(v6.1 旧写法隔一帧才重按,游戏采样不到按住=没攻击,v6.1.1 修)
    if (wantAttack && typeof g.hero.atkT === 'number' && g.hero.atkT < -0.25 && bot.keys.has(' ') && now - (bot.lastAtkPulse || 0) >= 300) {
      bot.lastAtkPulse = now;
      emitKey('keyup', ' ');
      emitKey('keydown', ' ');
    }
  }
  function tick() {
    if (!bot.running) return;
    // v6.13.15:失焦后重按被游戏清空的键(见 blur 监听)
    if (bot.keysNeedRepress) {
      bot.keysNeedRepress = false;
      if (bot.keys.size) { for (const k of Array.from(bot.keys)) { emitKey('keyup', k); emitKey('keydown', k); } log('失焦清键:已重按 ' + bot.keys.size + ' 个键'); }
    }
    const nowMs = performance.now();
    let dt = (nowMs - (bot.lastTickMs || nowMs)) / 1000;
    bot.lastTickMs = nowMs;
    if (dt > 0.5) dt = 0.5; if (dt <= 0) dt = 0.1;
    bot.modeT += dt;
    // v6.12.7(Neon 审查):busy 标志 TTL 自愈兜底——任一标志连续为真超过 TTL 就强制释放,防网络 await 挂死把模块永久卡住(正常路径靠请求超时+finally 释放,这里只兜底)
    for (const [name, obj, key, ttl] of [['家务', bot, 'busy', 90000], ['卖钻巡检', bot.mktRt, 'busy', 180000], ['圣物巡检', bot.relicRt, 'busy', 180000], ['大怪扫描', bot.bossRt, 'sweepBusy', 10000], ['世界首领快查', bot.bossRt, 'wbPollBusy', 15000], ['大怪进场', bot.bossRt, 'fightBusy', 30000], ['周期扫描', bot.bossRt, 'scanBusy', 30000], ['修墙', bot, 'repairing', 60000]]) { // v6.13.8:家务 TTL 180 秒→90 秒(家务合法最长约 56 秒,卡住别等 3 分钟)
      if (!obj) continue;
      const seenKey = '_busySeen_' + key;
      if (obj[key]) {
        if (!obj[seenKey]) obj[seenKey] = nowMs;
        else if (nowMs - obj[seenKey] > ttl) { obj[key] = false; obj[seenKey] = 0; log('⚠️ ' + name + '标志卡住超过 ' + Math.round(ttl / 1000) + ' 秒,已强制释放(挂死兜底)'); }
      } else obj[seenKey] = 0;
    }
    if (!refreshLive()) {
      // 回退模式:4 秒拉一次存档;推算位置积分
      if (nowMs - bot.lastPoll > 4000) { bot.lastPoll = nowMs; poll(); }
      const mx = (bot.keys.has('d') ? 1 : 0) - (bot.keys.has('a') ? 1 : 0);
      const mz = (bot.keys.has('s') ? 1 : 0) - (bot.keys.has('w') ? 1 : 0);
      const m = Math.hypot(mx, mz);
      if (m > 0) { bot.est.x += mx / m * 8.64 * 0.93 * dt; bot.est.z += mz / m * 8.64 * 0.93 * dt; }
      if (bot.state) { bot.pos.x = bot.est.x; bot.pos.z = bot.est.z; }
    } else {
      bot.est.x = bot.pos.x; bot.est.z = bot.pos.z;
    }
    const st = bot.state; if (!st) return;
    if (!bot.stats.startInv) bot.stats.startInv = { ...st.inv };

    // 在家判定:离开营地清 homeStay,保证下次回家再干一趟家务
    if (Math.hypot(bot.pos.x, bot.pos.z) > 10) bot.homeStay = false;
    // 复活/出生落在家里:idle 且在营地→切 home 干活;v6.13.9:守家关时不切 home,decide 直接带出门
    if (guardOn() && bot.mode === 'idle' && Math.hypot(bot.pos.x, bot.pos.z) < CAMP_R) { bot.mode = 'home'; bot.modeT = 0; }
    // 矿工外派常驻监视:人在营地就时刻盯着,没派立刻补(实时状态,不会误拨)
    if (!bot.busy && bot.cfg.miners && st.shelter.lv >= 6 && Math.hypot(bot.pos.x, bot.pos.z) < CAMP_R && workers() > 0) {
      const out = minersOutLive();
      if (out === false || (out === null && minersOutDOM() === false)) sendMiners();
      else if (out === true) bot.moKnown = true;
    }

    // v6.2.1:大怪结算弹窗自动关(节流扫 DOM,手动打的也一并关)
    if (nowMs - bot.bossRt.lastPopupScan > 800) { bot.bossRt.lastPopupScan = nowMs; dismissArenaResult(); claimQuestReward(); questStep(); }
    // v6.2:大怪竞技场进行中→专心打完,盖过一切日常模式;攻城演武不接管,只松键旁观
    const gNow = bot.live ? REFS.game : null;
    if (bot.bossRt.wasArena && !(gNow && gNow.arena)) {
      bot.bossRt.wasArena = false;
      bot.bossRt.lastFightDealt = bot.bossRt.dealt || 0; // 结算钩子用它算实测 DPS
      bot.bossRt.retreated = false;
      log('大怪战结束,本场伤害约 ' + Math.round(bot.bossRt.dealt || 0) + ',奖励由游戏自动结算');
      bot.bossRt.dealt = 0; bot.bossRt.lastFightAt = Date.now();
      bot.bossRt.lastScan = 0; // v6.5:打完立刻重扫,场上还有怪就连着打下一只
      bot.mode = 'idle'; bot.modeT = 0; bot.target = null;
    }
    if (gNow && gNow.arena) {
      if (gNow.arena.kind === 'siege') releaseAll(); else arenaFight();
      antiDesync(false, gNow.arena.kind !== 'siege');
      if (nowMs - bot.lastUiMs > 500) { bot.lastUiMs = nowMs; renderPanel(); }
      return;
    }
    // v6.13.12:跳过黑夜(用户令:永远白天)——夜里把时钟拨到阶段末,下一帧游戏自己走正常 dawn() 切白天;竞技场/倒地时不动,免得清掉竞技场敌人。代价:夜首领不来了,夜里圣物也没了,换全天白天挖矿
    if (bot.cfg.skipNight && gNow && gNow.phase === 'night' && !gNow.arena && !gNow.down) { try { gNow.clock = gNow.phaseLen; } catch (e) {} }
    // v6.13.12:疾行(用户令:人物行走加速)——游戏移速读 cfg.hero.speed(基准 8.64),改成 2 倍;每 tick 重设,防游戏重置配置;小弟跟随也用同一速度,跟得上;开关关掉就恢复基准
    if (gNow && gNow.cfg && gNow.cfg.hero) {
      try {
        if (bot._baseSpeed == null) bot._baseSpeed = gNow.cfg.hero.speed || 8.64;
        const mul = fastWalkMul();
        const want = mul > 0 ? bot._baseSpeed * mul : bot._baseSpeed;
        if (gNow.cfg.hero.speed !== want) gNow.cfg.hero.speed = want;
      } catch (e) {}
    }
    // v6.2:大怪全自动检测(节流扫描,异步不阻塞主循环);v6.13.0 打据点期间不进大怪场、不切图,免得守军重置白打(扫描照常)
    if (bot.cfg.boss && bot.live) { hookArenaResult(); bossSweep(); pollWorldBoss(); if (!bot.busy && bot.postRt.phase === 'idle') { instantWorldBoss(); instantBossCheck(); maybeBossScan(); } }
    if (bot.cfg.cycle && bot.live && bot.postRt.phase === 'idle' && (!bot.busy || bot.cycleRt.dawnPending)) cycleStep(); // v6.13.11:天亮待切时家务 busy 也不拦切图(家务能占满整个天亮窗口,这是天亮站着不动不切图的根因之一)
    if (bot.live) postStep();
    if (bot.cfg.sell && bot.live && !bot.busy) marketPatrol();
    if (bot.cfg.relic && bot.live && !bot.busy) relicPatrol();

    // v6.13.7 卡住看门狗(实测:走路超时后主角在家 0,-8 站桩 4 分钟,重启也没恢复;实时模式旧代码只有走路 40 秒/采集 32 秒超时,没有坐标不动检测;gather 采集中站桩是正常的,不纳入;竞技场已在上面提前返回)
    if (!bot.stuckRt) bot.stuckRt = { x: bot.pos.x, z: bot.pos.z, at: Date.now(), logAt: 0 };
    {
      const sr = bot.stuckRt, nowW = Date.now();
      const moved = Math.hypot(bot.pos.x - sr.x, bot.pos.z - sr.z);
      if (moved > 0.5) { sr.x = bot.pos.x; sr.z = bot.pos.z; sr.at = nowW; }
      else {
        const idleMs = nowW - sr.at;
        const inCamp = Math.hypot(bot.pos.x, bot.pos.z) < CAMP_R;
        if ((bot.mode === 'go' || bot.mode === 'sweep' || (bot.mode === 'post' && bot.postRt.phase !== 'fight')) && idleMs > 12000) {
          if (bot.mode === 'post') { log('⚠️ 去据点路上卡住不动 12 秒,撤退回营'); endPostRun(false, '去据点路上卡住不动'); }
          else {
            const t = bot.target;
            log('⚠️ 卡住不动 12 秒(模式 ' + bot.mode + ',坐标 ' + Math.round(bot.pos.x) + ',' + Math.round(bot.pos.z) + '),拉黑目标换下一个');
            releaseAll();
            if (t && t.id != null) bot.blacklist.set(t.id, Date.now() + 20000);
            bot.target = null; bot.mode = 'idle'; bot.modeT = 0;
            decide();
          }
          sr.x = bot.pos.x; sr.z = bot.pos.z; sr.at = nowW;
        } else if ((bot.mode === 'home' || bot.mode === 'idle') && inCamp && st.phase === 'day' && st.left > 20 && !bot.busy && idleMs > 10000 && bot.nodes.some(n => (n.kind === 'gem' || (bot.cfg.crate && n.kind === 'chest')) && n.alive !== false && !(bot.blacklist.get(n.id) > nowW))) {
          log('⚠️ 在家站桩不动 10 秒(白天剩 ' + Math.round(st.left) + ' 秒,本图还有钻石矿),强制出门挖矿');
          forceGoMine('站桩 10 秒'); // v6.13.8:直接强制出门,不走 decide()(decide 会因 homeStay false 又按回 home 干家务)
          sr.x = bot.pos.x; sr.z = bot.pos.z; sr.at = nowW;
        } else if (bot.mode === 'home' && bot.busy && idleMs > 30000 && nowW - sr.logAt > 30000) {
          sr.logAt = nowW;
          log('⚠️ 在家等家务,家务 busy 已卡 ' + Math.round(idleMs / 1000) + ' 秒(180 秒 TTL 会强制释放)');
        }
      }
    }

    let wantMove = false, wantAttack = false;
    if (bot.mode === 'post') {
      // v6.13.0 自动拿据点驱动:go 去据点→fight 站桩输出→return 回营收尾
      const rt = bot.postRt, g = REFS.game;
      const distPost = Math.hypot(rt.x - bot.pos.x, rt.z - bot.pos.z);
      if (rt.phase === 'go') {
        if (g && g.down) { endPostRun(false, '主角倒下'); }
        else if ((st.phase === 'night' && st.left < 55) || (st.phase === 'day' && st.left < 15)) { endPostRun(false, '天黑在即,还没到据点先回营'); }
        else if (Date.now() - rt.startAt > 45000) { endPostRun(false, '去据点路上超时'); }
        else if (distPost < 12) { rt.phase = 'fight'; rt.fightAt = Date.now(); rt.guardHp0 = 0; log('🏳️ 到据点,守军出来了,开打'); }
        else {
          const leg = currentLeg() || bot.target;
          steerTo(leg.x, leg.z, leg.kind === 'final' ? 2.5 : 1.7, bot.cfg.attack && !bot.busy);
          wantMove = true;
        }
      } else if (rt.phase === 'fight') {
        const clearedNow = g && Array.isArray(g.cleared) ? (g.cleared[rt.ch] || 0) : rt.clearedBefore;
        const taken = clearedNow > rt.clearedBefore || (g && g.postPending && g.postPending.ch === rt.ch && g.postPending.k === rt.k);
        const guards = g && Array.isArray(g.enemies) ? g.enemies.filter(e => e && e.post === rt.k && e.hp > 0) : [];
        const guardHp = guards.reduce((a, e) => a + e.hp, 0);
        if (guardHp > rt.guardHp0) rt.guardHp0 = guardHp;
        rt.lastGuardHp = guardHp;
        const fightSec = (Date.now() - rt.fightAt) / 1000;
        if (taken) { endPostRun(true, POST_CH_NAMES[rt.ch] + '第' + (rt.k + 1) + '个据点拿下,奖励约金' + rt.reward.gold + '+钻' + rt.reward.gem + ((rt.k === 2 || rt.k === 5) ? '+圣物' : '')); }
        else if (g && g.down) { endPostRun(false, '主角倒下,守军剩 ' + guards.length + ' 只'); }
        else if (rt.guardHp0 > 0 && guardHp <= 0 && fightSec > 5) { endPostRun(true, '守军打光,等服务器确认奖励'); }
        else if (st.hero.hp < (st.maxHp || 100) * 0.55) { endPostRun(false, '主角血掉到 ' + Math.round(st.hero.hp) + ',保命撤退(守军剩 ' + guards.length + ' 只)'); }
        else if (st.phase === 'night' && st.left < 55) { endPostRun(false, '天黑已过 10 秒,守军剩 ' + guards.length + ' 只,先回营守夜'); }
        else if (fightSec > 85) { endPostRun(false, '打了 ' + Math.round(fightSec) + ' 秒还没打完,守军剩 ' + guards.length + ' 只,撤退'); }
        else if (fightSec > 12 && rt.guardHp0 > 0 && guardHp > 0 && (rt.guardHp0 - guardHp) / fightSec > 0 && guardHp / ((rt.guardHp0 - guardHp) / fightSec) > (st.phase === 'day' ? st.left + 10 : st.left - 55) - 8) { endPostRun(false, '按当前杀速天黑前打不完,守军剩 ' + guards.length + ' 只,撤退'); }
        else {
          steerTo(rt.x, rt.z, 2.5, true); // 站据点中心输出,小弟跟随集火
          wantAttack = true;
          wantMove = distPost > 2.5;
        }
      } else if (rt.phase === 'return') {
        if (Math.hypot(bot.pos.x, bot.pos.z) < CAMP_R) { releaseAll(); finishPostReturn(); }
        else if (Date.now() - rt.startAt > 60000) { rt.phase = 'idle'; bot.target = null; bot.mode = 'idle'; bot.modeT = 0; decide(); }
        else {
          const leg = currentLeg() || bot.target;
          steerTo(leg.x, leg.z, leg.kind === 'final' ? 2.4 : 1.7, bot.cfg.attack && !bot.busy);
          wantMove = true;
        }
      } else { bot.mode = 'idle'; bot.modeT = 0; }
    } else if (bot.mode === 'go') {
      // v6.10.1 顺路开箱(途中版):去钻石矿路上,脚边 6 格内有宝箱/木箱且比目标矿更近,就顺手改道敲掉;敲完自动回头继续挖矿
      if (bot.cfg.crate && bot.target && bot.target.kind === 'gem') {
        const now2 = Date.now();
        const dGem = Math.hypot(bot.target.x - bot.pos.x, bot.target.z - bot.pos.z);
        let box = null, boxScore = 1e9;
        for (const n of bot.nodes) {
          if (n.alive === false || (n.kind !== 'chest' && n.kind !== 'crate') || (bot.blacklist.get(n.id) || 0) > now2) continue;
          const d = Math.hypot(n.x - bot.pos.x, n.z - bot.pos.z);
          const score = d + (n.kind === 'chest' ? 0 : 2); // 宝箱优先
          if (d <= 6 && d < dGem && score < boxScore) { boxScore = score; box = n; }
        }
        if (box) setTarget(box, '顺路开箱');
      }
      const leg = currentLeg(); if (!leg) { bot.mode = 'idle'; return; }
      const isFinal = leg === bot.target || leg.kind === 'final';
      const t = bot.target;
      const stopDist = !isFinal ? 1.7 : (t.kind === 'home' ? 2.4 : t.r + 1.15);
      const d = steerTo(leg.x, leg.z, stopDist, bot.cfg.attack && !bot.busy); // v6.1:一直自动攻击(面板可关);实时定位下不怕飘
      wantMove = bot.keys.has('w') || bot.keys.has('a') || bot.keys.has('s') || bot.keys.has('d');
      if (isFinal && d <= stopDist) {
        releaseAll();
        if (t.kind === 'home') {
          log('到家');
          if (guardOn()) { bot.mode = 'home'; bot.modeT = 0; homeChores(); }
          else { bot.mode = 'idle'; bot.modeT = 0; if (!bot.homeStay) { bot.homeStay = true; homeChores(true); } } // v6.13.9:守家关,到家不进 home 模式,只做一次轻家务,decide/cycleStep 接手切图或出门
        }
        else { bot.mode = 'gather'; bot.modeT = 0; }
      }
      if (bot.modeT > 40) { log('走路超时,重选目标'); if (t && t.id != null) bot.blacklist.set(t.id, Date.now() + 20000); bot.target = null; bot.mode = 'idle'; bot.modeT = 0; }
    } else if (bot.mode === 'gather') {
      const t = bot.target;
      if (!t) { bot.mode = 'idle'; return; }
      const needHome = homeDeadline(2) || st.hero.hp < 28;
      if (needHome) { releaseAll(); bot.target = null; bot.mode = 'idle'; goHome('采集中到点,回家'); return; }
      const d = Math.hypot(t.x - bot.pos.x, t.z - bot.pos.z);
      if (d > t.r + 2.5) { // 人没真到矿点(位置飘了),走回去
        bot.route = planRoute(t.x, t.z); bot.mode = 'go'; bot.modeT = 0; return;
      }
      steerTo(t.x, t.z, t.r + 0.6, true); // 站位+按空格采集/攻击
      wantAttack = true;
      const limit = t.kind === 'gem' ? 32 : 22;
      const dead = t.id != null && !nodeAlive(t);
      if (dead || bot.modeT > limit) {
        releaseAll();
        log(dead ? '采完一个:' + (KIND_CN[t.kind] || t.kind) : '采集超时,换下一个');
        if (t.id != null && !dead) bot.blacklist.set(t.id, Date.now() + 20000);
        // v6.13.16:钻石直接进包,采完不绕圈捡掉落(省 2-4 秒/矿);金矿/宝箱仍绕圈
        if (dead && (t.kind === 'gold' || t.kind === 'chest')) {
          bot.route = [0, 2.1, 4.2].map(a => ({ x: t.x + Math.cos(a) * 1.7, z: t.z + Math.sin(a) * 1.7, kind: 'gate' }));
          bot.mode = 'sweep'; bot.modeT = 0; log('绕矿点一圈捡掉落');
        } else { bot.target = null; bot.mode = 'idle'; bot.modeT = 0; decide(); }
      }
    } else if (bot.mode === 'sweep') {
      const needHome = homeDeadline(2) || st.hero.hp < 28;
      if (needHome) { releaseAll(); bot.target = null; bot.mode = 'idle'; goHome('绕圈中断,先回家'); return; }
      const p = bot.route[0];
      if (!p || bot.modeT > 6) { releaseAll(); bot.target = null; bot.mode = 'idle'; bot.modeT = 0; decide(); return; }
      const d = steerTo(p.x, p.z, 0.9, bot.cfg.attack && !bot.busy);
      wantMove = true;
      if (d <= 0.9) bot.route.shift();
    } else if (bot.mode === 'home') {
      if (!bot.homeStay) { bot.homeStay = true; homeChores(); }
      // v6.13.8:在家待命每 30 秒报一次原因(白天剩余/血量/活钻石矿数/busy),下次站桩直接看日志定原因,不用猜
      if (st.phase === 'day' && Date.now() - (bot.lastHomeWhyLog || 0) > 30000) {
        bot.lastHomeWhyLog = Date.now();
        const gems = bot.nodes.filter(n => n.kind === 'gem' && n.alive !== false).length;
        log('🏠 在家待命:白天剩 ' + Math.round(st.left) + ' 秒,血 ' + Math.round(st.hero.hp) + ',本图活钻石矿 ' + gems + ' 个,家务 busy=' + !!bot.busy + ',模式 home');
      }
      if (st.phase === 'night' || (bot.cfg.attack && !bot.busy)) { setKeys(new Set([' '])); wantAttack = true; } // 夜里反击入侵者;白天按开关一直攻击
      else releaseAll();
      if (!bot.busy) {
        if (bot.cfg.repair && st.phase === 'night' && st.shelter && st.shelter.lv > 0 && st.shelter.hp < (st.shelter.max || 1e9) * 0.4 && performance.now() - bot.lastEmerRepair > 20000) { bot.lastEmerRepair = performance.now(); repairWall(); }
        const inDawnDelay = bot.cycleRt.dawnPending && bot.cycleRt.dawnAt && Date.now() - bot.cycleRt.dawnAt < 60000; // v6.13.11:天亮待切没切成之前主角待在营地等切图(家务照做),1 秒一试直到切成;60 秒还没切成先出门挖矿,下次回营再切(待切标志一直挂着)
        const canGo = st.hero.hp > 45 && !inDawnDelay && (guardOn() ? (st.phase === 'day' && st.left > 15) : true); // v6.13.9:守家关时 home 模式也不用等白天,血够就出门
        if (canGo) { bot.mode = 'idle'; bot.modeT = 0; decide(); }
      }
    } else { // idle
      if (bot.cfg.attack && !bot.busy) { setKeys(new Set([' '])); wantAttack = true; } else releaseAll();
      decide();
    }
    antiDesync(wantMove, wantAttack);
    if (nowMs - bot.lastUiMs > 500) { bot.lastUiMs = nowMs; renderPanel(); }
  }

  // ---------- 12. 面板(左下角,可拖动/折叠) ----------
  let elBtn = null, elFold = null;
  function buildPanel() {
    if (document.getElementById('scb-panel')) return;
    const p = document.createElement('div');
    p.id = 'scb-panel';
    p.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:99999;width:308px;background:rgba(12,14,20,.92);color:#e8e6df;border:1px solid #b8860b;border-radius:10px;font:12px/1.5 system-ui,sans-serif;padding:8px 10px;box-shadow:0 4px 18px rgba(0,0,0,.5)';
    p.innerHTML =
      '<div id="scb-head" style="display:flex;justify-content:space-between;align-items:center;cursor:move;user-select:none">' +
      '<b style="color:#ffd75e">⛏ Suncrown 自动挖矿 v' + VER + '</b>' +
      '<span id="scb-fold" style="cursor:pointer;padding:0 6px;color:#ffd75e">—</span></div>' +
      '<div id="scb-body">' +
      '<button id="scb-btn" style="width:100%;margin:6px 0;padding:6px;background:#b8860b;color:#111;border:0;border-radius:6px;font-weight:700;cursor:pointer">▶ 开始自动挖矿</button>' +
      '<div id="scb-cfg" style="display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 4px"></div>' +
      '<div id="scb-stat" style="white-space:pre-wrap"></div>' +
      '<div id="scb-log" style="margin-top:6px;max-height:150px;overflow-y:auto;color:#9fd49f;font-size:11px"></div>' +
      '</div>';
    document.body.appendChild(p);
    bot.panel = p;
    bot.logEl = p.querySelector('#scb-log');
    bot.statEl = p.querySelector('#scb-stat');
    elBtn = p.querySelector('#scb-btn');
    elFold = p.querySelector('#scb-fold');
    elBtn.addEventListener('click', () => { bot.running ? stop() : start(); });
    const body = p.querySelector('#scb-body');
    elFold.addEventListener('click', () => {
      const hide = body.style.display !== 'none';
      body.style.display = hide ? 'none' : '';
      elFold.textContent = hide ? '+' : '—';
    });
    // 拖动:按住标题栏移动面板
    const head = p.querySelector('#scb-head');
    let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.target === elFold) return;
      drag = { dx: e.clientX - p.offsetLeft, dy: e.clientY - (window.innerHeight - p.offsetBottom - p.offsetHeight) };
      drag = { x: e.clientX, y: e.clientY, l: p.offsetLeft, t: p.offsetTop };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      p.style.left = Math.max(0, drag.l + e.clientX - drag.x) + 'px';
      p.style.top = Math.max(0, drag.t + e.clientY - drag.y) + 'px';
      p.style.bottom = 'auto';
    });
    head.addEventListener('pointerup', () => { drag = null; });
    renderCfgButtons();
    log('v' + VER + ' 就绪:进游戏自动开启(点过停止的除外)。'); // v6.13.27:旧写法把版本号写死成 v6.13.14,以后改 VER 不会再残留
  }
  const CFG_DEFS = [['attack', '⚔攻击'], ['boss', '👹大怪'], ['cycle', '🗺️切图'], ['crate', '📦开箱'], ['quest', '🎯任务'], ['post', '🏳️据点'], ['sell', '💰卖钻'], ['relic', '🔮圣物'], ['forge', '🔨升武器'], ['build', '🏠升老家'], ['hire', '👥招募'], ['miners', '⛏派矿工'], ['repair', '🧱修墙'], ['guard', '🏠守家'], ['skipNight', '☀️跳过黑夜'], ['fastWalk', '⚡疾行'], ['teleport', '🌀瞬移挖矿'], ['multiMap', '🔀多图轮切'], ['atk', '💥伤害']];
  // v6.13.14:疾行倍数(旧存档 true/false 自动当 2x/关)
  function fastWalkMul() { const v = bot.cfg.fastWalk; return v === true ? 2 : (typeof v === 'number' && v > 0 ? v : 0); }
  function renderCfgButtons() {
    const box = document.getElementById('scb-cfg'); if (!box) return;
    box.innerHTML = '';
    for (const [k, label] of CFG_DEFS) {
      const b = document.createElement('button');
      if (k === 'fastWalk') { // v6.13.14:疾行点一下循环换挡 关→2x→3x→4x→关,直接显示倍数
        const m = fastWalkMul();
        b.textContent = label + (m ? '·' + m + 'x' : '·关');
        b.style.cssText = 'flex:1 1 30%;padding:3px 0;font-size:11px;border-radius:5px;cursor:pointer;border:1px solid ' + (m ? '#b8860b' : '#555') + ';background:' + (m ? 'rgba(184,134,11,.25)' : 'rgba(255,255,255,.06)') + ';color:' + (m ? '#ffd75e' : '#999');
        b.addEventListener('click', () => { bot.cfg.fastWalk = m === 0 ? 2 : m === 2 ? 3 : m === 3 ? 4 : 0; saveCfg(); log('开关:' + label + ' → ' + (bot.cfg.fastWalk ? bot.cfg.fastWalk + 'x' : '关')); });
        box.appendChild(b);
        continue;
      }
      if (k === 'atk') { // v6.13.23:伤害开关 + 倍数输入框(用户令:攻击力可以输入数值调整倍数)。倍数存 cfg.atkMul,默认 10;输入框回车或失焦生效,小于 1 或非数字恢复原值。按钮只重绘于开关点击/输入提交,打字时不刷
        const on = !!bot.cfg.atk, mul = (typeof bot.cfg.atkMul === 'number' && bot.cfg.atkMul >= 1) ? bot.cfg.atkMul : 10;
        b.textContent = label + (on ? '·开·' + mul + 'x' : '·关');
        b.style.cssText = 'flex:1 1 30%;padding:3px 0;font-size:11px;border-radius:5px;cursor:pointer;border:1px solid ' + (on ? '#b8860b' : '#555') + ';background:' + (on ? 'rgba(184,134,11,.25)' : 'rgba(255,255,255,.06)') + ';color:' + (on ? '#ffd75e' : '#999');
        b.addEventListener('click', () => { bot.cfg.atk = !bot.cfg.atk; saveCfg(); log('开关:' + label + ' → ' + (bot.cfg.atk ? '开' : '关')); });
        box.appendChild(b);
        const inp = document.createElement('input');
        inp.type = 'number'; inp.min = '1'; inp.step = '1'; inp.value = mul; inp.title = '伤害倍数,回车或点别处生效';
        inp.style.cssText = 'flex:1 1 30%;padding:3px 4px;font-size:11px;border-radius:5px;border:1px solid #555;background:rgba(255,255,255,.06);color:#ffd75e;text-align:center';
        inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (Number.isFinite(v) && v >= 1) { bot.cfg.atkMul = v; saveCfg(); log('开关:💥伤害倍数 → ' + v + 'x'); } else inp.value = bot.cfg.atkMul; });
        box.appendChild(inp);
        continue;
      }
      const on = !!bot.cfg[k];
      b.textContent = label + (on ? '·开' : '·关');
      b.style.cssText = 'flex:1 1 30%;padding:3px 0;font-size:11px;border-radius:5px;cursor:pointer;border:1px solid ' + (on ? '#b8860b' : '#555') + ';background:' + (on ? 'rgba(184,134,11,.25)' : 'rgba(255,255,255,.06)') + ';color:' + (on ? '#ffd75e' : '#999');
      b.addEventListener('click', () => { bot.cfg[k] = !bot.cfg[k]; saveCfg(); log('开关:' + label + ' → ' + (bot.cfg[k] ? '开' : '关')); });
      box.appendChild(b);
    }
  }
  function bossStatTxt() {
    try {
      const w = REFS.world, d = w && w.data;
      if (!d) return '(大地图数据待加载)';
      const n = (d.bosses || []).filter(b => b && b.hp > 0).length;
      let s = ' 场上 ' + n + ' 只';
      if (d.wboss && d.wboss.state === 'live') s += ' · 🐉世界首领存活!';
      return s;
    } catch (e) { return ''; }
  }
  // v6.13.26 vg 表:服务器接受率。累计 = vg/gathered(全种类采集,自开号累计);本次 = 脚本启动后新增部分的接受率(新增采集 ≥20 才显示,太少没意义)
  function vgLine() {
    if (typeof bot.vg !== 'number' || typeof bot.gathered !== 'number' || bot.gathered <= 0) return '—(等服务器回包)';
    let s = Math.round(bot.vg / bot.gathered * 100) + '%(' + bot.vg + '/' + bot.gathered + ')';
    if (typeof bot.vg0 === 'number' && typeof bot.gathered0 === 'number') {
      const dg = bot.gathered - bot.gathered0, dv = bot.vg - bot.vg0;
      if (dg >= 20) s += ' · 本次 ' + Math.round(dv / dg * 100) + '%(' + dv + '/' + dg + ')';
    }
    return s;
  }
  function renderPanel() {
    if (!bot.statEl || !bot.state) return;
    const st = bot.state, inv = st.inv, base = bot.stats.startInv || inv;
    const gain = (k) => { const d = (inv[k] || 0) - (base[k] || 0); return (inv[k] || 0) + (d ? '(' + (d > 0 ? '+' : '') + d + ')' : ''); };
    const out = minersOutLive();
    const moTxt = out === true || bot.moKnown === true ? '✅开' : (out === false ? '❌关' : '未知');
    const wallMax = st.shelter.max || (bot.live && REFS.game && REFS.game.shelter && REFS.game.shelter.max) || (st.shelter.lv ? Math.round(160 + 140 * Math.pow(st.shelter.lv - 1, 1.3)) : 0);
    bot.statEl.textContent =
      (st.phase === 'night' ? '🌙' : '☀️') + ' Day ' + st.day + ' 剩 ' + Math.ceil(st.left || 0) + 's ' + (bot.live ? '· 实时' : '· 存档') +
      '\nHP ' + Math.round(st.hero.hp) + (st.maxHp ? '/' + st.maxHp : '') + ' 饱食 ' + Math.round(st.hero.food) +
      ' 位置 ' + Math.round(bot.pos.x) + ',' + Math.round(bot.pos.z) +
      '\n💎钻石 ' + gain('gem') + ' 采完' + (bot.gemMined || 0) + '颗(毛) 🪙金 ' + gain('gold') + ' 🪵木 ' + gain('wood') + ' 🪨石 ' + gain('stone') +
      '\n📊服务器认采集 ' + vgLine() +
      '\n矿工 ' + workers() + '/20 战士 ' + soldiers() + '/8 外派 ' + moTxt + ' 老家 ' + st.shelter.lv + ' 级 兵营 ' + (st.barracks || 0) + ' 级' +
      (st.shelter.lv > 0 ? '\n城墙 ' + Math.round(st.shelter.hp) + (wallMax ? '/' + wallMax : '') : '') +
      '\n模式 ' + bot.mode + (bot.target ? ' 目标 ' + (bot.target.kind === 'home' ? '家' : (KIND_CN[bot.target.kind] || bot.target.kind)) : '') +
      '\n👹大怪 ' + (bot.cfg.boss ? '自动打·开' : '关') + bossStatTxt() +
      '\n后台保活 心跳' + (bot.keepAlive.heartbeatMs || '?') + 'ms 音频' + (bot.keepAlive.audioOn ? '开' : '关');
  }

  // ---------- 13. 启停与自启 ----------
  function start() {
    if (bot.running || bot.starting) return;
    bot.starting = true;
    ensureAudio();
    buildPanel();
    let tries = 0;
    const iv = setInterval(() => {
      tries++;
      const okLive = refreshLive();
      if (okLive || tries >= 40) {
        clearInterval(iv);
        bot.starting = false;
        if (!bot.state && !okLive) { poll().then(() => { if (bot.state) { bot.est.x = bot.state.hero.x; bot.est.z = bot.state.hero.z; } }); }
        bot.running = true;
        bot.startedAt = Date.now();
        // v6.13.7:重启必须真复位——旧 start() 不碰 mode/target/homeStay/busy,卡在 home 模式时 decide() 直接返回,重启等于没重启(2026-12-13 实测重启后仍站桩)。据点阶段/进场锁/卡住看门狗一并复位;大怪拉黑与次数保留,免得重启立刻重抢同一只。
        bot.mode = 'idle'; bot.target = null; bot.route = []; bot.homeStay = false;
        bot.busy = false; bot._busySeen_busy = 0; bot.postRt.phase = 'idle';
        bot.bossRt.fightBusy = false; bot.bossRt.cutRetry = null;
        bot.moveDesyncSince = 0; bot.stuckRt = null;
        releaseAll();
        try { localStorage.setItem('scb_auto', '1'); } catch (e) {}
        if (elBtn) elBtn.textContent = '⏹ 停止';
        log('Bot v' + VER + ' 启动' + (okLive ? '(实时模式:游戏状态直读)' : '(存档模式:未捕获游戏实例)') + ',资源点 ' + bot.nodes.length + ' 个'); // v6.13.27:版本号走 VER,不再写死
        bot.tickTimer = setInterval(tick, 100);
        decide();
      }
    }, 500);
  }
  function stop() {
    bot.running = false;
    if (bot.tickTimer) { clearInterval(bot.tickTimer); bot.tickTimer = null; }
    bot.busy = false; bot.bossRt.fightBusy = false; // v6.13.7:停下就释放忙碌标志,下次启动不再被旧 busy 卡住
    releaseAll();
    try { localStorage.setItem('scb_auto', '0'); } catch (e) {}
    if (elBtn) elBtn.textContent = '▶ 开始自动挖矿';
    log('Bot 已停止');
  }
  function boot() {
    buildPanel();
    let pref = null;
    try { pref = localStorage.getItem('scb_auto'); } catch (e) {}
    if (pref !== '0') start(); // v6.0:进页面自动开启,只有明确点过停止才不启
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
