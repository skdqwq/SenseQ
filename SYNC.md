# 控制信号已经关了，为什么电流还会跳高

用同一采样时钟记录电流和数字电平，核对耗电发生在什么时候、控制线接的是哪只脚、哪些活动仍无法由这些信号解释。适合检查无线收发使能、外设电源开关、任务标记和周期负载。普通两列 CSV 可先用[活动分组](BURSTS.md)定位回看时间。

## 先试 SQ03

在 [SenseQ 离线版](offline/SenseQ.html) 选择“控制窗口外的耗电”，点“对照控制窗口”，再点“回到原理图”。波形下方的 D0、D1 条带表示各自的**有效区间**，高、低极性可不同。

[嘉立创原生工程](examples/sync/SQ03/)和[原生网表](examples/sync/SQ03.enet)来自同一块自制教学板。电流按 DUT 支路统计。输入 CSV 是[合成的双通道记录](examples/sync/SQ03-synthetic.csv)，包含单独加入的脉冲负载。图纸真实、波形为演练，尚无该板实物读数。

| 采样通道 | 原理图实接点 | 仅按网表推导的关联 |
|---|---|---|
| D0，低有效 | JP1.2，GATE | 同网 Q1.1 和 R5.2 |
| D1，高有效 | R6.1，LOAD | 同网 Q1.3 |

在 3.3 V 的演练里，常接电阻 R1 贡献 10 µA。每 1214 个采样间隔中的 107 个有 3300 µA 负载，两路信号同时有效。另 22 个间隔出现独立的 1100 µA 额外负载，两路均无效。原始均值约 320.791 µA。**最值得查的时间从文件起点后 0.634095 s 到 0.649341 s**。它属于未被这两路信号覆盖的活动，不能把该处电流直接归给 Q1。

| 按前段整段折算 | 平均贡献 |
|---|---:|
| 低电流段均值 | 10.00 µA |
| 两路共同有效，去掉边沿 | 285.42 µA |
| 两路均无效 | 19.93 µA |
| 边沿附近 | 5.44 µA |
| 合计 | 320.79 µA |

在“指定数字通道与测点”中将 D1 的测点留空、边沿保护填 0 后重算，原来的共同有效部分和部分边沿电量会合到 D0，额外贡献约 290.86 µA。窗口外的电流仍约 19.93 µA。把 D1 填成 Q1.1 则会被拒绝，因为该脚与 D0 的 JP1.2 同网。

## CLI 复现

```sh
node senseq.cjs examples/sync/SQ03.enet out/sync.html --config examples/sync.json --current examples/sync/SQ03-synthetic.csv --logic D0 JP1.2 low --logic D1 R6.1 high --gates-csv --use-current --markdown
node senseq.cjs examples/sync/SQ03/SQ03.eprj3 out/folder.html --project-files --config examples/sync.json --current examples/sync/SQ03-synthetic.csv --logic D0 JP1.2 low --logic D1 R6.1 high --markdown
node senseq.cjs examples/sync/SQ03/SQ03.eprj3 out/editor.html --locate --config examples/sync.json --current examples/sync/SQ03-synthetic.csv --logic D0 JP1.2 low --logic D1 R6.1 high --gates-csv --use-current --markdown
```

第一、二条只需要 Node.js 24，第三条需要[匹配的嘉立创 EDA 客户端和 CLI](PROJECT_FILES.md)。`--logic` 指定数字通道、本板位号.脚号和有效电平，可以重复。`--edge-us` 指定边沿两侧分别保留的微秒数，默认取典型采样间隔。`--use-current` 另行确认波形均值是否用于排查。质量告警仍会阻止应用。

`--gates-csv` 导出每个通道各自的整窗记录，最多 50000 个窗口。下标从 0 起算，对应当前截取范围。起止秒数相对原文件起点。整窗按左闭右开区间积分，含低段基线和边沿，不扣其他通道。起点或终点不完整、相邻电平未知时会标记 `boundary_or_unknown`。**两路整窗积分可能重叠，不要直接相加。**

## 换自己的记录

- 同一 CSV 内保留带单位的时间、电流列和 D0～D7 中的一列或多列。例如 `time_us,current_uA,D0,D1`。也支持 `Timestamp(ms),Current(uA),D0-D7`。合并字段左端是 D0，保留全部 8 位。每位用 0、1、X 或 -。同时含合并列和独立列时逐行核对一致性。格式参考 Nordic 的[导出选项](https://github.com/nordicsemi/pc-nrfconnect-ppk/blob/553f70786be4992419061999db3affdbafccb8e3/doc/docs/overview.md)与[导出实现](https://github.com/nordicsemi/pc-nrfconnect-ppk/blob/553f70786be4992419061999db3affdbafccb8e3/src/actions/exportChartAction.ts)。
- 单文件限 256 MiB 和 800 万个采样间隔。只使用同一次采集的通道，未接数字线的列应留作未映射。请核对参考端、接点、电平阈值、硬件时延、测量边界和信号极性。不支持把不同设备独立导出的两条时间轴直接拼接。
- 打开本板工程后导入 CSV，按实际接线选通道，手录时确认接线和时基。网表能核对引脚与网络关系，无法验证真实接线或真实控制极性。同网点不重复分配。只对丝印以 Q 开头、具有独立 G、D、S 三脚的器件提示栅极和漏极的关联。没有据此推断晶体管一定导通。
- 如果同时导入前后两份记录，同步接线只绑定前段。重新指定窗口或阈值会重算同步积分。保存的 JSON 包括电量和时序摘要，不包含原始流。重新分组或导出整窗请再次导入原始 CSV。
- 本地输出可能含网表、图页和文件名，分享前请检查。不要将用户工程或含个人信息的测量记录误作公开演示材料。

## 怎样避免重复或过度归因

对每个采样间隔使用前值保持，末行只提供结束时刻。所有互斥区域的时间与带符号电量都须回加到原始值。阈值以上的额外电量使用[活动分组](BURSTS.md)相同的低段基准。整段均高于阈值时仅提供时长和总电量。

1. 间隔超过典型间隔的 5 倍时先列为采样空缺。任一选定信号为 X 或 - 时列为未知。两者不归入控制窗口。
2. 在其余联合电平不变的区间两端各扣一段保护时间，含记录首尾，保护区重叠时仅计一次。可使用小数微秒。保留区间内按实际电平组合分账，分别显示单路、多路、全部无效三类。
3. 同时复算不留保护和双倍保护两种情况。若窗口外增量减少超过 20%，优先提示复核时序。门槛用于选择排查顺序，不能取代仪表的延迟标定。一直有效、一直无效或从未有共同无效时段时也要复核信号条件。
4. 通道只反映时间关系。只改变一个可验证的任务或控制条件，保持供电和负载边界，记录功能是否完整，再比较。

## 验证范围

```sh
node logic-test.cjs
node logic-ui-test.cjs
node verify-native.cjs
```

[原生记录](validation/native-2.13.0.json)核对了 10 个工程、277 个引脚。SQ03 用客户端导出、工程文件夹、保存网表三种路径复算同一份输入。另用 320 份合成记录、1,617,113 个微秒小段独立复核重叠、边沿、未知电平和电量守恒。网页回归需要 Playwright 与 Chromium。

### 独立的公开 RP2040 实测

用 victorstoica114 的 [energy-profiling](https://github.com/victorstoica114/energy-profiling/tree/0e1498d2b6c41f44d1ff37b6a3c72993699ad417) 中一份 RP2040 原始记录，检验 D0 高电平窗口的起止位置与带符号整窗积分。先从原始 CSV 识别，再读原作者的结果。6,570,496 个采样点中的 12 组完整窗口与原作者标注的起止序号全部一致。最大相对电量差小于 10⁻⁹。[本次复核记录](validation/sync-meter-2.13.0.json)只列输入指纹和核对结果。全段存在负样本，原质量提示保留。没有将这份数据绑定到 SQ03，也没有据此评估根因命中率。

从固定版本下载[原始采样](https://github.com/victorstoica114/energy-profiling/blob/0e1498d2b6c41f44d1ff37b6a3c72993699ad417/captures_common160/rp2040/20260911T164516.965859Z_rp2040_001/capture.csv)和[原作者分析](https://github.com/victorstoica114/energy-profiling/blob/0e1498d2b6c41f44d1ff37b6a3c72993699ad417/captures_common160/rp2040/20260911T164516.965859Z_rp2040_001/analysis/capture.analysis.json)，保持原文件名放入 `refs/rp2040`。CSV 应为 245,522,847 字节的完整文件，不能使用 Git LFS 指针。两份第三方文件均不随工具分发。

```sh
node verify-sync.cjs refs/rp2040/capture.csv refs/rp2040/capture.analysis.json out/rp2040-checked.json
```
