# 同电压网名与指示灯的耗电

一块板上的两个模块都从 VBUS 取电。模块各自引出标着 3.3 伏的引脚，原理图用 `3V3` 和 `3.3V` 区分。工程师想知道哪颗灯跟着哪路亮，以及休眠时最多能让它亮多久。

双击 [SenseQ 离线版](offline/SenseQ.html)，先试“同电压的两路供电”，再试“指示灯分组”。两份工程都用逻辑端口表示驱动器，供电状态、正向压降和读数为演练条件。没有实测，也没有生产文件。

![离线页列出两个网名、各自的引脚和灯支路](docs/rail-names.png)

## 1　沿引脚查两路电源

打开[两路供电原理图](examples/rails/SenseQ.pdf)。在排查清单点“在原图上对照”，依次选 `3.3V`、`3V3`、共用路径。橙圈对应以下三个集合。

| 观察点 | 网表能确认的连接 | 仍需核对 |
|---|---|---|
| `3.3V` | U72.3、C72.1、R72.1。经 R72 和 LED72 到地 | U72 内部和此时的输出电压 |
| `3V3` | U71.3、C71.1、R71.1。经 R71 和 LED71 到地 | U71 内部和此时的输出电压 |
| 其他供电脚 | U71.1 在 VBUS 上。U72.1 经 R70 的零欧通路接 VBUS | R70 是否装配，两个逻辑端口的供电方向 |

![共用路径选中时标出两个输入端和零欧电阻的两只引脚](docs/common-pins.png)

两个输出侧网名之间没有零欧电阻或电感通路。若将 R70 标为不装，公共输入路径也会消失。可以在 `node rail-names-test.cjs` 的内存副本中复现。另一个对照向两张网分别施加 3.15 V、3.45 V，两项求解值保持独立。测试中连接零欧电阻只用于检验检索逻辑。遇到真实的稳压器输出，先查器件是否支持并联及如何均流。[ADI AN-1421 第 3 页](https://www.analog.com/media/en/technical-documentation/application-notes/an-1421.pdf#page=3)说明了设定值偏差对负载分配的影响。

`rail-names.js` 只按正电压的常见完整写法查找同名义电压的网络，例如 `+3V3`、`3.30V`、`3V3_MCU`、`VCC_3V3` 和 `1V8`。严格保留原网名，不向求解器注入电压。`3V3_EN`、`PB3`、负电压和单纯的数字不会触发。仅凭相同标注不能判定接错，也不能证明相互隔离。上下文限制如下。

- 路径使用能识别的已装零欧电阻与电感。图中的非零电阻直连另列。未对磁珠、开关状态、模块内部、PCB 铜箔或外接线做全面连通性分析。
- 其他供电脚依据芯片或模块位号及显式电源脚名匹配。线索只针对列出的端点，不能推断从哪边供电。
- 列表最多展示 12 组，每组最多 12 个网名。每个网络优先列芯片和接口，最多 12 个引脚、8 条正向灯支路。每组最多列 6 条共用路径、8 个非零直连电阻。更多连线可用“引脚与网络”核实。
- 仅在器件标识、脚数、脚号和相关脚名相符时，提供 [SU-03T V1.6 规格书第 7 页](https://docs.aimachip.com/zh-cn/latest/_static/document/SU-03T/SU-03T-V1.6%E6%A8%A1%E7%BB%84%E8%A7%84%E6%A0%BC%E4%B9%A6V1.7.pdf#page=7)的输出脚提示。实际版本仍需确认。此规则不处理其他型号的引脚方向。

## 2　把同组负载换算成允许的导通时间

打开[指示灯原理图](examples/indicators/SenseQ.pdf)与[条件文件](examples/indicators.json)。驱动端 `STATUS_A` 同时连接两条灯支路。一条先过电阻，另一条先过 LED。起点、终点和正向一致，所以可以在共同导通的假设下相加。`VCC → GND` 和 `VCC → FAULT_N` 分开列出。

1. 在 `STATUS_A → GND` 点“调整条件”。核对 R62 为 1.8 kΩ、R63 为 2.7 kΩ，公差 ±1%。假设驱动电压为 3.2 至 3.3 V，两颗灯的正向压降各在 1.7 至 2.1 V。
2. 两路合计导通电流为 1008.434 至 1496.446 µA。按 10% 占空比，平均为 100.843 至 149.645 µA，区间跨过所填的 120 µA 上限。
3. 用导通电流上界反推，占空比最多约 8.019%。把输入改成 8%，上界约 119.716 µA。若周期为 1 秒，对应每秒导通 80 毫秒。结果只对当前输入条件成立。
4. 查看 `VCC → FAULT_N`。给 R64 的构造压降为 940 ±2 mV，电阻 4.7 kΩ ±1%，试算导通电流为 197.598 至 202.451 µA。切到“手录”后要重新输入各路压降，并确认相同工况。
5. “VCC → GND”故意留空。网表无法给出真实状态，未填条件时没有估算值。

![按 10% 占空比试算，区间跨过每组 120 µA 的目标](docs/indicator-duty.png)

正向模式对每条支路计算 `max(0, V起端 − V末端 − Vf) / R`。压降模式改用限流电阻正向压降除以电阻，考虑每次压降的绝对误差。各支路分别取电压和公差的区间端点，上下界向外取整。平均电流按关断电流为零、同组同时导通计算。组平均上限除以导通电流上界可得允许占空比，最多 100%。

### 适用条件

- 只接收可确定极性的两脚 LED 与一只限流电阻，二者之间只能有这两个已装引脚。无独占中点、共用电阻、极性未知、导线旁路、阻值冲突等情形会给出未计入的原因。最多 64 组、每组 32 条支路。组被截断后停止整组估算。
- 正向压降随电流和温度变化。电压接近阈值时，恒压降近似无法排除微小电流。带驱动芯片、复用扫描、串联灯珠或同时对外供电的网络要另行分析。
- `indicatorPlans` 用实际 `from`、`to` 区分组。`method` 取 `forward` 或 `drop`。`origin` 需要显式提供，试算填 `scenario`，只有录入电阻压降时才可用 `entered`，并需 `steady: true`。每条读数须匹配 LED、电阻、阻值与正负测点。临时改值期间不能记录手录压降。
- PWM 需填稳定导通段压降。使用整周期平均值再乘占空比会重复折算。电压表可能分流或改变工作点。此处只估算限流电阻支路，各组不跨电压相加，结果不会作为电池端实测、续航或故障优先级的证据。

## 3　独立复算

使用 Node.js 24。在仓库目录执行，目标文件名必须尚未存在。

```sh
node senseq.cjs examples/rails/SenseQ.enet out/rails.html --markdown
node senseq.cjs examples/indicators/SenseQ.enet out/lights.html --config examples/indicators.json --markdown
node senseq.cjs examples/rails/SenseQ/SenseQ.eprj3 out/rails-folder.html --project-files --markdown
node rail-names-test.cjs
node indicators-test.cjs
```

有匹配的嘉立创 EDA 专业版 CLI 时可取得原生检查和原图标记。

```sh
node senseq.cjs examples/rails/SenseQ/SenseQ.eprj3 out/rails-native.html --locate --markdown
node senseq.cjs examples/indicators/SenseQ/SenseQ.eprj3 out/led-native.html --config examples/indicators.json --locate --markdown
node verify-native.cjs
```

两个原生工程各 10 个元件、22 个引脚。可核对[客户端运行记录](validation/native-2.8.0.json)。自制电路定义保存在 `rails-fixture.cjs` 与 `indicators-fixture.cjs`，格式制作工具的出处见[第三方说明](THIRD_PARTY.md)。文件夹直读和普通网表不含客户端原图，仍可按脚号查线。
