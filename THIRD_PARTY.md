# 第三方资料与适用许可

[MIT 许可](LICENSE)适用于本项目自有软件。下表资料仍按各来源的许可或权利声明使用。器件名称、厂商名称仅用于说明出处和兼容性。项目未获得这些厂商的官方背书。

| 文件 | 原始来源和改动 | 声明 |
|---|---|---|
| `validation/sync-meter-2.13.0.json` 与 [同步核对](SYNC.md) | [victorstoica114 / energy-profiling](https://github.com/victorstoica114/energy-profiling/tree/0e1498d2b6c41f44d1ff37b6a3c72993699ad417) 的 RP2040 采样与窗口参考。另依据 [Nordic 导出格式](https://github.com/nordicsemi/pc-nrfconnect-ppk/blob/553f70786be4992419061999db3affdbafccb8e3/src/actions/exportChartAction.ts) 独立实现 CSV 解析 | 仅发布输入指纹、复算脚本和核对结论。不分发外部 CSV、第三方分析文件或导出工具源码 |
| `validation/meter-*.json`、`validation/bursts-*.json` 与离线波形浏览 | xaver-zak 的 [OpenThread Sleepy End Device 数据集](https://github.com/xaver-zak/openthread-sleepy-device-power-consumption/tree/a3daa2934e9096a821c4158ce92ae907c8236561)。按时间积分，从原始 CSV 提取包络、统计、等长时窗、越阈分组和重复间隔线索。原始文件未随包分发 | [CC BY-SA 4.0](licenses/CC-BY-SA-4.0.txt)，[复核方法与单位条件](METER_DATA.md) |
| `examples/okapi.enet` | [NorthernWidget Project-Okapi](https://github.com/NorthernWidget/Project-Okapi/tree/b4032d4910b64ccfc178d552618d53bd5e04cf68) 的 `Hardware/Okapi.sch`，用 `eagle.py` 转成引脚和网络关系，省略图形与布局 | NorthernWidget，[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `examples/feather.enet` | [Adafruit HUZZAH32 ESP32 Feather](https://github.com/adafruit/Adafruit-HUZZAH32-ESP32-Feather-PCB/tree/e23514c6f9e124a60f9d1de6567c791561b43e73)，仅保留电池采样支路的逻辑端点 | Limor Fried / Ladyada for Adafruit Industries，[原始说明](licenses/Adafruit-HUZZAH32-README.txt) 和 [CC BY-SA 3.0](licenses/Adafruit-HUZZAH32-license.txt) |
| `mux.json`、`external.json` | SparkFun Electronics 的 [Qwiic Mux](https://github.com/sparkfun/Qwiic_Mux_TCA9548A/tree/5f1e44bd72012911e0cdbca28fbb848afd1cbaaf)、[Qwiic Scale](https://github.com/sparkfun/Qwiic_Scale/tree/ab136d756a781f9ff104c225318d1604af385aac) 与各 JSON 中的源文件。整理上拉、跳线与连接关系，省略图形与其余功能 | [SparkFun 许可](licenses/SparkFun.md)，硬件内容按 [CC BY-SA 4.0](licenses/CC-BY-SA-4.0.txt) 共享 |
| `examples/coreink.enet` | 据 [M5Stack CoreInk 原图](https://m5stack.oss-cn-shenzhen.aliyuncs.com/resource/docs/schematic/Core/coreink/coreink_sch.pdf) 独立整理局部连接事实。匿名节点依用途命名，未嵌入原图或原版式 | 仅复盘串口、开关及供电控制关系。现场现象来自[公开报告](https://github.com/3DJupp/3310-eink/issues/14#issuecomment-6675917707) |
| `examples/bias.enet` | 嘉立创 EDA《波形变换电路》局部偏置支路，按三只元件的关系重新编写 | 仅验证分压计算，不分发原工程 |
| 自建原理图样例 | 基础格式由 [easyeda-eprj3-skill](https://github.com/easyeda/easyeda-eprj3-skill/tree/93c2598e19ca433f833a32ad727aaaf3543c37ac) 生成，器件、网络、对照工况由本项目设计 | 保留[模板 MIT 声明](licenses/easyeda-eprj3-skill.txt) |
| `vendor/*.mjs.gz` | Mozilla PDF.js 浏览器模块，原最小化文件经 gzip 封装，供早期原理图复核页面本地查看 PDF | [Apache 2.0](licenses/pdfjs-dist.txt) |

芯片手册版权归各自厂商。`facts.json`、`handbooks.js`、`power-modes.js`、`supply.js` 和 `rail-names.js` 按核验项记录数字、出处或文档指纹。[同电压网络和指示灯](INDICATORS.md)列出参考文档及规则限制。原始 PDF 需从厂商取得。网络连接摘要与原图不同，不能直接用于投产。

演示数据为合成输入时在文件名、案例说明或报告中标记。第三方问题记录仅作案例复盘，不能计作本项目已完成的实板验证。
