# SenseQ 单板低功耗排障助手

#嘉立创EDA AI生态热身赛

**目标 20 µA，休眠时却量到 300 µA，先测哪一个引脚？** SenseQ 读取一块板的原理图、供电条件和可选的电流波形，列出最多三个优先步骤。每步给出位号、脚号、测量条件和能推翻假设的结果。改动一个条件、录入前后电压和电流后，工具重新排序并保留历史。

嘉立创 EDA 工具生态赛道 · CLI · 2.20.0 开发版

[万用表与示波器首测](BENCH.md) · [工作台上手](WORKBENCH.md) · [报名目标](application.txt) · [目标验收表](ACCEPTANCE.md) · [电阻损耗下限](LOSS_FLOOR.md) · [往返对照](DIFFERENTIAL.md) · [装配反查](ASSEMBLY.md) · [演示复现](docs/DEMO-2.14.md) · [仪表实测](METER_DATA.md) · [模型实测](MODEL_TEST.md) · [实板盲测](BLIND_TEST.md) · [操作与来源](ADVANCED.md) · [原理图复核](DESIGN_REVIEW.md) · [第三方资料](THIRD_PARTY.md)

**免安装试用**　下载并用浏览器打开 [offline/SenseQ.html](offline/SenseQ.html)。左侧按 `/` 搜索 21 个案例，或直接拖入一份 `.enet`。也可以选择直接含 `.eprj3` 和 `sch` 的工程目录。所有计算在本机完成。

![SenseQ 排查清单和可读数的电流波形](docs/workbench-2.19.png)

## 只有万用表和示波器，第一笔量哪里

- **还没焊**　打开 [SQ01 首测页](offline/FirstBoard.html)，用未装板的散件试分料。输入 `100k` 会同时标出 R6 和 R7。焊好后，按页面提示断电并取下跳帽，逐只核对阻值。可打印空白表格，单独导出录入记录。
- **单看分压点无法归因**　SQ01 在指定条件下，2.171 V 可由阻值互换或单只错值产生。把断电阻值与分压读数交叉复核，再决定重查哪只电阻。模型会保留多解和矛盾。
- **只拿到一个偏高的平均值**　打开 [工作台](offline/SenseQ.html)，导入 [SQ03 网表](examples/sync/SQ03.enet)。先区分 VIN 和 J2 下游。确认 DUT 电压后，可用万用表测 R6 压降，或导入[双通道电压演练 CSV](examples/sync/dual-synthetic.csv)。电压按时间积分，只换算 R6 本身的平均电流。

[接线、限制、CLI 复现和验收](BENCH.md) · [软件构造输入记录](validation/bench-2.20.0.json)。这些测试不计入独立实板盲测。

## 不知道芯片休眠状态，能先排除不可能的目标吗

首页点「用 SQ02 工程试一次」。页面从内置的工程入口和原理图页重新提取连接。目标为 150 µA，只有供电条件时，电阻下限约 9.89 µA。试填 TP3.1 为 `642 mV`，预览下限升至约 241.95 µA。点「加入本次试算」后，可核对为何只改 R1 仍然超标，再试改 R2，观察引脚电位假设如何改变结论。

[操作与复算](WORKBENCH.md) · [2.18 与 2.19 对照](validation/workbench-2.19.0.json)　另从相同的未配置工程目录导入，输入目标、电压和测点，任务按钮从 4 次减至 2 次，弹窗从 2 个减至 0 个。两版的计算凭据相同。

输入自己的网表或完整工程目录，也可以先只填目标和供电电压。结论限于唯一恒压输入、稳态无储能净释放、实装和误差满足所列条件的场合。演练值均为构造数据。可查阅[命令行、原理和边界](LOSS_FLOOR.md)及[可复现记录](validation/loss-2.18.0.json)。

## 怎么测一条支路，还不用拆掉其他负载

在 [装配反查页](offline/Assembly.html) 选 **SQ02　总线电压不足以定位**。SCL 上的 2657 mV 同时符合三种装法。点“录入往返电流或 CSV → 试填三次电流 → 记录并复算”。当其他负载的变化有独立依据限制在 2 µA 以内时，650 → 942.4 → 650.6 µA 把范围缩到 R2 与 R3 对调。把允许变化调大到 220 µA，会重新留下第二种解释。

再试“第二路稳定”和“第二路也切换”。两份记录里的电流一模一样，后者的 U1.5 却在第 12 ms 改变了状态，工具会请你先核对这个干扰。工程来自自制嘉立创原理图和 PCB，读数均为模拟输入。见[两份 CSV、计算条件与独立对照](DIFFERENTIAL.md)。

## 总电流正常，能发现两只电阻焊反了吗

打开 [装配反查页](offline/Assembly.html)，试试 SQ01。3.3 V 下，R2 与 R3 一上一下串联。互换 7.5 kΩ 与 3.9 kΩ，总电流几乎不变，分压点却会从约 1.13 V 变到 2.17 V。给出 299.47 µA 这笔演练电流，仍有 38 种解释。按焊盘图选出的红笔 TP3.1 和黑笔 TP2.1，输入 `2171` mV，只剩 R2 与 R3 对调。撤销后输入 `1129`，工具保留按图装配并建议检查另一条支路。

[复算这两种装法](ASSEMBLY.md)或运行 `node senseq.cjs --assembly examples/assembly/SQ01.enet out/check.html --config examples/assembly/start.json`。接入嘉立创原生工程可再核对实际 PCB 焊盘。读数均为演练输入。仅适用于可隔离的稳态电阻网络，不能单凭一次结果确定故障。

## 下单前，查位号、料号和合购数量

运行 `node bom-check.cjs 板子.eprj3 单板BOM.xlsx --order 采购单.csv`。离线读取嘉立创原生 BOM，先核对位号，再按编号合计。带 `--config` 时，阻值差异还会触发支路电流和压降复算。比如把两个串联电阻互换，总电流可能不变，各自的压降却变了。[合购、散件与错料复核](BOM.md)给出了可运行示例和适用范围。

如果配单工具把只用一颗的器件配成整包，先运行 `node procurement-test.cjs --show` 看模拟差异。通过 `node senseq.cjs --procurement --help` 查看[起购量、渠道号与购物车核对](PROCUREMENT.md)。可离线读取快照，也可明确启用已配置的立创商城 MCP 只读查询。

## 排障前，先分清测试笔记里的实测和估计

电池端和 USB 端分开测，固件更新后又测一次，复制读数时很容易拿错行。打开 [离线页](offline/SenseQ.html)，在“填写读数 → 从测试记录提取目标与实测”中粘贴按空行分组的中文笔记，或选取本地 TXT。每组显示目标、实测、换算单位和原文行号。测量范围不同、读数冲突或明确标注未实测时，先核对原文。

运行 `node note-model.cjs --scan examples/sleep-note.txt`，检查目标第 3 行、实测第 2 行，差额为 43 µA。直接筛查无需模型。也可让本地模型只选行号，数字仍从原文重算。[试用两组记录并比较旧版](MODEL_TEST.md)。

## 在本机复算视频里的六份报告

演示视频录制于 2.14.0。下载并完整解压源码，在根目录用 Node.js 24 或更高版本运行 `node reproduce-guide.cjs`。默认直读工程文件夹。有匹配的嘉立创 EDA 专业版 CLI 时加 `--native`，用原生图页和检查结果核对测点。每次新建 `build/guide-…` 保存输入哈希、报告与汇总。也可直接双击 [offline/SenseQ.html](offline/SenseQ.html)。

[输入、操作与逐项预期](docs/DEMO-2.14.md)包括三组可改变条件的演示。只移除合成波形中的额外脉冲，窗口外贡献从 19.93 µA 降至 0。分组频率减半、单组额外电量翻倍，两次均值都是 110 µA。最后核对 245 天分压预算，并在 240 天条件下只改 1 Ω 外部串阻，对比候选数如何从 1 变成 0。

## 只差 0.25 µA，还能达到待机目标吗

打开 [离线页](offline/SenseQ.html) 选择“分压与 ADC 采样 → 调整待机预算”，把 240 天改为 245 天。两只 30 kΩ 电阻通过纯电阻预算，计入采样端持续吸取的 1 µA 后，电池端却超出约 0.254 µA。工具标出整串允许区间、相邻 E24 组合和需要核实的漏电上限。再改成 260 天，连等比阻值区间都没有了。

[用嘉立创原图复算](RESERVE.md)会从 BT22 找到 R31、R32 和 U55.11，分别计算原值和试改值。用电条件均为教学假设。未填其余常态电流时给出其上限，实物仍需测量。

## 电流跳高时，哪条控制线还在工作

打开 [离线页](offline/SenseQ.html) 的“控制窗口外的耗电”，点“对照控制窗口 → 回到原理图”。SQ03 的 JP1.2 和 R6.1 分别接 Q1 的栅极与漏极侧。两路信号覆盖同一批活动，别把电量加两遍。还有一组约 19.93 µA 的平均贡献发生在两个信号都无效时，工具标出原始时间，提示先复核这一段。

[原生工程、同步测量与复算](SYNC.md)包含两项独立证据。SQ03 用自制嘉立创工程与合成波形验证引脚关系。另用公开 RP2040 仪表数据验证数字窗口和整窗电量，12 组起止序号全部复现。没有把两块板的证据混用。

## 唤醒间隔翻倍，平均电流为什么没降

打开 [离线页](offline/SenseQ.html) 的“周期唤醒排查 → 电流波形 → 演练同均值对照”。两次都是 110 µA。第二次每秒活动组数减半，单组电量却翻倍。清单会保留这条线索。点“导出逐组 CSV”可对照每一组的原始时间与额外电量。

再看“查看 7 份公开实测波形”中的 nRF5340 DK 120 B。按 2 ms 合并相邻片段，约 50.26 ms 的重复间隔覆盖 44 串、262 组活动，折合约 152.14 µA。合并间隔会影响组数，不能把结果当作中断次数。见[原始数据、条件、分组与差额计算](BURSTS.md)。

## 分压点只低了 20 mV，要不要继续查

打开 [离线版](offline/SenseQ.html) 的“同板高阻对照”。J28 两脚之间的 1828.46 mV 落在元件公差允许的范围里。加上同一块板已确认高阻时的 1848.61 mV，可以排除高阻。点“只移除该基准”，观察相同的待查读数为什么又会留下两种解释。[操作与复算](PAIR.md)包含命令行、原生工程、适用条件和 1500 组模拟对照。

## 不知道故障位置和阻值，也能开始查

打开 [离线版](offline/SenseQ.html) 的“同一电流，两条支路”，选“试一试未知阻值反推”。用 77.35 µA 的假设电流和 2559.3 mV 的读数，把四个可能位置缩到一个，得到等效阻值区间。然后试试[两处同时耗电的反例](LOADS.md)。第一笔电压会给出一个看似合理的错误位置，SenseQ 提醒再查另一条支路，帮你推翻这个解释。

`node reproduce-load.cjs` 会按报告给出的测点逐次生成独立的模拟读数和九份 CLI 报告。包含一处、两处、没有读数的投板前评估，以及 248 个器件的公开网表。方程、假设、歧义和验证数据见[反推方法](LOADS.md)。实物调试时还需核对供电、参考地、固件和仪表。

## 电流一样，怎么查到具体支路

打开 [离线版](offline/SenseQ.html) 的“同一电流，两条支路”。从 SQ02 的网表提取 4 个未知节点，枚举 16 种状态。假设电流表显示 302 µA，剩下两种可能。看看 SenseQ 选出的红、黑表笔，在电压框输入 642，筛选后再撤销，换成 3297。两次假设指向不同的返回支路。所有数字是教学输入。

再试“三按键共用采样点”。无需总电流读数，先判断这块板能否只测一次电压就分开 8 种状态。可以调大仪表误差、跳过接触不到的端点，或把网表中的 R83 改成和 R81 同值后重新导入，观察推荐是否改变。详见[选点依据、复现、失败与效率对照](ISOLATION.md)和[工程与差异证据](EVIDENCE.md)。

## 先试用，再接入工程

用浏览器打开 [offline/SenseQ.html](offline/SenseQ.html)，选择“同电压的两路供电”。点“在原图上对照”，看两路标着 3.3 伏的输出分别接哪颗灯，再看输入端经过哪只零欧电阻相连。只读网名不会合并两张网，也不会设置电压。

再选“指示灯分组”，把 STATUS_A 的导通占空比从 10% 调到 8%。在本例给定的压降和电阻公差下，双灯平均电流的上界从约 149.65 µA 降至 119.72 µA，低于本组的 120 µA 上限。两组原理图、公式、假设与复算命令见[同电压网名与指示灯](INDICATORS.md)。

用 Node.js 24 运行 `node reproduce-demo.cjs`，无需联网即可从公开案例重新生成[演示中的七份报告](docs/DEMO-2.7.md)。脚本会核对实际数值、输入摘要和两版接线差异。已连接嘉立创 EDA 时可加 `--native`，验证原生图页定位和原生原理图检查。

在离线页点“打开工程文件夹”，选择直接包含 `.eprj3` 和 `sch` 的目录。在“引脚与网络”按位号、脚名或网络查询相连器件，支持跨页切换。也可以直接拖入工程目录或 `.enet`。参见[支持范围和逐脚核对](PROJECT_FILES.md)。

自制教学波形请在 CSV 第一行写入 `# SenseQ: synthetic`。从 2.1.2 起，命令行和离线页会保留[合成演练标记](METER_DATA.md#合成波形)，方便把仿真和实物记录分开。

[待机预算](STANDBY.md) 用电池端电阻网络、可分配容量与周期负载反推平均电流上限。选择“分压与 ADC 采样 → 调整待机预算”，可查看电流与误差余量，试算唤醒间隔，并对比候选阻值。未知负载不会被当成测量值。

[关机复核](POWER_OFF.md) 用一份[原生演示工程](examples/power-off/SenseQ/)追踪主供电开关、常接电池分压和同网外部负载。选择“关机后的采样电位 → 关机复核”，可放大引脚，改变假设电位，核对扣除仪表负载后的净电流及其误差范围。

[分压与采样](DIVIDER.md) 可识别电池常接分压器，在电流、公差、总漏电与采样时间限制下筛选等比例改值。选择“分压与 ADC 采样 → 分压与采样”，更改采样周期，然后点击“对比方案”，核对源阻抗与误差余量。

[改版对比](REVISION.md) 可用两份网表或工程复核同一块板。选“改版对比 → 上拉改接电源 → 对照原图”，即可并排查看 R3.1 和 R4.1 改接前后的真实图页。仅有 .enet 时，使用位号、端点和数值对照。

[2.2 供电通路复核](PREFLIGHT.md#自动追踪供电通路) 会从原始网表寻找电池、触点、转换器与负载。选择“开关供电余量”示例，点“查看试算”，可对比两种电池电压下的输入电流下限、开关额定值和常接支路耗电。页面不会自动认定开关挡位或器件版本。

[2.1.1 投板前复核](PREFLIGHT.md) 会从电池两端查找始终相连的电阻通路，即使电池负端和逻辑地不同。输入电池电压可试算分压损耗。按手册指定供电端口和负载要求后，还可以复核串联开关的电流能力。

[下载完整 ZIP](https://github.com/skdqwq/SenseQ/archive/refs/heads/main.zip) 并解压，打开 `offline` 文件夹。三份页面可以双击离线使用，无需安装或登录。代码根目录的 HTML 为开发模板。

| 文件 | 用途 |
|---|---|
| `offline/SenseQ.html` | 排查板子。试用 21 个案例，拖入本机网表、交样 ZIP 或电流 CSV。退出前请导出需要留存的记录 |
| `offline/Assembly.html` | [装配反查](ASSEMBLY.md)。用电流和电压逐次排除错料、开路与跳帽未导通的可能，选择下一测点或下一工况 |
| `offline/Intake.html` | 准备盲测输入。提供方选 `.enet` 和对应工况，核对后导出只含精简网表及读数配置的 ZIP。先用“试填演练样例”走一遍 |

`node verify-offline.cjs` 从本次源码重新生成三份页面，在内存中逐字节比对下载版本。打开源工程 `.eprj3` 和封存盲测结果使用下面的 CLI。

## 安装与首次运行

安装 [Node.js 24](https://nodejs.org/)，下载并解压本仓库，在含 `senseq.cjs` 的目录打开终端。离线核心只用 Node 内置模块，不需要 npm 安装、API 密钥或 EDA 账号。

```sh
node --version
node verify.cjs
node senseq.cjs --demo out/demo.html
```

双击 `out/demo.html`。页内有 21 个案例。默认打开合成波形，点“演示一次复测”检查电流由 300 µA 变为 10 µA 的过程。再点“传感器断电 → 定位引脚”，可以在嘉立创原图中分别放大五个测点。

`node verify.cjs` 独立创建测试目录，运行规则测试、波形和固件解析、复测决策、模型接口模拟、四个本地模型保存记录的重评与 25 个 CLI 实例。所有输出都拒绝覆盖既有文件，重复运行单个例子请换文件名。

## 可运行测试案例

每个命令分别生成交互式 HTML、可恢复 JSON 和便于复核的 Markdown 排查单。实际工程 JSON 与 HTML 含网表、工况和读数，使用 `--locate` 时还含所选图页图像。分享前请检查敏感信息。

### 1. 上拉接常电域和改板对照

```sh
node senseq.cjs examples/domain-host/SenseQ.enet out/host.html --config examples/domain.json --markdown
node senseq.cjs examples/domain-local/SenseQ.enet out/local.html --config examples/domain.json --markdown
```

两份原生工程都通过原理图检查。给定 VHOST 为 3.3 V、VSENS 确认拉低至 0 V、总线高阻。首版应定位到 R3.1、R4.1 与 U2.3、U2.4、U2.6。开路估算 3.3 V，给定工况下的输入上限为 0.3 V。对照版只改变两个上拉电源端，原提示消失。把 VSENS 改为 `Z` 将得到待核实提示。不能把边界电流视为实测反灌电流。

### 2. 波形与固件交叉核对

```sh
node senseq.cjs examples/timed.cir out/timing.html --config examples/timed.json --current examples/pulse-simulated.csv --firmware examples/timer-simulated.cpp --use-current --markdown
node senseq.cjs examples/timed.cir out/compare.html --config examples/timed.json --current examples/pulse-simulated.csv --compare-current examples/post-simulated.csv --use-current --same-boundary --single-change --markdown
```

演练输入有 4 段完整活动，间隔 5 s。低电流段均值约 10 µA，活动额外贡献 290 µA。目标为 20 µA，原始超额为 280 µA。第一条命令应提示固件第 4 行的 5 s 定时设置。第二条显示对照均值 10 µA，并提示验证功能与重复性。两份 CSV 与源码片段均为合成样本，未证明真实唤醒原因。

### 3. 电阻压降与排查顺序

```sh
node senseq.cjs examples/standby.cir out/passive.html --config examples/standby.json --markdown
```

按给定 GPIO 偏置估算四条支路为 304.29 µA。首选 R4.1 与 R4.2，10 MΩ 电表预计读到约 1.055 V。点“试填演练读数”，记录 320 → 319 µA。两次读数各容许 ±2 µA，无法区分 1 µA 的变化。下一项应变成 R3，撤销后回到 R4。演练数据单独标记。

### 4. 公开工程复盘

```sh
node senseq.cjs examples/coreink.enet out/core.html --markdown
node senseq.cjs examples/okapi.enet out/okapi.html --markdown
```

CoreInk 公开原图的连接摘录应出现 U1.41 → R22 → U2.20 以及 USB_5V 的 U2.7 测点。Okapi 的 248 个器件来自 EAGLE 逻辑连接，首项应为 U32 的关断模式。两者均为事后复盘。初次筛查的遗漏与修正另存于 [筛查快照](validation/screen-frozen.json) 和 [Okapi 回归](validation/okapi-regression.json)。

### 5. 公开实测波形

运行 `node verify-meters.cjs --saved`，应核对 7 份电流记录、23,275,976 个采样点对应的已保存统计。打开演示页，点“查看 7 份公开实测波形”。nRF5340 DK 的 120 B 记录均值为 192.73 µA，电量最高的完整 100 ms 时窗位于 30.6–30.7 s。可按[原始数据验证方法](METER_DATA.md)下载文件并重新积分。报告保留短脉冲告警，数据不计入盲测。

## 连接嘉立创 EDA 专业版

![原生工程中的 SDA、SCL、VDDIO 和两处上拉接点](docs/pin-group.png)

**保持全在线模式**　当客户端报告 ONLINE，普通 `.eprj3` 分析和装配反查会直接读工程文件夹，保留全在线模式。指定 `--project-files` 可完全跳过客户端。两种直读方式都不运行原生 DRC 和飞线检查，也不获取新 PCB 的焊盘坐标。客户端已打开的云端工程可先导出 JLCEDA 格式的 `.enet`。

没有客户端时，下列命令可从本地目录直读基础原理图，再与已有导出逐脚核对。直读不会运行原生 DRC。多单元、层次模块、总线或其他装配变体请用原生导出。

```sh
node senseq.cjs examples/power-off/SenseQ/SenseQ.eprj3 out/files.html --project-files --config examples/power-off.json --markdown
node project-check.cjs examples/power-off/SenseQ/SenseQ.eprj3 --netlist examples/power-off/SenseQ.enet
node project-files-test.cjs
```

以下两条命令需要已处于半离线或全离线的嘉立创专业版。为避免打开本地文件改变运行模式，ONLINE 下的原生专用命令、`--locate`、`--pcb` 和 `.eprj2` 会提前停止。请保留完整工程目录和 `sch` 子目录。Windows 上默认按 PATH 查找 `lceda-pro.exe`，可用环境变量 `JLCEDA_BIN` 指定本机可执行文件。确认 `lceda-pro doctor` 的连接和版本匹配后执行下列命令。

```sh
node senseq.cjs examples/domain-host/SenseQ/SenseQ.eprj3 out/native.html --config examples/domain.json --locate --markdown
node verify-native.cjs
```

程序在独立会话中打开副本，等候原理图稳定，导出 JLCEDA 网表和原生检查，再关闭自己的会话。`--locate` 请求渲染所选图页，并按位号和脚号关联坐标。多页可用 `--page 图页UUID` 选择图页。受客户端版本或图页结构限制时，以报告中的实际读取范围为准。没有 EDA 的环境可用导出的 `.enet` 离线复核。

[十份原生回归](validation/native-2.17.0.json)记录实际版本、命令、图页、引脚数、检查条数、前后文件哈希核对和测点。投板前请独立检查原理图和 PCB。

## 用自己的板子

**收集故障板资料**　运行 `node intake.cjs out/intake.html` 生成可独立使用的交样页。提供方在本机选 `.enet`、按实际情况填电源和电流并检查分享范围。将交样页生成的 ZIP 拖入排障页即可查看。用 `node senseq.cjs B01.zip out/B01.html --freeze --markdown` 可同时锁定首轮建议。可先试填演练样例，操作、预期结果与隐私边界见[交样和盲测](BLIND_TEST.md)。下列步骤也可以直接处理本机原工程。

1. 把专业版导出的 `.enet` 拖到页面，或使用 CLI 读取工程副本。输入应为单块目标板，工具不会自动添加其他板子。
2. 点“设置工况”填写实际独立电源。休眠时不确定或高阻填 `Z`，只有确认被拉到地才填 0。点“填写读数”设置测量电源、目标、实测和仪表误差。
3. 可选导入带单位的 CSV 与固件片段。用 `--use-current` 明确把前段均值作为基准。`--same-boundary` 和 `--single-change` 分别确认前后同边界和单变量，两项不可代替实物确认。
4. 按清单测量。工程或工况改变后不沿用旧结论。点“导出记录”，下次导入该 JSON 恢复。CLI 可用 `--observations 记录.json` 将相同网表与条件下的复测记录纳入排序。
5. 未识别的芯片、外部驱动和未知电源必须核对手册及实物。未命中不能用于放行，避免为验证风险而主动复现越限工况。

## 复现边界

- 规则程序可独立使用。`node note-model.cjs --verify` 可离线复核 4 个本地模型的原始回复。Qwen3-1.7B 和 Ministral 3B 各通过三题，按提供方计 2 家。另两份失败记录保留在[实测说明](MODEL_TEST.md)。`models-test.cjs` 的 10 家云端接口模拟单列，未计入实测。
- 自建原生对照、公开设计复盘、合成 CSV 与实板盲测分开报告。可用 `node field.cjs --practice out/practice` 创建离线盲测记录页。尚未取得 3 份独立的实板盲测数据。
- 开发过程中保留原始提交。早期的原理图检查、手册和容差能力见 [设计复核记录](DESIGN_REVIEW.md)。本项目的正式立项目标以 `application.txt` 为准。
- 自有软件采用 [MIT](LICENSE)。原图资料、外部逻辑摘录、模板和 PDF.js 保留各自的许可与署名。
