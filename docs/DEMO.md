# 复现 SenseQ 2.1 演示中的操作

双击 `offline/SenseQ.html`。也可运行 `node senseq.cjs --demo out/demo.html`，双击生成的文件。使用本仓库附带的网表与原图定位数据即可离线核对。视频取自 [ad09cf9](https://github.com/skdqwq/SenseQ/tree/ad09cf9f8e30fc1c3460cb7f37e282ffae74afcd) 的实际操作和命令输出，按步骤剪辑，叠加指针、缩放、[中文字幕](demo-2.1.srt)与本地合成旁白。原始输入按类型分别标识。

| 时间 | 操作 | 可核对的结果 |
|---|---|---|
| 00:00 | 默认打开“周期唤醒排查”，检查固件片段，再点“演示一次复测” | 合成波形的 4 次活动相隔 5 秒，定时设置在第 4 行。对照均值从 300 µA 降至 10 µA，仍须确认功能和重复性 |
| 00:35 | 在“电流波形”页导入 `nrf5340dk-sed-power_sweep_120B_UDP_send.csv`，在时窗表首行点“放大” | 3,749,984 点，均值 192.73 µA。完整的 100 ms 区间中，30.6 至 30.7 秒电量最多，窗内均值 1085.41 µA |
| 00:51 | 打开“传感器断电”，点“定位引脚”再选 U2.3。把 VSENS 休眠电位由 0 改为 Z，最后切换到“上拉随电源关断” | 两份自建嘉立创工程的原理图检查均为 0 条。A 版有两个跨域疑点，电源高阻时需补充读数。B 版两处供电端改变，对应提示消失 |
| 01:38 | 打开“休眠电流分解”，试填演练读数并保存 | 320 变为 319 µA，变化小于两次 ±2 µA 误差之和。下一项转向 R3 |
| 02:04 | 依次打开“关机后仍耗电”和“外设的默认功耗” | CoreInk 检查 U2.7，Okapi 复核 U32 关断模式。两项均为公开资料复盘，后者在首轮曾遗漏 |
| 02:19 | 切换至“模型验证”并检查缺少整板读数的样例 | 两个提供方的模型通过三题。另有小模型误选传感器电流，原文复核拦截该候选 |
| 02:34 | 进入 `offline/Intake.html`，试填演练样例，核对后下载 `PRACTICE.zip` | 交样包只含精简网表和工况配置。答案由持有者另存 |
| 02:40 | 执行下文的封存命令，打开 `sealed-first/index.html` | 首轮建议列出 U2.3、U2.4、U2.6 和两个上拉端，交回首轮文件后再揭晓。演练不计实板成绩 |
| 02:47 | 核对 [验收表](../ACCEPTANCE.md)，运行 `node verify.cjs` | 复现案例、测试和软件边界。实板盲测仍为 0 / 3 |

## 核对视频里的交样记录

[演练存档](../validation/intake-practice/)保留本次录制实际下载的 ZIP、生成的首轮输入及 `first.json`。在源码根目录运行以下两条命令。第一条核对录制时的文件及画面摘要，第二条从相同交样包重新生成表单。

```sh
node verify-practice.cjs
node senseq.cjs validation/intake-practice/PRACTICE.zip sealed.html --freeze --markdown
```

录制时的首轮摘要以 `e0014098505a` 开头。重新生成表单会使用本机当前时间，摘要随之变化，候选、读数和测点应相同。文件一致性无法单独证明实物来源或持有人是否事先看到答案。

## 数据与方法

公开波形由 xaver-zak 的 [OpenThread 实测数据](https://github.com/xaver-zak/openthread-sleepy-device-power-consumption/tree/a3daa2934e9096a821c4158ce92ae907c8236561) 积分、截取和绘制，整理结果按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供。可先在页面点“查看 7 份公开实测波形”核对摘要。完整导入、放大操作需要对应 CSV，见[数据来源、下载与复算步骤](../METER_DATA.md)。

视频使用两份自建工程运行 [原生 CLI](../verify-native.cjs) 得到的图页，独立复核可对照[四份工程实测记录](../validation/native-2.1.json)。演练电流不能用于声称已经修复实物。真实故障按[实板盲测流程](../BLIND_TEST.md)单独登记。
