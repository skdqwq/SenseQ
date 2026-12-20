# SenseQ 单板低功耗排障助手

打开解压后的 `SenseQ-Pro.html`。本地命令行入口是 `senseq.cjs`，旧版设计复核页面为 `SenseQ.html`。用户只需提供当前这一块板。默认不会把其他板的器件并入当前网表。

## 第一次排查

1. 选“传感器断电”。在设定的休眠状态，主控电源仍为 3.3 V，BME280 的 VSENS 为 0 V。先看 U2 的 3 脚和 4 脚，再沿 SDA、SCL 找到 R3、R4。工具显示的开路电压和限值用于识别风险，不能把边界电流当成实测回灌电流。
2. 对比“上拉随电源关断”。只有 R3、R4 的电源端不同。此时原来两条上拉路径消失。若外设供电是浮空、还有别的上拉或主控仍在驱动，须重新提供条件。
3. 选“周期唤醒排查”看电流预算。用 `examples/pulse-simulated.csv` 练习电流记录。该合成记录在 20 秒内有 4 次脉冲，间隔 5 秒，基线约 10 µA，按时间积分的平均值约 300 µA。这时先核实周期活动，比先拆分压电阻更有价值。脉冲出现不能单独证明 MCU 被唤醒。
4. 选“关机后仍耗电”复盘公开记录。展开路径，核对两端引脚、串联元件、电源网和使能控制。记录修改前后同一个节点的电压、同一量程下的电流和观察时间。若同时改了关机策略和引脚状态，无法把电流变化单独归因于某一引脚。
5. 用页面下载记录。重新载入 JSON 可恢复排查状态。自行导入工程时先核对识别范围、供电状态和 GPIO 条件。修改前记录基准数据，每次只改变一个可控条件。保留测量不确定度。未经电路确认，避免直接短接、强拉或向断电芯片引脚施加电压。

## 命令和输入

安装 Node.js 24，在解压目录执行。导入 `.enet`、有限的 SPICE 文本和使用内置样例均无需安装其他包。原生工程读取要求本机已安装可用的嘉立创 EDA 专业版及 CLI，详见 README 的原生工程说明。CLI 自动拒绝覆盖现有输出。

```sh
node senseq.cjs --demo out/desk.html
node senseq.cjs examples/domain-host/SenseQ/SenseQ.eprj3 out/board.html --config examples/domain.json
node senseq.cjs examples/domain-local/SenseQ/SenseQ.eprj3 out/compare.html --config examples/domain.json
node senseq.cjs examples/domain-host/SenseQ.enet out/netlist.html --config examples/domain.json
node senseq.cjs examples/standby.cir out/logger.html --config examples/standby.json --current examples/pulse-simulated.csv
node senseq.cjs examples/okapi.enet out/okapi.html
node senseq.cjs examples/risk/SenseQ.enet out/regulator.html --config examples/conditions.json
```

- 实际工程以 `.eprj3` 及其完整目录为输入。工具在工程副本上读取原理图网表与检查结果。多页工程注意核对页范围，可指定 `--page 页面UUID`。原生 CLI 的登录与联网行为取决于本机客户端。浏览器页面直接接收导出的网表，不能从网页直接控制编辑器。
- `rails` 记录正常供电，`sleep` 记录休眠供电，电压单位 V。0 V 代表已知为零，浮空状态不能按 0 V 处理。`meterNet` 是电流表所在的电源网，`budgetUA` 和 `errorUA` 分别是目标与测量误差，单位 µA。使用 `examples/standby.json` 中的 `bias` 时请换成实际状态和阻值。
- CSV 表头示例为 `time_ms,current_uA`。时间严格递增。按前一个采样值保持到下一时间戳积分，末点不外推。警惕采样率不足、缺失区间和测试仪自动换挡。完整的[大文件、PPK2 和 14585A 支持说明](METER_DATA.md)包括窗口选择和质量提示。
- `errorUA` 对应每次读数的绝对误差。比较两次测量时，先将两次的绝对误差上限相加。过去 `experiments[].error` 中保存的整次变化容差仍按原值读取。判定落在浮点舍入边缘时，使用上报数字的十进制表示复核，原始波形与积分不变。
- 低于目标的读数仍需计入单次误差。目标 20 µA、读数 19 µA、误差 ±2 µA 时会提示复测。未知高阻接口仍保留待核实项。与内置两条演练轨迹逐点相符的 CSV 会归为演练，即使已改文件名、平移时间轴或更换单位。该标注不能证明其他输入来自实物，真实记录若恰好与演练相同，请保留原始文件并扩大采样窗口复核。
- `--firmware 路径.cpp` 接受一个不超过 3 MiB 的源文件，给出匹配到的行号及类别。仅扫描文本，不执行固件，不证明宏展开、分支可达、寄存器设置成功或电源已经关断。
- 核心分析默认在本地运行。`--lcsc` 经已连接的嘉立创 EDA 按物料编号查询系统库，`--manuals` 重新核验已适配的手册。两项均为可选的联网复核，详见 [设计复核](DESIGN_REVIEW.md)。手册解析限已适配的版本。PAC1934 的资料是另行人工核对的。整份 HTML 和可恢复的记录可能含原理图连接及工程信息，外发前请检查内容。

## 验收记录

| 用例 | 可核查的预期结果 | 证据 |
|---|---|---|
| 两份原生跨电源域工程 | 两份原生检查均通过。常供电上拉产生两处复核提示，切换到随电源关断的上拉后为零 | `validation/native-2.5.0.json` |
| 两份原生稳压工程 | 标称 4.389 V 和 3.2945 V，原生检查均通过 | 同上。只代表给定模型与工况 |
| 嘉立创《波形变换电路》 | 芯片端 5 V 时偏置 2.5 V。8 V 时标称 4 V，独立 1% 电阻公差下最低 3.96 V，局部所需供电下限约 8.081 V。输入未知时保留待确认 | `validation/wave-margins.json`。原示例另有 ATTRMATCHCODE 提示 |
| 线性网络 | 56 个固定随机种子的电阻网络，共 2664 个节点，与 NumPy 独立解对照 | `crosscheck.py`、`validation/crosscheck.json` |
| 七个公开工程 | 在单一电池节点假定 4.2 V 时，三份分别识别 10.5、21、21 µA 的电阻支路。其余四份未识别到目标支路，实际电流未知 | `validation/public-inputs.json`、`validation/public-results.json` |
| 先保存预测、后核对公开讨论 | 初版 Okapi 的候选遗漏了 U32、C0 和 C1。补充规则后能列出对应线索。讨论缺少可以确认根因的同条件实测记录 | `validation/screen-frozen.json`、`validation/okapi-regression.json` |

```sh
node test.cjs
node advanced-test.cjs
node models-test.cjs
node desk-test.cjs SenseQ-Pro.html
```

前三项使用本地数据。网页测试需要 Playwright 和 Chromium，可通过 PWBIN 指定浏览器路径，覆盖 15 个示例、4 种宽度、电流文件、固件线索、保存重载及异常输入。额外复算可用 Python 3 与 NumPy 运行 `crosscheck.py`。将 `validation/public-inputs.json` 中的文件按原文件名下载到 `refs` 后可运行 `node verify-external.cjs refs`，脚本先校验摘要，再调用 Python 3 转换平面 EAGLE 网表。PYTHON 环境变量可指定解释器。图纸转换未覆盖任意层次设计及所有装配变体。

## 模型与实板验证的边界

`node models.cjs --list` 列出 10 个拟接入厂商。`node models.cjs --prompt out/task.txt` 导出固定任务，`node models.cjs --score reply.json` 在本地评分。`node models.cjs --live 厂商ID 模型ID out/result.json` 需要对应账户和环境变量，可能计费。`--advice` 仅在用户主动提供已核准摘录时发送材料。离线适配测试通过不能计为真实模型成绩，本包没有附带任何付费模型实测通过记录。另有[本地模型提取工况实测](MODEL_TEST.md)，可用 `node note-model.cjs --verify` 复核。

当前重点是解释路径、提供待测条件和记录对照。没有实现任意电路或任意芯片的可靠诊断。真实实板盲测仍待开展，建议先用三块未参与规则开发的已知故障板，由独立人员保存答案，记录前三项建议是否覆盖根因、测点数、用时、误报和复测结果。相同测量边界下才比较改动前后电流。将初版预测与后续修订分开保存。

## 资料与署名

- [M5Stack CoreInk 原理图](https://m5stack.oss-cn-shenzhen.aliyuncs.com/resource/docs/schematic/Core/coreink/coreink_sch.pdf) 的电源控制和串口局部连接由人工整理，见 `core-facts.cjs`。结合[现场讨论](https://github.com/3DJupp/3310-eink/issues/14#issuecomment-6675917707)与[软件改动](https://github.com/3DJupp/3310-eink/pull/16)事后复盘。报告中的约 1.16 mA 到约 1 µA 涉及整体关机策略变化，尚无对应的改后电源节点实测电压。
- [NorthernWidget Okapi](https://github.com/NorthernWidget/Project-Okapi/tree/b4032d4910b64ccfc178d552618d53bd5e04cf68) 仅保留器件和逻辑连接事实，按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供。参考[讨论 37](https://github.com/NorthernWidget/Project-Okapi/issues/37)、[讨论 54](https://github.com/NorthernWidget/Project-Okapi/issues/54)、[固件片段](https://github.com/NorthernWidget/Okapi_Library/blob/9b4df75abf556b5423e5c41ba8758f6439104ce3/src/Okapi.cpp#L364-L377)和 [Microchip DS20005850E](https://ww1.microchip.com/downloads/aemDocuments/documents/OTH/ProductDocuments/DataSheets/PAC1931-Family-Data-Sheet-DS20005850E.pdf)。这些是设计改进线索，模式典型电流不能直接代表整板。
- Adafruit HUZZAH32 的分压连接摘录按 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) 提供。原图链接及摘要见 `examples/feather.enet`。SparkFun Qwiic Mux 与 Scale 的连接摘录按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供，来源及具体版本见 `mux.json`。第三方资料保留各自权利。
