# 关机后的采样电位

关断主供电时，电池分压器可能仍直接接在采样引脚。工程复核要分开回答三个问题。

1. 哪条路径在关机后仍可能有电位？先看接收端供电和分压器是否受同一触点控制。
2. 分压点相对于哪一个地？电池负端与接收端的本地地可能处于不同电位。
3. 显示电位异常时，电流有多大，变化是否超过测量误差？扣除下臂和电压表的电流后，还需核对节点上的其他负载。

## 离线演练

打开 [SenseQ](offline/SenseQ.html)，选“关机后的采样电位 → 关机复核 → 原生图页上的核对点”，点 U55.11 放大。可对照[原理图](examples/power-off/SenseQ.pdf)与[原生工程](examples/power-off/SenseQ/)。工程包含 8 个符号、20 个引脚和 5 个网络。S30 位于供电路径中，R31 和 R32 直接接在 BT22 两端，U55.11 与测试接口 J28.1 共用抽头。

**未打板时**，清除此条件，重新打开关机复核。输入 4 V 电池，选择“假设接收端已降到 0 V”。15 kΩ + 15 kΩ 的标称空载电位仍是 2 V。实际电源可能没有降到零，电位也会受器件内部通路影响。不能从空载压差判断已经向芯片反向供电。

**模拟调试时**，重新打开原始演示或点“重置”。内置的[两组读数](examples/power-off.json)均为构造数据，电源仍有 2.7 V。第一组采样点 1.65 V，第二组 1.9985 V。10 MΩ 电压表，表内阻公差 2%，电阻公差 1%，每次电压误差上界 2 mV。

| 量 | 第一组 | 第二组 |
|---|---|---|
| 标称表负载 | 0.165 µA | 0.19985 µA |
| 节点外部净电流范围，向外取整 | 43.437 至 49.579 µA | −3.070 至 3.073 µA |
| 绝对值与假设的 5 µA 限额比较 | 超出 | 在所填范围内 |

在同一硬件与量程下，两组外部净电流前减后约 45.248 至 47.781 µA。此量是同网所有外部支路的合计。即使变化可分辨，也无法单独确定电流经过 J28、U55 还是其他漏电通路。修改第二组的电位为 1.65 V，提示应变为“无法分辨这次变化”。

## CLI 与原生复现

```sh
node senseq.cjs examples/power-off/SenseQ/SenseQ.eprj3 out/native.html --locate --config examples/power-off.json --markdown
node senseq.cjs examples/power-off/SenseQ.enet out/offline.html --config examples/power-off.json --markdown
node power-off-test.cjs
node verify-native.cjs
```

第一条与最后一条命令需要嘉立创 EDA 专业版 CLI。CLI 在工程副本内导出网表并取得图页标记，只有 .enet 时仍可按位号复核。运行结果包括 JSON、交互页面和可选的 Markdown 排查单。使用 `--compare-design` 时，关机读数留在原版。临时改阻值时不能沿用手录读数。

[原生检查记录](examples/power-off/check.json)与[五工程回归](validation/native-2.5.0.json)包含工具版本、端点比对、原理图检查结果和原目录文件摘要。教学工程以连接器表示外部电池、开关、稳压模块与测试接口，MCU 只画出相关引脚，VSS_1、VDD_1 简写为 VSS、VDD。没有完整 MCU 应用电路、PCB 和生产数据，请勿据此制板或上电。

原理图输入由 [divider-fixture.cjs](divider-fixture.cjs)生成，构建模板与许可见[第三方说明](THIRD_PARTY.md)。如需重新生成，使用新的空目录和对应模板版本，设置 `EDA_BUILDER` 指向其 `scripts/build.js` 文件。

```sh
mkdir out-new
node divider-fixture.cjs out-new/design.json
node "$EDA_BUILDER" --design out-new/design.json --dir out-new/raw/SenseQ
node refine.cjs out-new/raw/SenseQ out-new/SenseQ out-new/design.json
node native.cjs out-new out-new/design.json
```

## 测点与条件

选择接收端供电与本地参考候选。页面列出每组应使用的两个端点。表中的减号表示电位差，不能据此短接不同地网。核实电路额定值、仪器输入与接地方式之前，不要进行带载实验。参考 [Tektronix 浮地测量说明](https://www.tek.com/en/datasheet/floating-measurements-selection-guide)。

配置中的 `powerOffChecks` 是数组，每个端口和引脚组合最多一项，整份配置最多 16 项。未确认极性、上下臂无法分开、存在未识别支路或接收端引脚缺失时，不自动计算外部电流。

| 字段 | 定义 |
|---|---|
| `source`、`pin`、`groundPin`、`railPin` | 电池位号、抽头引脚、接收端本地地和电源。与网表候选唯一匹配 |
| `origin` | 默认为 `scenario`。选择 `entered` 需录入同一稳定工况下的各电位，仍不作为整板电流或盲测证据 |
| `sourceV` | 电池正端减电池负端，单位 V |
| `returnV` | 电池负端减接收端本地地，单位 V，允许负值。同网或已装零欧路径按 0 V 估算。其他情况下留空将暂停本地电位和外部电流估算 |
| `tapV`、`railV` | 采样点和所选电源分别相对本地地的电压，单位 V。条件试算时允许未知 |
| `tolerancePct`、`errorMV` | 所有分压电阻的统一公差百分数，每次电位差读数的绝对误差上界，单位 mV |
| `meterMOhm`、`meterTolerancePct` | 实际电压量程下输入阻抗，单位 MΩ，以及该阻抗公差百分数 |
| `limitUA` | 节点外部净电流绝对值限额，单位 µA。不同于芯片绝对最大额定值 |
| `after`、`change`、`sameSetup` | 可选的第二组四个电位、唯一变化说明和相同硬件、测点及仪表设置确认。两次必须使用同一组电阻和表内阻 |

## 原理与限制

设上、下臂电阻为 A、B，电池电压为 S，返回端相对本地地电位为 D，抽头相对本地地读数为 X，电压表输入阻抗为 M。电阻用 Ω，电位用 V。

- 高阻空载电位为 `D + S × B / (A + B)`。当 D 未知而电源已填，显示使抽头恰等于所选电源的标称 D，便于判断还缺哪项证据。
- 外部净电流为 `(S + D − X) / A − (X − D) / B − X / M`，单位 A。正值流向节点以外的负载，负值表示外部向节点供电。D 按同一测量状态下的输入电位处理。
- 每个输入在公差或读数误差允许范围内取端点，保留同一变量多次出现的相关性。两组对照先对电压求差，再对共同的 A、B、M 求范围。读数误差按各次可独立取最坏值处理。信息不足时不作方向或限额判断。
- 只适用于稳定的直流分压网络。电位差会因仪表接入而改变、关机有脉冲或电容尚未稳定时，需另行评估。芯片的输入模式、保护结构、反灌和掉电容限不能单靠这组电压确认。引脚别名、封装、注入注意事项参考 ST [DS5319 第 28 至 30 页](https://www.st.com/resource/en/datasheet/stm32f103c8.pdf#page=28)、[第 37 页表 7](https://www.st.com/resource/en/datasheet/stm32f103c8.pdf#page=37)、[第 60 页](https://www.st.com/resource/en/datasheet/stm32f103c8.pdf#page=60)和[第 100 页图 56](https://www.st.com/resource/en/datasheet/stm32f103c8.pdf#page=100)。仅用于型号相符的器件。

[回归测试](power-off-test.cjs)用独立的正向节点求解生成 640 组前后输入，共 1,280 次求解。逆算时不提供真实外部负载。逐组检查反推范围覆盖生成时的净电流及差值，另测缺失参考、错脚、接线变化、量程与不确定度。以上均为软件测试。
