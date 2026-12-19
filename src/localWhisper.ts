/**
 * Zero-Install 100% Local Offline Whisper Engine (In-App WebAssembly / ONNX)
 *
 * - Requires ZERO external CLI tools (no brew, no ffmpeg, no whisper-cli).
 * - Downloads quantized multilingual Whisper model once with a live progress bar
 *   and caches it permanently in local browser / Tauri WebView storage.
 * - Decodes MediaRecorder Blob directly to 16kHz mono Float32Array via AudioContext.
 * - Runs 100% locally on-device with ZERO audio uploaded to any server.
 */

const MODEL_ID = 'Xenova/whisper-tiny';
const READY_STORAGE_KEY = 'zhijimate_local_whisper_ready_v1';

export interface WhisperDownloadProgress {
  status: 'idle' | 'downloading' | 'loading' | 'ready' | 'error';
  percent: number;
  detail: string;
}

let cachedPipeline: any = null;
let loadingPromise: Promise<any> | null = null;

export function isLocalWhisperCached(): boolean {
  try {
    return localStorage.getItem(READY_STORAGE_KEY) === MODEL_ID;
  } catch {
    return false;
  }
}

export async function ensureLocalWhisperReady(
  onProgress?: (p: WhisperDownloadProgress) => void
): Promise<any> {
  if (cachedPipeline) {
    onProgress?.({ status: 'ready', percent: 100, detail: '本地离线语音模型已就绪（零音频上传）' });
    return cachedPipeline;
  }

  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      onProgress?.({ status: 'loading', percent: 5, detail: '正在初始化本地 WebAssembly 语音引擎…' });
      const { pipeline, env } = await import('@huggingface/transformers');

      // Use domestic HuggingFace mirror for fast one-click download in China, cached permanently in browser Cache API
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      (env as any).remoteHost = 'https://hf-mirror.com/';

      const progressMap = new Map<string, number>();

      const transcriber = await pipeline('automatic-speech-recognition', MODEL_ID, {
        dtype: 'q8',
        progress_callback: (info: any) => {
          if (info?.status === 'progress' && typeof info.progress === 'number') {
            progressMap.set(String(info.file || 'model'), info.progress);
            const vals = Array.from(progressMap.values());
            const avg = Math.round(vals.reduce((a, b) => a + b, 0) / Math.max(vals.length, 1));
            onProgress?.({
              status: 'downloading',
              percent: Math.min(99, Math.max(8, avg)),
              detail: `正在自动下载离线语音包 (${avg}%)…`,
            });
          } else if (info?.status === 'ready') {
            onProgress?.({ status: 'ready', percent: 100, detail: '本地离线语音模型已就绪（断网可用）' });
          }
        },
      });

      cachedPipeline = transcriber;
      try {
        localStorage.setItem(READY_STORAGE_KEY, MODEL_ID);
      } catch {}
      onProgress?.({ status: 'ready', percent: 100, detail: '本地离线语音模型已就绪（断网可用）' });
      return transcriber;
    } catch (err: any) {
      loadingPromise = null;
      const msg = err?.message || '离线语音包加载失败，请检查网络连接后重试';
      onProgress?.({ status: 'error', percent: 0, detail: msg });
      throw new Error(msg);
    }
  })();

  return loadingPromise;
}

/**
 * Decode any recorded Blob (webm/mp4/ogg/wav) to 16kHz mono Float32Array PCM in pure Web Audio API.
 */
async function decodeBlobTo16kPcm(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const targetSampleRate = 16000;
    const frameCount = Math.ceil(decoded.duration * targetSampleRate);
    const offline = new OfflineAudioContext(1, Math.max(1, frameCount), targetSampleRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function transcribeBlobLocally(blob: Blob): Promise<string> {
  const transcriber = await ensureLocalWhisperReady();
  const pcm16k = await decodeBlobTo16kPcm(blob);
  const output = await transcriber(pcm16k, {
    language: 'chinese',
    task: 'transcribe',
    chunk_length_s: 30,
    stride_length_s: 5,
  });
  return String(output?.text || '').trim();
}
