# SenseQ 单板低功耗排障助手

#嘉立创EDA AI生态热身赛

工具生态赛道的本地 CLI 原型。用单板原理图、休眠供电条件与实测信息回答“下一步先测哪里”。核心分析可以离线使用。工程读取使用副本，不回写原工程。

## 先试单板排障

解压后打开 `SenseQ-Pro.html`，先选“传感器断电”，再切到“上拉随电源关断”。两份嘉立创原生工程检查均通过，只有前者在设定的休眠条件下提示 SDA 和 SCL 的输入电压风险。点击“关机后仍耗电”可以按公开案例检查串口与电源控制路径。详见[操作、验收、资料来源和限制](ADVANCED.md)。

安装 Node.js 24 后进入解压目录执行以下任一条命令。离线网表分析无需启动 EDA。输出文件名需未被占用。

```sh
node senseq.cjs --demo out/demo.html
node senseq.cjs examples/domain-host/SenseQ.enet out/host.html --config examples/domain.json
node senseq.cjs examples/domain-local/SenseQ.enet out/local.html --config examples/domain.json
node senseq.cjs examples/standby.cir out/sleep.html --config examples/standby.json --current examples/pulse-simulated.csv
node advanced-test.cjs
```

## 附带的原理图复核工具

1. 双击压缩包根目录的 `SenseQ.html`。请先解压，在新版桌面 Edge 或 Chrome 里打开。页面自带资料参数和三个例子，正常运行不请求网络。
2. 在“传感器供电”里点“查看原理图”，再点“只把 R1 改成 49.9 kΩ”。过压消失后，应仍有 SDA 和 SCL 两项风险。切换到 B 版，六项已覆盖检查应符合当前预算。
3. 在“三块模块共用总线”里来回切换只接一块、三块全接、关闭一组上拉。再到“运放偏置”切换 5 V、9 V 或移除电压条件。
4. 在“我的原理图”导入嘉立创 EDA 专业版的 JLCEDA 格式 `.enet` 或同结构 JSON。原理图编辑器中依次选“文件”“导出”“导出网表”，保留器件属性。浏览器只读本地文件。网表大小限制 16 MiB，最多 10,000 个器件，位号须唯一。
5. 给真实工程补充输入电压、目标、容差和总线条件。网页会根据已识别的引脚选择网络，但不会根据网络名猜电压。点击“导出结果”获取 JSON，点击“打印报告”可在浏览器里另存 PDF。网页只为自建传感器例子提供定位框，其他工程请依据位号与脚号回到 EDA 复核。

## 可复现的命令行案例

进入本目录，使用 Node.js 24。基础检查仅使用内置模块，不需要安装 npm 依赖或启动 EDA。每条命令同时生成 HTML 和同名 JSON。输出文件重名会被拒绝，复跑时换一个文件名即可。

```powershell
node test.cjs
node review.cjs examples/risk/SenseQ.enet out/A.html --config examples/conditions.json
node review.cjs examples/nominal/SenseQ.enet out/B.html --config examples/conditions.json
node review.cjs examples/bias.enet out/5V.html --config examples/bias-5V.json
node review.cjs examples/bias.enet out/9V.html --config examples/bias-9V.json
node review.cjs examples/bias.enet out/unknown.html
node build.cjs out/SenseQ.html
```

### 验收表

| 案例 | 操作或输入 | 可核对结果 |
|---|---|---|
| A 版电源 | 5 V 输入，R1 为 69.8 kΩ，R2 为 10 kΩ | 标称 4.389 V。U2 第 6、8 脚超过 4.25 V 绝对上限。共 1 项绝对超限、3 项风险、2 项符合 |
| 只改 R1 | 网页将 R1 改为 49.9 kΩ | 3.2945 V。两项供电提示消失，数据线与时钟线风险仍在 |
| B 版总线 | R3、R4 同改为 3.3 kΩ | 100 pF、400 kHz 下估算上升 279.609 ns。0.4 V 时约 0.877 mA。六项标称检查符合 |
| 三板并联 | 每块板每条线默认 2.2 kΩ，主控无额外上拉 | 3.3 V、低电平 0.4 V、预算 3 mA。单组 1.32 mA，三组约 733.33 Ω、3.95 mA，两组 1.1 kΩ、2.64 mA |
| 运放偏置 | U3 为 TL072CP，R4、R6 均为 47 kΩ | 内部 VCC 假设 5 V 时供电符合、偏置 2.5 V 低于 4 V。假设 9 V 时偏置 4.5 V。未知时反推只考虑这两项的标称供电下限为 8 V |
| 异常输入 | 删去供电，制造 C 号与型号冲突，改坏脚名，给反馈增加未知支路 | 输出待确认，不按名称猜电压，不给整板通过结论。见 `test.cjs` |

各项报告可能属于同一原因，不应把提示条数等同于独立故障数。所有计算均未做硬件上电验证。

## 在本机连接 EDA

在 Windows 上启动嘉立创 EDA 专业版并让 `lceda-pro.exe` 可从命令行调用。也可设置环境变量 `JLCEDA_BIN` 为可执行文件绝对路径。本次验证版本为 4.1.128.eafc08c8。先检查客户端连接，然后在完整保留 sch 目录的工程上运行。

```powershell
lceda-pro.exe doctor
node review.cjs examples/risk/SenseQ/SenseQ.eprj3 out/native-A.html --config examples/conditions.json
node review.cjs examples/nominal/SenseQ/SenseQ.eprj3 out/native-B.html --config examples/conditions.json
node review.cjs examples/linked/SenseQ/SenseQ.eprj3 out/linked.html --config examples/conditions.json --lcsc
```

`cli.cjs` 打开独立的后台工程副本，`snapshot.js` 等待项目与图纸就绪，调用 `sch_Drc.check` 与 `sch_ManufactureData.getNetlistFile`。默认选第一张原理图页，可通过 `--page 页面UUID` 选择。范围以该原理图实际导出的网表为准，多个相互独立的原理图需分别检查。结束时请求关闭本次会话。原生检查结果和本工具的计算结果分开保留。CLI 退出成功表示报告已生成，需要读取 JSON 中的 counts 与 drc 判断风险。

带 C 编号的 `linked` 和 `linked-nominal` 使用自建符号，有 1 条 ATTRMATCHCODE 原生警告。两份用于 A/B 对照的 `risk`、`nominal` 使用制造商型号，原生原理图检查均为 0 条。各目录内的 `check.json`、`SenseQ.pdf`、`SenseQ.enet` 和 `SenseQ/SenseQ.eprj3` 可供核对。独立格式检查有 1 条跨文件引用信息，详见记录。项目仅有原理图，教学封装没有经过下单验证，不可直接制造。

只在显式添加 `--lcsc` 时，本工具将有效的立创编号送往 EDA 系统器件库 `lib_Device.getByLcscIds`。最多 256 个不同编号，逐批处理。此次库查询不会将整个电路传到商城。客户端本身遵循其现有联网设置。也可以直接运行 `node lookups.cjs out-catalog.json C92489 C2877852 C7236`。本地 `catalog.json` 是少量公开编号的查询记录，命中不等于有电气规则。按型号取得资料入口与电路复核覆盖率分别计算。没有接入交易、价格或下单服务。

### 嘉立创自带工程的验证

`examples/bias.enet` 为独立重建的最小等效支路，仅用于课堂复现。完整验证使用客户端自带的“示例工程_快速入门.eprj2”中“波形变换电路”，其中有 33 个器件。未在本包分发该完整工程。可从客户端自行导出原始 JLCEDA 网表，在本目录运行下列命令。给定文件也可以是本机的原始 .eprj2 副本。

```powershell
node verify-wave.cjs wave.enet out/wave-check.json
node review.cjs wave.enet out/wave-five.html --config examples/bias-5V.json
```

脚本比对输入文件前后摘要，并对同一网表分别给出内部电源未知、5 V、9 V 的结果。完整工程另有 U4 封装信息冲突和 U3 未接通道需复核。VCC 指 D1 后 U3 第 8 脚的电源，不能用 VCC_IN 的电压直接替代。这里既没有判定原板本身有错，也没有建议调高供电。8 V 仅是标称直流分压条件下的数学下限，不含信号摆幅、偏差和其他器件限制。

工程模式在工具目录下创建 `review-run-*` 副本。Windows 客户端有时会在关闭会话后继续占用 .eprj2 副本，此时程序提示保留的路径。若工程敏感，可使用离线网表模式。生成的交互报告包含输入网表，应按源工程的保密级别妥善保管。

## 复核手册和外部来源

- [TI TLV758P 第 16 页](https://www.ti.com/lit/ds/symlink/tlv758p.pdf#page=16) 给出分压公式和 0.55 V 基准。指定版本 SBVS351D。
- [Bosch BME280 第 13 页](https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf#page=13) 给出 4.25 V 供电绝对上限。工作上限是 3.6 V。指定版本 BST-BME280-DS001-23。
- [TI TL072CP 第 11 页](https://www.ti.com/lit/ds/symlink/tl072.pdf#page=11) 第 5.3 节需按封装读取。仅使用 P 封装所属条件，核对负电源接地时的静态同相输入偏置。指定版本 SLOS080W。
- [TI I²C 上拉计算第 3 页](https://www.ti.com/lit/an/slva689a/slva689a.pdf#page=3) 给出 RC 模型。指定版本 SLVA689A。演示中 3 mA 是用户设定的系统预算，未逐颗核实模块的灌电流能力。

网页的“手册依据”允许在本地重读以上版本的原文件，内置 PDF.js 5.6.205。核对文件摘要、版本、公式、页码和数值后才确认一致。正文参数在 `facts.json` 中，规则在 `handbooks.js` 中。原厂可能替换文件，哪怕只更新包装附录也会导致摘要变化。遇到不匹配时需人工审核。未附带原厂 PDF。

可选的命令行复核需要在本机安装 `pdfjs-dist@5.6.205`。`node manuals.cjs` 优先读取本目录 `refs` 下的同名 PDF，缺失时使用 curl 从四个原厂地址获取。`node review.cjs examples/risk/SenseQ.enet out/check.html --config examples/conditions.json --manuals` 只重读该样例用到的手册。若缺少网络或依赖，常规离线复核仍可使用。浏览器自动测试需要 Playwright 和 Chromium，运行 `node browser-test.cjs SenseQ.html`。可用 PWBIN 指定浏览器路径。有四份指定原厂文件时测试还会重读全部 4 份 PDF。

SparkFun 的三份 EAGLE 硬件原图及精确版本链接见 `external.json`。`python external.py out-pulls.json` 用 Python 3.10+ 和 curl 获取或读取三份公开原图，沿 Qwiic 引脚、电阻和指定型号的默认闭合焊桥提取路径。三板共用同一电压与总线是组合假设。改变接入数量时保持 100 pF 只为观察上拉影响，实物应重估电容，并检查主控是否还有上拉。

- [ENS160 + BME280](https://github.com/sparkfun/SparkFun_Environmental_Combo_Breakout_ENS160_BME280_QWIIC/tree/f268b703dbc4f751e621dbbfca2c8875c3241058) 用 R13 和 R14。
- [BMI270](https://github.com/sparkfun/SparkFun_Qwiic_6DoF_BMI270/tree/c8bb01b27e91e4985eb9d526cc59eb7421a08bbb) 用 R1 和 R2。
- [VL53L1X](https://github.com/sparkfun/Qwiic_Distance_VL53L1X/tree/543b1e2d80325a39c2585882808757361f86cc66) 用 R4 和 R5。

上述硬件连线整理内容署名 SparkFun，按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供。整理时只保留引脚、跳线和阻值事实，未复刻原板图形。自建对照工程的基础格式由 [easyeda-eprj3-skill 2.2.13](https://github.com/easyeda/easyeda-eprj3-skill/tree/93c2598e19ca433f833a32ad727aaaf3543c37ac) 生成。`licenses` 内保留模板 MIT 声明和 PDF.js 的 Apache 2.0 许可。`vendor` 中两个浏览器模块为原始 min.mjs 的 gzip 压缩包。原厂手册归各厂商所有。

## 使用边界

仅支持列明的器件、脚号、条件和简单拓扑。其他型号仍可展示身份或手动指定总线，但不会自动套用相似芯片的规则。输入资料不足时标为待确认。直流模型没有验证复杂开关、隔离器、电源时序、全工况误差、热设计、动态负载、PCB 或软件。标称值符合条件不能用作量产放行证明。

本地包未公开发布。公开前须核对第三方许可，选择自有代码许可，另行准备仓库和演示视频。压缩包中的 `history.gitbundle` 为真实本地版本记录，可通过 `git clone history.gitbundle source-copy` 查看历史。
