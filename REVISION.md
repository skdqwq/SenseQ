# 改版对比

同一块板，先看改动的引脚，再看电气结果。对照只用两份网表的原值。采样电流、操作记录、示例读数和界面上的试改值不会迁移给新版。

## 在网页试用

打开 `offline/SenseQ.html`，选择“改版对比”，载入“上拉改接电源”。点击“对照原图”即可切换 R3.1 和 R4.1。原理图来自两份嘉立创工程的独立导出。两份原生原理图检查均通过。当 VHOST 为 3.3 V、VSENS 为 0 V 时，原版在 U2.3 和 U2.4 存在上拉到 VHOST 的路径。新版已核对 R3 和 R4 改接 VSENS。仍须检查主控驱动、内部上拉和外设实际断电状态。

“调整反馈和上拉电阻”案例仅改变三个阻值，可查看 BME280 的标称供电从 4.389 V 变为约 3.295 V，以及 SDA 和 SCL 的上升时间变化。供电扫描的结果取决于实际填入的公差和模型。

使用自己的板时，先导入原版 `.enet`，按需设置休眠电位和供电假设，再在“改版对比”里选新版网表。“导出对比单”保存 Markdown。“导出记录”会将两份网表与当前设置保存到 JSON，重新导入时从原始输入重新计算。请先确认是否适合分享。

## 使用命令行

```sh
node senseq.cjs examples/domain-host/SenseQ.enet out/change.html --compare-design examples/domain-local/SenseQ.enet --config examples/domain.json --markdown
node senseq.cjs examples/domain-host/SenseQ/SenseQ.eprj3 out/native-change.html --compare-design examples/domain-local/SenseQ/SenseQ.eprj3 --config examples/domain.json --locate --markdown
node senseq.cjs examples/risk/SenseQ.enet out/voltage.html --compare-design examples/nominal/SenseQ.enet --config examples/conditions.json --markdown
```

- 第一条只需要 Node.js 24 和源代码包。第二条使用已安装的嘉立创专业版 CLI，在两个独立的临时副本上导出网表和实际图页坐标。用 `--page` 和 `--compare-page` 分别指定两版页面。只在两份图页都有对应位置时开放并排定位。普通网表不包含原图坐标。
- 第三条使用 `examples/conditions.json` 中的条件。网页内置稳压示例另设置默认电阻公差 1%，比较时请保持公差一致。
- 只有一个电池端口可定位时，可指定 `--battery-voltage 3.7`。该数值仅作用于独立电阻通路。电池、开关、转换器与负载的额定能力按原版 `powerChains` 对应的端点和条件单独校核。
- `revision` 保存接线变化、器件字段、结果分类与适用范围。`session.revision` 保存用于重新计算的新版输入。原有 `triage` 继续对应原版。交样封存与改版对比相互独立。

## 如何判读

- **新增或升高** 表示新版首次出现该线索或风险加重。
- **无法确认** 包括无法对齐的器件、断路、型号或约束改变、缺少回流及覆盖不足。供电通路消失不等于用了零电流。
- **降低** 仅表示某项已知风险或理论电阻损耗降低，仍需确认实际工况。更换开关要核对额定条件、挡位和封装。
- **仍需关注** 表示两版均有相关线索或本次估算未改善。

按位号和脚号对齐，统计新增、移除、接线、脚名和选取的器件属性。只有端点集合完全相同、至少两个端点、无新旧同名冲突时才合并纯改名。重编号、大量改名、跨页或层次拆分可能无法对齐。共同位号不足较大版本的一半会暂停“降低”判定。展示最多 1000 项原始改动、180 项风险记录和当前页的 50 项可定位改动。

当前覆盖电池电阻网络、已声明的开关供电路径、接口上拉、工作电压、总线、部分电容标注、地脚和指示灯。未核对 PCB 走线、工艺、散热和固件。每次改板后仍应运行原生检查并独立验证功能和电流。

## 本机复现

```sh
node revision-test.cjs
node verify.cjs
node verify-offline.cjs
node desk-test.cjs offline/SenseQ.html
node verify-native.cjs
```

浏览器测试需要 Playwright 和 Chromium，原生测试需要嘉立创 EDA 专业版 CLI。回归用例包括反向改动、断线、漏装、替代型号、网名变化、无法共用的工况、错误输入、同一电阻网络的 42 组数值变体，以及修改导出结论后重新载入的复算。构造网表和演示工程只用于软件验证。
