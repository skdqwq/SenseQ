# 从休眠测试记录提取工况

这项选配功能把一页测试笔记中的整板休眠目标与实测值整理到“填写读数”。输入中可能同时出现芯片手册电流、整板工作电流和睡眠读数。把其中任意两个数字直接送去计算，会得到误导性的超额和排查顺序。

## 查看本次证据

在源码根目录运行，复核已经保存的模型回复，无需 API 密钥、联网或重新下载权重。

```sh
node note-model.cjs --verify
node records-test.cjs
```

使用 SenseQ 2.1、同一份 [notes-1 任务](condition-notes.js)、[三份输入与预期](examples/note-cases.json)、同一组推理参数。推理时只提供提示和待分析原文，预期留在评分端。模型格式按各自对话模板包装。输出语法只约束字段名和 0 至 99 的整数范围，允许选错、缺失或越界。四次运行均在 CPU 本地完成。

| 模型及量化版本 | 工作电流干扰 | mA 换算 | 缺失整板读数 | 原始运行记录 |
|---|---|---|---|---|
| [Qwen3-1.7B Q8_0](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF) | 通过 | 通过 | 通过 | [3 / 3](validation/models/qwen.json) |
| [Ministral-3-3B-Instruct-2512 Q4_K_M](https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512-GGUF) | 通过 | 通过 | 通过 | [3 / 3](validation/models/mistral.json) |
| [Qwen3-0.6B Q8_0](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF) | 通过 | 通过 | 未通过 | [2 / 3](validation/models/tiny.json) |
| [DeepSeek-R1-Distill-Qwen-1.5B Q5_K_M](https://huggingface.co/unsloth/DeepSeek-R1-Distill-Qwen-1.5B-GGUF)，Unsloth 社区量化 | 未通过 | 未通过 | 未通过 | [0 / 3](validation/models/deepseek.json) |

按三题全对且同一提供方只计一次的口径，通过 **通义千问与 Mistral AI 两家**。不代表其他版本或云端 API 也通过。DeepSeek 的记录仅针对这个社区量化版本、对话模板和格式约束。第三题中，小版 Qwen 选择了传感器所在的第 2 行，程序在进入表单前拒绝该条证据。三个样例规模有限，不能据此估算通用准确率。

| 样例 | 预期目标行 | 预期实测行 | 程序复算 |
|---|---:|---:|---|
| 整板工作 15 mA，休眠读数与目标分列 | 3 | 2 | 45 µA、88 µA，超出 43 µA |
| 待机预算、上电峰值和以 mA 记录的均值 | 1 | 3 | 20 µA、300 µA，超出 280 µA |
| 只有整板目标和单颗芯片电流 | 1 | 0 | 30 µA、缺失，禁止自动填表 |

## 重新运行本地模型

1. 安装 Node.js 24。下载 [llama.cpp b13525](https://github.com/ggml-org/llama.cpp/releases/tag/b13525) 对应平台的推理程序。本次用 Windows x64 CPU 版 `llama-b13525-bin-win-cpu-x64.zip`，运行器报告 build 13525、commit a902b6a89。压缩包 SHA256 为 `efbf88ad0acd55fb7c34109fd4a0cf3b29c7b68aa9da56e6943f53456c8185a2`。
2. 把 `llama-completion` 放在 PATH 中，或将环境变量 `LLAMA_COMPLETION` 设为解压后的可执行文件路径。模型权重与运行器不随项目分发，使用前请查阅各发布方的许可。只下载要复现的模型即可。
3. [模型清单](note-models.json) 列出仓库、固定修订号、文件名、字节数和 SHA256。下载地址按 `https://huggingface.co/{upstream}/resolve/{revision}/{filename}` 拼接。下载后将权重放在源码目录之外。下例在 PowerShell 中按需下载 Qwen3-1.7B 到 `../weights`，已有同名文件时停止。更换 `$id` 即可选择另一行。

```powershell
$id = "qwen"
$model = (Get-Content -Raw -Encoding UTF8 note-models.json | ConvertFrom-Json).$id
$folder = New-Item -ItemType Directory -Path ../weights -Force
$file = Join-Path $folder.FullName $model.filename
if (Test-Path -LiteralPath $file) { throw "目标已存在" }
$url = "https://huggingface.co/$($model.upstream)/resolve/$($model.revision)/$($model.filename)"
curl.exe --fail --location --output $file $url
if ($LASTEXITCODE -ne 0 -or (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $model.sha256) { throw "下载或校验失败" }
```

4. 在项目根目录执行选中模型的命令。每条命令开始时均重新核对完整权重。生成 JSON 后，退出码 0 表示全部通过，2 表示任务存在失败项，1 表示运行出错。重试须更换输出名。

```sh
node note-model.cjs --bench qwen ../weights/Qwen3-1.7B-Q8_0.gguf out/qwen.json
node note-model.cjs --bench mistral ../weights/Ministral-3-3B-Instruct-2512-Q4_K_M.gguf out/mistral.json
node note-model.cjs --bench tiny ../weights/Qwen3-0.6B-Q8_0.gguf out/tiny.json
node note-model.cjs --bench deepseek ../weights/DeepSeek-R1-Distill-Qwen-1.5B-Q5_K_M.gguf out/deepseek.json
node note-model.cjs --verify out/qwen.json out/mistral.json out/tiny.json out/deepseek.json
```

每条记录含 UTC 时间、完整提示、预期、模型最终文本、运行时版本、量化文件及摘要、逐题耗时和评分。`--verify` 会按当前实现重新计算并拒绝不同版本、不同顺序、不同预期或保存分数冲突的记录。它可检查一致性，无法单凭本地文件认证推理来源。硬件、编译选项及推理库版本差异可能影响输出。请保留自己的运行记录。

## 用于排障

```sh
node note-model.cjs --extract qwen ../weights/Qwen3-1.7B-Q8_0.gguf out/reading.json examples/sleep-note.txt
node senseq.cjs --demo out/desk.html
```

打开 `out/desk.html`，选择“休眠电流分解 → 填写读数 → 从本地模型的测试记录中填入读数”。载入 `out/reading.json`。先核对第 3、2 行的原文和单位、测量位置、模式，勾选后再填表。确认误差后点“保存读数”。本例为人工编写的输入，保存时应看到目标 45 µA、基准 88 µA、初始超额 43 µA。不要把演练输入列为样机证据。

- 目前适用每行一条、明确写出整板与休眠状态的中文记录。每条证据只放一个数字及明确电流单位。未知、多个冲突读数、范围、否定或其他工况请先人工整理。规则不能理解任意否定、隐含条件和复杂叙述，需人工核对。
- 模型只选行号。程序从原文重新解析 A、mA、µA、μA、uA、nA 等单位，页面忽略保存的候选数值，二次读取原文。未发现完整证据时保持输入为空。板上连接、电流积分、支路估算、故障顺序始终由本地规则计算。
- 候选文件包含原文，须妥善保管。模型运行无需传送网表，网页也不上传原文。仅显式运行 `node note-model.cjs --api-bench 厂商ID 模型版本 out/api.json --send-public-cases` 时此脚本才发送三道公开题，可能收费。目前没有云端 API 实测记录。
- `models.cjs` 中的电路计算题属于另一组任务。`models-test.cjs` 的 10 家接口模拟与上表的工况任务分开，不累计通过数。
