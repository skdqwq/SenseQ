# 如何核对工程价值和实现差异

核对日期为 2026 年 12 月 20 日。本文记录可以复跑的工程实验、自有开发记录和相近公开项目，范围限于当时能查到的资料。[活动页](https://oshwhub.com/activities/ai-hardware-tool-ecosystem)与[主办方 FAQ](https://oshwhub.com/article/article_lmhssouw)是参赛要求的依据。最终认定由主办方作出。

## 需要解决的麻烦

工程师收到一块休眠电流超标的板，手里有原理图和电流表，尚不知道每个引脚或返回触点的状态。只按电流大小排序，会把阻值相同的支路混在一起。逐个拆件还可能改变本来的休眠状态。SenseQ 在动板前先判断，哪些不改变接线的电压观察有希望区分候选，哪些读数在仪表误差内仍无解。工程师需要给出边界和假设，核对真实板上能接触的点。

| 需要核对的风险 | 可以亲自检查的证据 | 目前的边界 |
|---|---|---|
| 只改界面 | 关掉浏览器，执行 `node isolation-test.cjs` 与 `node isolation-bench.cjs`。可直接核对[电阻网络](isolation-network.js)、[读数约束](isolation.js)和[测量决策](isolation-policy.js) | 核心在本地独立运行，不需要模型密钥 |
| 需求脱离实际 | 打开 [SQ02](examples/twin/SQ02/)，用 302 µA 演练相同电流的两条支路。核对[公开问题事后复盘](README.md)和[仪表原始数据出处](METER_DATA.md) | 有真实工程和公开采样。该板的电流、电压数值是演练，实物盲测仍为 0 / 3 |
| 无法说明提升 | [版本对照](validation/baseline-2.9.0.json)与[测量次数](validation/isolation-2.9.0.json)分别量化功能差异与选点效果。三键例遍历 6 个固定顺序，8 个状态总计从 14 次降到 8 次 | 熟悉公共点的人也只需 8 次。SQ02 的测量次数持平。没有把模拟次数换算成节省工时 |
| 套用演示答案 | `node verify-native.cjs` 在原生客户端检查 9 个工程、235 个引脚。新案例还逐一比较客户端与文件夹直读得到的完整候选和测点。[原生记录](validation/native-2.10.0.json)包含输入目录散列 | `.enet` 和文件夹直读不会额外运行客户端的检查。网页内置原图只用于定位 |
| 赛前成品改名 | [仓库元数据](https://api.github.com/repos/skdqwq/SenseQ)记录创建时间为北京时间 2026 年 12 月 20 日 05:21:55。[首笔本地提交](https://github.com/skdqwq/SenseQ/commit/3ff9a318ca8e08304c810ef4dcdfe223b858e6ce)为同日 02:24:25，随后保留[开发记录](https://github.com/skdqwq/SenseQ/commits/main/)和[素材来源](THIRD_PARTY.md) | 时间线可核查。格式生成工具、外部电路和波形另列来源，不将它们计为自研 |
| 与公开项目重叠 | 见下方资料与可执行的对照任务。重点看相同电流、未知负载状态、表内阻与误差约束下的分辨能力 | 公开说明只能覆盖已发表的功能。未公开申报、后续版本和未检出的项目仍可能重叠 |

## 反推如何避免第一笔读数误导

[2.9.0](https://github.com/skdqwq/SenseQ/commit/fdd9db1b0e0ff2bd687d975a798680cba0e67958)需先列出可能的负载值。2.10.0 增加连续阻值反推、检出界限和独立支路复核。工程师先输入同一供电边界的总电流、其余电流区间和误差，或只给电压。位置与阻值由电路和观测约束得出。没有读数也可比较修改阻值前后的电流、源阻抗和能看出的负载范围。

[两处耗电反例](LOADS.md)故意保留了一步会得到错误单解的输入。运行 `node reproduce-load.cjs` 看源网表、测点键和额外电压如何推翻它。对 400 组独立构造的单处负载，313 组在保证缩小范围的测量后只余一个位置。另在 87 组歧义中各补一次，19 组因此只余一个位置。其余结果见[构造记录](validation/load-2.10.0.json)。没有实物故障率或节省工时的数据。

## 同一份工程，两种任务

[2.8.0 提交](https://github.com/skdqwq/SenseQ/commit/d0a1782d87765ec3b41bb9c6939e4d3aba257b84)和 2.9 对相同输入的常规计算均得到 10 µA，并提示看 R1。这个数字只覆盖不依赖未知触点的电阻耗电。在 2.9 为这张网表补充独立的测量边界、仪表误差、其余电流范围后，测点功能同时保留两种解释，选择 TP3.1 与 TP2.1。读数依次换成 642、3297、1600 mV，得到不同返回支路和冲突三种结果。详见[工况和限制](ISOLATION.md)。

在仓库根目录，指定可信的旧版源码目录，运行 `node verify-isolation-change.cjs 旧版目录`。两次加载的原始网表字节相同，脚本分别调用两版的真实分析代码。没有给任何一版预先填写实际开关位置。旧接口中的总电流同样来自构造输入。该对照没有测人工工时或比较两版速度。

另外可以复制 [SQ02 网表](examples/twin/SQ02.enet)，只把 R2 的 Value 改成 19.1K，使用原工况重跑 CLI。这时仅剩 RET_SDA 低态相容。测试还包含误差导致不可区分、同电源约束冲突、读数过期、修改导出结论后重新导入，以及桥式网络变体。

## 相关公开工作

以下是资料声称的用途，未在同一组样机上对这些工具做性能排名。对应功能有交集。

| 公开工作 | 已有能力或研究 | SenseQ 本轮可核对的任务 |
|---|---|---|
| [嘉立创 EDA 原理图设计规则](https://prodocs.lceda.cn/cn/schematic/design-design-rule/)、[原理图检查](https://prodocs.lceda.cn/cn/schematic/design-check-drc/) | 按原理图规则发现违规并定位图元 | 在原生检查结果为零条的板上，用带误差的读数区分直流耗电路径 |
| [首板排障助手](https://github.com/CrescentDunes/eda-bringup-assistant) | 结合原理图、串口及测量反馈，选择有区分度的 I²C 模块故障检查 | 明确列出电阻与表负载方程，展示全部相容状态、读数区间和不能区分的状态对。无须模型推断 |
| [PCB 测点标注助手](https://github.com/09350935/pcb-testpoint-guide) | 从测量任务核对引脚、参考端并给出板图位置 | 当测量任务本身还未知时，比对多种观察的最坏剩余状态数。原理图引脚定位不能代替实物焊盘确认 |
| [LCEDA-Bringup](https://github.com/Wyy3119/lceda-bringup)、[BoardBringup](https://github.com/sanbeitixigua123/BoardBringup) | 首次上电点测流程、可测性与测试点安排 | 面向已经进入稳定工作状态的低功耗板，允许跳过不可达端点，用真实引脚重新选点 |
| [Power Budget](https://github.com/VinChan-Hi/Power-Budget)、[KiPIDA](https://github.com/easyeda/eext-kipida-integration) | 电源规划与直流电源完整性分析 | 在给定边界的总电流接近时，区分不同支路状态，核对表内阻改变读数的影响 |
| [Joulescope UI](https://docs.joulescope.com/en/software/joulescope_ui/meet_ui.html) | 电流、电压、功率等时间序列的采集与观察 | 结合电流记录分析周期活动，静态支路另从网表求解。仪表采集仍使用原工具 |
| [模拟电路诊断测试安排研究](https://link.springer.com/article/10.1007/s10836-017-5650-4) | 线性模拟电路中的故障诊断与测试安排已有研究 | 本项目交付嘉立创工程读取、端点可追溯、仪表误差、状态筛选与结果复验的工程实现。未主张首创测试点选择或电路理论 |

公开名称和描述初筛涉及 363 条 GitHub 仓库记录，又复核过 12 个相关仓库的说明。两个同名首板排障助手仓库展示相同的主要说明，表中只列一次。这些仓库不构成主办方的报名名单，不能证明绝对独创或预测获奖情况。
