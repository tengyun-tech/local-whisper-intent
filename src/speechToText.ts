import type { SpeechSettings as AppSettings } from './types';
import { transcribeBlobLocally } from './localWhisper';

function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { __TAURI_INTERNALS__?: unknown; __TAURI__?: unknown };
  return Boolean(w.__TAURI_INTERNALS__ || w.__TAURI__);
}

function buildTranscriptionsUrl(apiBaseUrl: string): string {
  const clean = (apiBaseUrl || 'https://api.openai.com/v1')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '');
  if (/\/audio\/transcriptions$/i.test(clean)) return clean;
  return `${clean}/audio/transcriptions`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export interface LocalWhisperStatus {
  available: boolean;
  binary_found: boolean;
  model_found: boolean;
  model_path: string;
  hint: string;
}

export async function checkLocalWhisperStatus(modelPath?: string): Promise<LocalWhisperStatus> {
  if (isTauriRuntime()) {
    const invoke = (window as any).__TAURI_INTERNALS__?.invoke;
    if (invoke) {
      return (await invoke('check_local_whisper_status', {
        modelPath: modelPath?.trim() || null,
      })) as LocalWhisperStatus;
    }
  }
  return {
    available: false,
    binary_found: false,
    model_found: false,
    model_path: '~/.zhijimate/models/ggml-base.bin',
    hint: '本地离线 Whisper 需在原生桌面端运行（浏览器预览模式请使用云端语音转写）。',
  };
}

/**
 * Transcribe a recorded audio Blob using either:
 * - Scheme B: Zero-install 100% Local Offline Whisper (in-app WASM/ONNX, works in Web & Tauri!)
 * - Scheme A: OpenAI-compatible `/audio/transcriptions` endpoint
 */
export async function transcribeAudioBlob(
  blob: Blob,
  settings: AppSettings,
  signal?: AbortSignal,
): Promise<string> {
  // Scheme B: Zero-Install In-App Local Offline Whisper (no brew, no ffmpeg, zero audio upload!)
  if (settings.sttEngine === 'local') {
    return transcribeBlobLocally(blob);
  }

  const targetUrl = buildTranscriptionsUrl(settings.apiBaseUrl ?? '');
  const model = settings.sttModel?.trim() || 'whisper-1';
  const ext = blob.type.includes('mp4')
    ? 'm4a'
    : blob.type.includes('ogg')
    ? 'ogg'
    : blob.type.includes('wav')
    ? 'wav'
    : 'webm';

  // 1. Inside Tauri 2 native runtime: send via Rust proxy_audio_transcription (zero CORS)
  if (isTauriRuntime()) {
    const invoke = (window as any).__TAURI_INTERNALS__?.invoke;
    if (invoke) {
      const audioBase64 = await blobToBase64(blob);
      if (signal?.aborted) return '';
      const res = (await invoke('proxy_audio_transcription', {
        url: targetUrl,
        apiKey: (settings.apiKey ?? '').trim(),
        model,
        filename: `voice.${ext}`,
        mimeType: blob.type || 'audio/webm',
        audioBase64,
      })) as { status: number; body: string };

      if (res.status < 200 || res.status >= 300) {
        throw new Error(`语音识别失败 (HTTP ${res.status}): ${res.body.slice(0, 120)}`);
      }
      const data = JSON.parse(res.body);
      return String(data.text || '').trim();
    }
  }

  const form = new FormData();
  form.append('file', blob, `voice.${ext}`);
  form.append('model', model);
  form.append('language', 'zh');

  const headers: Record<string, string> = {
    Authorization: `Bearer ${(settings.apiKey ?? '').trim()}`,
  };
  const isDev = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);

  // 2. In Vite dev server, route through same-origin /api/llm-proxy (preserves multipart Content-Type)
  const response = isDev
    ? await fetch('/api/llm-proxy', {
        method: 'POST',
        headers: {
          ...headers,
          'x-llm-target': targetUrl,
        },
        body: form,
        signal,
      })
    : await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: form,
        signal,
      });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`语音识别失败 (HTTP ${response.status})${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }

  const data = await response.json();
  return String(data?.text || '').trim();
}
