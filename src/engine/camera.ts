/**
 * 웹캠 입력 관리.
 * getUserMedia로 스트림을 얻고 video 엘리먼트에 부착한 뒤,
 * loadedmetadata가 발생할 때까지 await — 그래야 video.videoWidth/Height가 0이 아닌 값이 된다.
 *
 * 절대 원칙: dispose()가 모든 자원(track)을 정리해야 한다.
 * 핫 리로드나 라우트 이동 시 카메라 LED가 꺼지지 않는 가장 흔한 원인이 이 정리 누락.
 */

import { CANVAS_W, CANVAS_H } from './constants';
import type { EngineError } from './types';

export class CameraError extends Error {
  readonly engineError: EngineError;

  constructor(engineError: EngineError, cause?: unknown) {
    super(engineError.kind);
    this.name = 'CameraError';
    this.engineError = engineError;
    if (cause !== undefined) {
      // strict 환경에서 native Error.cause를 안전하게 부착.
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

export class Camera {
  private stream: MediaStream | null = null;
  private readonly video: HTMLVideoElement;

  constructor(video: HTMLVideoElement) {
    this.video = video;
  }

  /**
   * 카메라 권한 요청 → 스트림 부착 → loadedmetadata 대기 → play().
   * 실패 시 CameraError(engineError 포함) throw.
   */
  async start(): Promise<void> {
    if (this.stream) return;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: CANVAS_W },
          height: { ideal: CANVAS_H },
          facingMode: 'user',
        },
        audio: false,
      });
    } catch (cause) {
      const kind: EngineError['kind'] =
        cause instanceof DOMException && cause.name === 'NotAllowedError'
          ? 'camera_denied'
          : 'camera_unavailable';
      throw new CameraError({ kind, cause }, cause);
    }

    this.stream = stream;
    this.video.srcObject = stream;
    this.video.muted = true;
    this.video.playsInline = true;

    await this.waitLoadedMetadata();

    try {
      await this.video.play();
    } catch (cause) {
      // 자동 재생 차단 등. 권한이 있는데도 실패한 경우 unknown으로 보고.
      this.dispose();
      throw new CameraError({ kind: 'unknown', cause }, cause);
    }
  }

  /**
   * 모든 트랙 정지 + video.srcObject 해제.
   * 멱등 — 여러 번 호출해도 안전.
   */
  dispose(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.video.srcObject) {
      this.video.srcObject = null;
    }
  }

  /**
   * 원본 video 픽셀 너비. 좌우 반전되지 않은 raw 값.
   * loadedmetadata 후에만 의미 있는 값.
   */
  get videoWidth(): number {
    return this.video.videoWidth;
  }

  get videoHeight(): number {
    return this.video.videoHeight;
  }

  /** start() 후 항상 같은 video 엘리먼트 참조. handTracker.send()의 입력으로 사용. */
  get element(): HTMLVideoElement {
    return this.video;
  }

  private waitLoadedMetadata(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.video.readyState >= 1 && this.video.videoWidth > 0) {
        resolve();
        return;
      }
      const onLoaded = (): void => {
        cleanup();
        resolve();
      };
      const onError = (): void => {
        cleanup();
        reject(new CameraError({ kind: 'camera_unavailable' }));
      };
      const cleanup = (): void => {
        this.video.removeEventListener('loadedmetadata', onLoaded);
        this.video.removeEventListener('error', onError);
      };
      this.video.addEventListener('loadedmetadata', onLoaded);
      this.video.addEventListener('error', onError);
    });
  }
}
