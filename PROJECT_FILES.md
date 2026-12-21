# 保存工程后直接查线

拿到一个本地嘉立创 EDA 专业版工程，想知道某个采样脚还连着哪几个器件？可以在 [SenseQ 离线页](offline/SenseQ.html) 打开完整文件夹，再到「引脚与网络」查位号、脚号、脚名、型号或网名。只拿到 `.enet` 也可查询同网端点。下载 HTML 到本地后再打开。

## 三种输入

| 手上有什么 | 操作 | 能核对什么 |
| --- | --- | --- |
| JLCEDA 格式的 `.enet` | 拖到页面，或用「导入网表」 | 逻辑连接、同网端点、单端网络、无网名引脚。没有坐标就不画原图 |
| 包含 `.eprj3` 和 `sch` 的完整工程目录 | 「打开工程文件夹」或用 `--project-files` | 读取基础装配的图页、导线、网络标识和引脚，显示简化的连接示意。未运行原生 DRC |
| 上述工程和可用的专业版客户端 | 默认 CLI 加 `--locate` | 在副本上取得客户端导出的网表、原生原理图检查、所选页的截图与引脚坐标 |

使用前保存工程。在新版 Edge 或 Chrome 打开离线页，选直接包含入口的那一级目录。浏览器可能在文件夹选择框提示“上传”或显示文件数量。脚本仅在本地枚举文件名与大小，读取入口和所选原理图的图页内容。页面的 `connect-src` 为 `'none'`。这些操作不需要 LCSC、模型密钥或网络。离线记录、命令行报告和对比记录含有设计信息，分享前请核查。

## 两分钟验证

1. 选择 `examples/power-off/SenseQ`。可看到 1 页、8 个器件、5 个网络。
2. 点「排查清单 → 定位引脚 → U55.11」，或在「引脚与网络」中输入 `PA1`。网络 `MONITOR` 应同时列出 U55.11、J28.1、R31.2 和 R32.1。点一个脚号，再放大到端点。橙色为这一条网络。器件形状经过简化。
3. 换成 `examples/domain-host/SenseQ`，进入「改版对比」，选择新版工程文件夹 `examples/domain-local/SenseQ`。两处变化为 R3.1 和 R4.1。工况不会从目录名推断。需要条件分析时请填写对应工况或运行下面的命令。
4. 导出记录，然后重新导入 JSON。核对引脚位置与接线变化仍可查看。恢复时不会启动客户端，也不会确认任何实测结果。

```sh
node senseq.cjs examples/power-off/SenseQ/SenseQ.eprj3 out/direct.html --project-files --config examples/power-off.json --markdown
node senseq.cjs examples/domain-host/SenseQ/SenseQ.eprj3 out/pair.html --project-files --config examples/domain.json --compare-design examples/domain-local/SenseQ/SenseQ.eprj3 --markdown
```

多份原理图需要先选一份。浏览器会显示列表，命令行使用 `--page 图页UUID`，新版用 `--compare-page 图页UUID`。同一份原理图的所有图页一起分析。文件夹模式保留原生 CLI 的独立入口，`--locate` 与 `--project-files` 不能合用。

## 用客户端导出做独立对照

已有一份客户端原始网表时，下面第一条命令不需要启动 EDA。第二条故意换成不同版本，会以 2 退出，列出两个不同的引脚。第三条需本机专业版和匹配的 CLI，会在副本中按页检查几何坐标。

```sh
node project-check.cjs examples/domain-host/SenseQ/SenseQ.eprj3 --netlist examples/domain-host/SenseQ.enet
node project-check.cjs examples/domain-host/SenseQ/SenseQ.eprj3 --netlist examples/domain-local/SenseQ.enet --details
node project-check.cjs examples/power-off/SenseQ/SenseQ.eprj3
```

- 退出码 0 表示所比项目一致，2 表示有差异，1 表示输入或执行失败。`coordinates: null` 表示未检查位置。`--details` 最多列 60 项差异，包含位号或脚号。
- 按位号、脚号、脚名、网络和分析器使用的器件属性比较。对直读临时网名 `SQ_AUTO_…` 与原生自动网名（如 `$1N3`），按整个网络的端点集合比较。命名网络仍要求名称一致。不同图页的无网名引脚互不合并。
- 一致性检查不能替代 DRC。两个读取器也可能同时读到同一个设计错误。这里没有验证 PCB、器件内部电路、模块实际接线、固件或物理样机。

## 支持边界

依据[嘉立创 EDA 官方格式资料](https://github.com/easyeda/easyeda-eprj3-format/tree/211ebee8cb269a7c7b05950e4f9f1d443b293859)实现目录子集。使用 `profile.schematics`、`profile.sheets` 和对应的 `sch/<原理图>/<图页>.esch2`。只取电气字段与图页坐标，不执行属性表达式，不在报告中打包项目索引、PCB 或整套图库。

- 支持内置单单元符号、普通端口与电源标识、直角旋转、镜像、同名网络和线段中间的引脚。按每条记录的 Y 轴方向归一化后进行旋转与镜像。导线归属来自保存的 `WIRE` 和 `LINE.lineGroup`。仅凭交叉或两个引脚重合不会新增导线。
- 只读基础装配，若检测到非空 `.evar` 会提示。实际采用其他装配方案时应从客户端按该方案导出。不支持的层次、总线、多单元、缺失符号、冲突网名、重复位号或缺页会停止导入。部分自定义属性与非常规格式可能无法识别，重要判断请用原生网表对照。请勿以有意悬空的脚数推断漏接故障数。
- 文件夹入口上限 2 MiB，每个图页上限 24 MiB，同份原理图最多 128 页、共 64 MiB。提取的连接与坐标合计上限 16 MiB，最多 10000 个器件、60000 个引脚和 100000 条线段。超大图页仅列端点。普通输入网表上限 16 MiB，恢复记录上限 64 MiB。

## 复测范围

[2.13.0 的原生记录](validation/native-2.13.0.json)加入 [SQ03 的双通道定位](SYNC.md)。现在共 10 个教学工程、277 个引脚。SQ03 的 42 个引脚逐个与原生图页对照，基于同一段合成波形复算测点、整窗和重叠时段，核对三种输入路径一致。

[2.11.0 的原生记录](validation/native-2.11.0.json)增加[同板高阻对照](PAIR.md)。用关机分压原图的原生网表重算，检查与文件夹直读及保存网表的一致性。仅增加一组工况，仍为 9 份工程。

[2.10.0 的原生回归](validation/native-2.10.0.json)在 SQ02、关机分压、主机侧上拉三张原图上额外核对[未知负载检测范围](LOADS.md)。同一工况下，客户端导出的网表、离线文件夹直读和保存的 `.enet` 三者所得结果一致。原图定位另用 `node reproduce-load.cjs --native` 核对示例中所有测点的引脚。

2.9.0 在 9 个原生教学工程上核对 235 个引脚，加入 [SQ02 与三键采样](ISOLATION.md) 的测点、图页与候选结果比较。SQ02 也出现在早期实验板检查中。

2.8.0 使用 7 个教学工程核对 186 个引脚，新增[同电压网络和指示灯工程](INDICATORS.md)，各 22 个引脚。以下历史记录中的重复工程不再累计。

[2.6.0 现场运行记录](validation/project-files-2.6.0.json)包含当时随仓库分发的 5 个教学工程、3 个单独实验板工程和 [1 个官方三页示例](https://github.com/easyeda/easyeda-eprj3-format/tree/211ebee8cb269a7c7b05950e4f9f1d443b293859/example/eprj3-example)。9 个工程共 11 页、115 个器件、269 个引脚，所比器件属性、脚名、网络、坐标均与本机原生导出一致。样本以教学设计为主，不能外推任意工程的兼容率。另有 12 个修改过的边界样本，包含相同线组跨线段、异组交叉、镜像、无名组、悬空和冲突标签，其中冲突样本被直读器拒绝。这里的计数不含实物测试。

```sh
node project-files-test.cjs
node project-ui-test.cjs offline/SenseQ.html
node verify-native.cjs
```

第一条只需 Node.js 24。第二条需要本地 Playwright 和 Chromium。第三条需要嘉立创 EDA CLI，[九份原生记录](validation/native-2.9.0.json)还包含源目录哈希、排查顺序和原生检查结果。可另行取得上述官方版本的示例目录后对 `eprj3-example.eprj3` 执行 `project-check.cjs` 逐页比对。外部示例源码没有打包进本仓库。
