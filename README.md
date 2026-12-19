# local-whisper-intent

宁夏腾云科技有限公司开源的 **端侧 Whisper 语音转文字与中文任务时间意图解析引擎**。

## 核心能力

- **纯端侧语音识别（`localWhisper`）**：基于 `@huggingface/transformers` 在浏览器（WebGPU / WASM）本地加载并运行 Whisper 模型，支持进度回调与本地缓存。
- **混合语音转写调度（`speechToText`）**：支持浏览器端侧 Whisper、Tauri 原生 `whisper.cpp` 与云端 OpenAI 兼容 `/audio/transcriptions` 接口自动切换。
- **中文自然语言时间与任务意图解析（`taskTimeIntent` & `taskDates`）**：精准识别“今天/明天/大后天/下周三”、“上午/下午/晚上/凌晨”、“九点半/14:30”等中文时间表达并自动换算为标准日期时间。

## 快速开始

```bash
npm install
npm run build
npm test
```

## 用法示例

```ts
import { transcribeBlobLocally, parseTaskTime } from '@tengyun/local-whisper-intent';

// 1. 解析中文时间表达
const parsed = parseTaskTime('明天下午三点半提醒我评审架构', true);
// => { date: '...', time: '15:30', label: '明天 15:30', ... }

// 2. 浏览器本地 Whisper 转写音频 Blob
const text = await transcribeBlobLocally(audioBlob);
```

## 开源协议

本项目基于 [Apache License 2.0](LICENSE) 协议开源。
