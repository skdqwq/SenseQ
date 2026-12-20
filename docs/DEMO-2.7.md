# 关了主电源，电流去哪了？

#嘉立创EDA AI生态热身赛

SenseQ 单板低功耗排障助手 · 工具生态赛道 · CLI

视频使用 [2.7.0 的代码和公开工程](https://github.com/skdqwq/SenseQ/tree/7df3324962bf977a676659e7b399652f753a8a82)。片长 2 分 45.52 秒，1920 × 1080，含[中文字幕](demo-2.7.srt)和本地合成旁白。[检查记录](../validation/video-2.7.json)给出成片校验值、每段字幕和起始时间。视频采用真实运行页面逐步采集，后期叠加指针、框选和讲解图。独立实板测试尚未完成。

## 一次重跑七份报告

在包含本说明的仓库根目录用 Node.js 24 运行下列命令。`reproduce-demo.cjs` 是录制后补充的复现脚本，单独下载上面的录制版提交时可使用下方分步命令。

```sh
node reproduce-demo.cjs
```

离线复现会读取原生工程文件夹、CSV 与固件片段，先将教学工程与嘉立创导出的网表逐脚核对，再按输入重新计算。输出在每次新建的 `build/demo-replay-…` 目录中。双击各 HTML 可以改参数，JSON 保存可检查的数据，Markdown 便于评审。`summary.json` 包含输入摘要、实际命令参数和各场景核对结果。输入改变、报告缺失或关键数值与预期不符会令检查失败。

若本机已打开匹配的嘉立创 EDA 专业版并配置好 CLI，另运行 `node reproduce-demo.cjs --native`。预算仍走文件直读，关机和改版案例会在客户端中读取工程副本，检查图页坐标和两版 DRC。离线复现无需密钥、模型或客户端，无法取得原生 DRC 和原图定位。

## 按时间复现

| 片中位置 | 输入与操作 | 核对结果 |
| --- | --- | --- |
| 00:00 | 用[离线版](../offline/SenseQ.html)打开工程文件夹。先试一个只含索引副本的临时目录，再选完整的 [power-off/SenseQ](../examples/power-off/SenseQ/) | 缺图页时停止读取。完整输入有 8 个元件、5 个网络、20 个引脚，文件直读明确标注未跑原生 DRC |
| 00:19 | 打开“定位引脚”，选 U55.11 和“只看这个网络” | R31.2、R32.1、J28.1、U55.11 同网。开关 S30 与常接分压分属不同支路。符号为简化教学模型 |
| 00:35 | 在 `budget.html` 点“调整待机预算”，检查高电压和周期活动 | 可用电量 800 mAh，240 天允许平均 138.89 µA。按 4 V、30 kΩ、高阻输入，分压消耗 768 mAh。按 4.8 V、阻值下偏 1%，连同其他 25 µA 和周期活动约 30 µA，超出 77.73 µA |
| 01:04 | 选 7.5，再选 28.5 周期，点击“对比第 1 组”。也可分别打开 `fast.html`、`candidate.html` | 14 MHz 下等比候选数从 0 变为 1。两只 30 kΩ 时，4 V 分压电流减半，高压电流余量约 3.08 µA，静态误差余量仅 0.85 mV。内存副本仅改两项属性，不改原工程 |
| 01:27 | 在 `off.html` 点“关机复核”。保持电池 4 V、接收端 2.7 V，比较假设的 1.65 V 和 1.9985 V | 扣除 10 MΩ 表的影响，外部净电流前减后约 45.248 至 47.781 µA。把第二组改为 1.65 V 就无法分辨变化。两组均为教学条件，不能定位具体芯片内部通路 |
| 01:49 | 在原生模式的 `change.html` 依次点“对照原图”、R3.1 和 R4.1 | 两版原生原理图检查均 0 条。VHOST 为 3.3 V、VSENS 为 0 V 时，两处上拉从 VHOST 改到 VSENS 后，跨域风险降低。文件直读也能复核接线与风险变化 |
| 02:14 | 在 `wave.html` 点“对照两次波形”，核对第 4 行，导入 [post-simulated.csv](../examples/post-simulated.csv)，或直接打开 `after.html` | 20 秒有 4 次活动，间隔 5 秒。均值从 300 降至 10 µA。两组记录均为合成演练，不能直接确认为实物根因 |
| 02:38 | 运行 `node verify.cjs`、`node standby-test.cjs`，连接客户端时可另运行 `node verify-native.cjs` | 查阅[目标验收表](../ACCEPTANCE.md)、[原生比对](../validation/native-2.7.0.json)、[独立实板要求](../BLIND_TEST.md) |

## 分步命令

以下命令分别运行。需要嘉立创 EDA 专业版的两条命令带 `--locate`，离线时可将该选项换成 `--project-files`。不要同时使用这两种读取模式。`out` 中如已有同名文件，应另选输出文件名。

```sh
node project-check.cjs examples/power-off/SenseQ/SenseQ.eprj3 --netlist examples/power-off/SenseQ.enet
node senseq.cjs examples/power-off/SenseQ/SenseQ.eprj3 out/budget.html --project-files --config examples/divider.json --markdown
node senseq.cjs examples/power-off/SenseQ/SenseQ.eprj3 out/candidate.html --project-files --config examples/divider.json --try-budget BT22 --markdown
node senseq.cjs examples/power-off/SenseQ/SenseQ.eprj3 out/off.html --config examples/power-off.json --locate --markdown
node senseq.cjs examples/domain-host/SenseQ/SenseQ.eprj3 out/change.html --config examples/domain.json --compare-design examples/domain-local/SenseQ/SenseQ.eprj3 --locate --markdown
node senseq.cjs examples/timed.cir out/wave.html --config examples/timed.json --current examples/pulse-simulated.csv --firmware examples/timer-simulated.cpp --use-current --markdown
node senseq.cjs examples/timed.cir out/after.html --config examples/timed.json --current examples/pulse-simulated.csv --firmware examples/timer-simulated.cpp --use-current --compare-current examples/post-simulated.csv --markdown
```

7.5 周期的单独报告使用 [divider.json](../examples/divider.json) 的副本，只将 `dividerTrials[0].stmCycles` 改为 `7.5`，重跑预算命令。电压与容量属于公开示例的恒压假设，不对应特定电池，也没有考虑放电曲线、温度和全部负载。原始说明见[待机预算](../STANDBY.md)、[关机复核](../POWER_OFF.md)和[改版对比](../REVISION.md)。

想看真实仪表数据、公开案例复盘和模型提取工况的证据，可查阅[仪表核验](../METER_DATA.md)、[模型实测](../MODEL_TEST.md)及[此前的演示步骤](DEMO.md)。以上证据与独立实板盲测分开统计。
