# SenseQ 目标验收表

对应[正式立项目标](application.txt)与[赛事作品提交要求](https://oshwhub.com/activities/ai-hardware-tool-ecosystem)。本表按可复核的证据更新。“已验证”指在所列范围复现，不能据此推断任意芯片都适用。

| 目标 | 判定标准 | 验证方法与记录 | 当前结果 |
|---|---|---|---|
| 首板装配核对 | 识别可直测电阻，排除并联通路和非纯阻板，要求人工确认断电。用断电阻值减少分压歧义 | [操作与适用范围](BENCH.md)、[逐组软件记录](validation/bench-2.20.0.json)、`node verify-bench.cjs` | 32 组指定错装中，仅分压无一唯一，增加两笔合规断电阻值后 32 组均只留注入类型。16 组正常或等值互换不强行定位。未验证实板 |
| 有示波器、没有逻辑分析仪 | 两路电压与工程实际脚号绑定，按时基换算一只电阻的平均电流 | `node bench-test.cjs`、`node bench-ui-test.cjs`、[构造输入](validation/bench-2.20.0.json) | 48 组理想矩形波复算，覆盖两路调换、时间单位、稀疏与截断对照。仪表精度和各厂家文件格式另需核对 |
| 从工程到测点 | 同一份 SQ02 工程填入目标、电压和引脚电位，核对原网表及计算凭据 | [工作台复现](WORKBENCH.md)、[浏览器回放](workbench-ui-test.cjs)、[步骤和结果](validation/workbench-2.19.0.json) | 2.18 至 2.19，输入均为 3 项，任务按钮 4 次降至 2 次，弹窗 2 个降至 0 个。21 例共 164 个视图在三种宽度逐页检查，未计人工耗时 |
| 改值前评估损耗与采样 | 改值对照与重新导入的工程副本结果一致，原图不变，默认放开测点约束 | `node resistor-trial-test.cjs`、[原理图改值复算记录](validation/workbench-2.19.0.json) | SQ02 另假设 TP3.1 保持 642 mV，R2 改成 22 kΩ 后两条计算路径下限均为 105.874660303 µA。另核对 33 组分压改值。未验证实物 |
| 未知引脚状态下核对待机目标 | 从工程电阻网络反推必要电位，支持同工况补测及单阻改值排除 | [原理和用法](LOSS_FLOOR.md)、[11 组回放](validation/loss-2.18.0.json)、`node verify-loss.cjs` | SQ02 构造条件下，TP3.1 为 0.642 V 时，150 µA 目标已不可能达到。独立计算核对 1,200 个网络和 2,869 个可行电位。实板效果待验证 |
| 减少试算步骤 | 旧版与新版在浏览器导入相同 .eprj3 目录，分别填写目标与供电电压 | [对照脚本](loss-ui-test.cjs)、[点击记录](validation/loss-ui-2.18.0.json)、[步骤与范围](LOSS_FLOOR.md#如何复核) | 从目标与电压得到旧版标称电流需 4 次工具按钮操作。新版得到含公差的电流下限需 1 次。各填 2 个数，未测人工耗时 |
| 背景电流未知 | 同板往返三读数联合核对。能拦截恢复偏差和其他指定引脚同时改变 | [使用方法与算法](DIFFERENTIAL.md)、`node verify-delta.cjs`、[独立模拟记录](validation/delta-2.17.0.json) | 1000 组随机网络均保留注入解释，598 组唯一，402 组多解。300 组特意构造为相近分压的输入中，给出背景绝对范围时唯一 23 组，另给出 2 µA 变化上限时唯一 300 组。均为模拟 |
| 保持全在线模式 | ONLINE 时普通 .eprj3 转文件直读，原生专用选项在打开前停止 | `node online-mode-test.cjs`、[运行方式](README.md#连接嘉立创-eda-专业版) | 本机测试了原生客户端全在线模式下的文件直读、干扰拒绝和显式原生选项。前后模式一致，未创建新会话。目录直读没有原生 DRC |
| 整包起购与渠道编号 | 先核对工程净用量，再对照商城起购量与实际车内数量。不得只凭名称认定渠道料 | [使用和限制](PROCUREMENT.md)、`node procurement-test.cjs --show` | 22 行构造测试覆盖分批查询、千件起购与单件渠道、少配、未收录、型号冲突、金额与离线回放。真实购物车和账号资料未随库发布 |
| 装配反查 | 同电流的对调案例定位到两只电阻。读数重叠时保留歧义，建议下一工况 | [原始输入与复现](ASSEMBLY.md)、`node assembly-test.cjs`、`node verify-assembly.cjs`、[逐项模拟记录](validation/assembly-benchmark.json) | 1000 组随机桥式网络中，523 组得到唯一正确解释，477 组保留多解。SQ01 的 78 个标称模拟场景中，同样定位 73 个目标，电压读数由最佳固定顺序的 169 次减至 102 次。未做实物计时 |
| 焊盘核对 | 位号、脚号和网络完整对应，PCB DRC 通过且无飞线，才启用实板定位 | `node verify-assembly-native.cjs`、[原生焊盘记录](validation/assembly-pads.json) | SQ01、SQ02、SQ03 自制示例分别核对 29、32、42 个电气焊盘。三种输入的电路信息一致，源文件未改动。网表单独输入时仅显示电路路径 |
| 单板工程导入 | 读取完整 `.eprj3` 副本，取得网表和原生原理图检查，原目录不变 | `node verify-native.cjs`，[十工程记录](validation/native-2.17.0.json) | 已核对 10 个原生工程的 277 个引脚，原生检查均为 0 条，目录内容未变 |
| 文件夹直读与查线 | 按图页、符号与导线恢复网表，与原生导出按脚名、网络、位置对照 | [直读说明](PROJECT_FILES.md)、[对照记录](validation/project-files-2.6.0.json)、`node project-files-test.cjs` | 9 份示例 269 个引脚一致，未覆盖任意工程，直读没有原生 DRC |
| 离线网表 | 导出为 HTML、可恢复 JSON 和 Markdown，重复运行不误覆盖 | `node verify.cjs` | 已验证 25 组 CLI 输入 |
| 改版对比 | 同一个工况分别求解两版，验证缺件、断线或丢失模型时不会误报解决 | [说明](REVISION.md)、`node revision-test.cjs`、`node desk-test.cjs offline/SenseQ.html` | 两组原生改版和 42 组参数、网名变体回归通过。普通网表无原图坐标 |
| 同电压网名 | 按实际连接区分两路标注相同的电源，查出输入的共用路径 | [原图与复现](INDICATORS.md)、`node rail-names-test.cjs` | 核对独立电压、改名、零欧、未装、电感、直连电阻和型号误配。共用输入不会合并输出 |
| 同板高阻对照 | 只在高阻条件可确认时利用基准约束元件公差，复核无负载假设 | [原生工程与命令](PAIR.md)、[构造记录](validation/pair-2.11.0.json)、`node pair-test.cjs` | 同一批 1500 组模拟负载，能排除高阻的从 515 组增至 1359 组。另 1500 组空载对照均保留高阻，尚未实板统计 |
| 未知负载位置和阻值 | 由电流和电压反推等效阻值，单解后独立复核，读数矛盾时尝试独立分支 | [方法](LOADS.md)、[构造试验](validation/load-2.10.0.json)、`node reproduce-load.cjs --native` | 400 组单处输入中有限次保证缩小的测量后 313 组唯一，最多再补一次为 332 组。160 组两处、144 组桥式试验。均为合成或计算数据 |
| 未知负载状态下选测点 | 从工程提取支路，考虑表计负载和电阻误差，结合总电流与电压选下一针，发现矛盾读数 | [方法](ISOLATION.md)、[复算记录](validation/isolation-2.9.0.json)、`node isolation-test.cjs`、`node isolation-bench.cjs` | 2 个原生工程，216 个区间独立复算吻合，72 张桥式网表，144 个决策树对照。按键样例 8 个状态合计 8 次，逐触点 14 次，熟知公共点也只需 8 次。均为仿真 |
| 指示灯分组 | 找出两种串联顺序、低电平驱动和同脚双灯，试算电阻电流区间与导通上限 | [计算方法](INDICATORS.md)、`node indicators-test.cjs`、`node indicators-ui-test.cjs` | 120 组电路、5760 组极限参数复算，9 种视窗。手录支路与整板测量分开处理 |
| 持续漏电与选阻 | 将抽头电流折回电池端，区分 E24 无落点与上下限冲突，反推漏电上限 | [设计试算](RESERVE.md)、`node reserve-test.cjs`、[原图核验](validation/native-2.16.0.json) | 核对 1,200 组参数、109,136 组阻值及额外串阻边界。教学工程 245 天工况中，同一候选从余 0.246 µA 变为差 0.254 µA，未作实物测量 |
| 待机预算 | 按目标天数、分配比例与周期增量计算剩余电流，联动分压阻抗与误差 | [条件与复现](STANDBY.md)、`node standby-test.cjs`、`node standby-ui-test.cjs` | 7140 组脉冲与 7840 组周期反推对照。未验证整板续航 |
| 关机电位 | 追踪开关、分压两条通路，按相同测点和电表反推两组净电流 | [原理图与输入](POWER_OFF.md)、`node power-off-test.cjs` | 原生图页 20 个端点一致，640 组构造对照，无实物测量 |
| 电池分压 | 比较常接电流、源阻抗、误差与等比例改值，参考不明时暂停建议 | [输入与限制](DIVIDER.md)、`node divider-test.cjs` | 120 个网络与 960 个误差极限组合，含两版独立复算，尚未实测 |
| 跨域上拉 | A 指出 U2.3、U2.4 相对 U2.6 的供电关系，B 消除对应提示 | [A](examples/domain-host/)、[B](examples/domain-local/)，`examples/domain.json` | 27 脚中仅 R3.1、R4.1 的网络变化；浮空工况仍待核实 |
| 回到原图 | 识别脚号并定位当前页，能分别查看 5 个测点 | `--locate`、`planner-test.cjs`、[定位图](docs/pin-group.png) | 两张 27 脚、两张 34 脚原生图页均能匹配 |
| 串口和使能 | 寻找跨域收发及其与供电控制的关联，路径断开后撤回相关候选 | `node advanced-test.cjs`，`examples/coreink.enet` | 公开案例事后复盘，未量得内部电流 |
| 外设关断 | 定位 PAC1934 关断脚，关联低速控制与刷新线索 | [首次筛查](validation/screen-frozen.json)、[修正后结果](validation/okapi-regression.json) | 首筛遗漏，事后补规则，不能计入盲测 |
| 持续耗电 | 计算串联电阻、GPIO 偏置、仪表并联影响，分清不同测量电源 | `node triage-test.cjs`，`examples/standby.cir`、`examples/feather.enet` | 通过构造输入和公开支路复算，实板误差待测 |
| 电池两端与供电能力 | 自动识别独立电阻网络，发现端口连接变化或触点容量不足时给出对应结果 | [复核方法](PREFLIGHT.md)、`node preflight-test.cjs` | 96 组参数变体和开路、并联、桥式、触点路径对照通过。仅为电路计算和软件测试 |
| 供电通路自动追踪 | 不预填端点，检查两侧回流、旁路、共享负载。对比不同输入电压和转换效率 | [简化示例](examples/supply.enet)、`node supply-test.cjs`、`node desk-test.cjs offline/SenseQ.html` | 64 组改动网络名、位号和脚序的构造电路通过。版本、开关动作、额定值及同时负载需人工核实 |
| 同步引脚定位 | 由实际网表绑定控制引脚，分开核对单路、重叠、窗口外、边沿、未知与采样缺口 | [双通道复现](SYNC.md)、[公开实测对照](validation/sync-meter-2.13.0.json)、`node logic-test.cjs` | SQ03 三种读图路径复算一致，320 份随机记录逐微秒对照通过。另在公开 RP2040 记录上复现 12 组完整窗口的边界和积分 |
| 活动分组与前后对照 | 在合并间隔改变时核对组数和不变的电量，区别组频率与单组电量变化，保留其他活动 | [复现与局限](BURSTS.md)、[采样复算](validation/bursts-2.12.0.json)、[间隔对照](validation/cadence-2.12.0.json) | 7 份原始文件的组数和电量经 NumPy 校核，500 组随机积分、3500 份间隔构造对照。同均值演练中 75 µA 与 −75 µA 相抵，保留排查项 |
| 周期耗电 | 带单位 CSV 按时间积分，识别 5 s 周期，与固件行号对应 | `node timing-test.cjs`，`examples/timer-simulated.cpp` | 演练基线 10 µA，活动增加 290 µA，均值 300 µA |
| 公开仪表记录 | 大文件流式导入，单位确认，电量积分与等长时窗定位 | [七份真实采样与独立复算](METER_DATA.md)，`node verify-meters.cjs --saved` | 已复核 23,275,976 个点，七份都保留短脉冲告警，14585A 的秒、安培单位由使用者确认 |
| 单变量复测 | 先给出 1～3 步，输入电压和电流后按证据调整，不把多项操作直接归因 | `node triage-test.cjs`，`planner-test.cjs` | 验证误差、撤销、历史、条件变化和恢复；不累加各次试验差值 |
| 读数原文复核 | 按组列出可核对的目标和实测。跨批次、跨范围和推测读数不得填表 | `node notes-test.cjs`、`node notes-ui-test.cjs`、[旧版对照](validation/notes-change-2.15.json) | 18 条构造反例被允许进入人工确认的数量从 12 降至 0。另测 720 组措辞与单位、38 种无效输入。未做真实笔记统计 |
| 选配模型 | 同一版本同一输入，记录真实厂商、版本、命令、预期、原始输出和重新评分 | `node note-model.cjs --verify`，[样例、命令与证据](MODEL_TEST.md) | 四个本地模型中两家通过三题，另外两个版本有失败记录。十家云端接口模拟不参与计数 |
| 交样与接收 | 从 `.enet` 精简字段，填写分开计量的读数，预览后导出，拖入 ZIP 或命令行直接锁定 | `node intake-test.cjs`、`node intake-ui-test.cjs`、`node verify-practice.cjs`、[交样方法](BLIND_TEST.md) | 17 个网表工况的电气结果和排查顺序一致，6 种视窗测试通过。网络名和器件属性仍需人工核对 |
| 实板盲测 | 至少 3 个已知故障，在揭晓根因前固定输入和前三项 | [本地记录器](BLIND_TEST.md)、`node field-test.cjs` | 首轮冻结、测量记录、结果复核和排除重复案例已验证。实际样机 0 / 3 |
| 演示与提交 | 输入、操作、结果、异常处理、复现和限制均可见，README 和视频简介均含统一话题 | [逐步复现](docs/DEMO-2.14.md)、[视频检查记录](validation/video-2.14.json)、[中文字幕](docs/demo-2.14.srt) | 本地视频 168.80 秒、1080p，完整解码 4220 帧，核验 28 段配音和字幕。`node reproduce-guide.cjs` 与 `--native` 两种模式均完成六份报告。尚未发布视频或提交最终作品 |

## 浏览器回归

安装 Playwright 和对应 Chromium 后，使用已生成的 HTML 运行。也可通过 `PWBIN` 指定本机 Chromium 可执行文件。测试只读本地样例，截图和导出记录写入新的 `build` 子目录。

```sh
node senseq.cjs --demo out/test-desk.html
node desk-test.cjs out/test-desk.html
node planner-test.cjs out/test-desk.html
node notes-ui-test.cjs out/test-desk.html
node intake-ui-test.cjs
node assembly-ui-test.cjs offline/Assembly.html
node assembly-delta-ui-test.cjs offline/Assembly.html
node field-ui-test.cjs
node meter-ui-test.cjs out/test-desk.html
node bursts-ui-test.cjs out/test-desk.html
node logic-ui-test.cjs out/test-desk.html
node project-ui-test.cjs out/test-desk.html
node standby-ui-test.cjs out/test-desk.html
node indicators-ui-test.cjs out/test-desk.html
node isolation-ui-test.cjs out/test-desk.html
node loss-ui-test.cjs out/test-desk.html
node workbench-ui-test.cjs out/test-desk.html
```

第一个脚本复核 21 个演示案例、原有设计复核、旧记录恢复、移动端和错误输入。第二个脚本额外覆盖波形关联、错误假设降级、原生测点、演练隔离、跨工况存档、候选原文校验及 5 种视窗宽度。第三个浏览器脚本检查笔记切换、异步读取、原文隐私和四种视窗。后续脚本验证交样 ZIP 往返、盲测记录、公开仪表波形、工程文件夹、待机预算、网名对照、指示灯分组与测点筛选。要测试七个完整原始文件，请按 [METER_DATA.md](METER_DATA.md) 增加仪表目录参数。
