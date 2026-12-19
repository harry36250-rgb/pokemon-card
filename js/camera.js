// 摄像头：开启、关闭、前后切换，并计算识别框在视频原始像素中的位置。
import { CONFIG } from './config.js';

export class Camera {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.facing = 'environment'; // 默认后置摄像头
  }

  get running() {
    return !!this.stream;
  }

  async start() {
    this.stop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头，请用 HTTPS 链接，并在系统浏览器中打开');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: this.facing },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
    this.video.srcObject = this.stream;
    this.video.setAttribute('playsinline', '');
    this.video.muted = true;
    await this.video.play();
  }

  stop() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  async switch() {
    this.facing = this.facing === 'environment' ? 'user' : 'environment';
    if (this.running) await this.start();
  }

  /** 识别框（卡牌比例、居中）在视频原始像素坐标中的矩形 */
  guideRect() {
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    let h = vh * CONFIG.GUIDE_HEIGHT_RATIO;
    let w = h * CONFIG.CARD_ASPECT;
    if (w > vw * 0.9) {
      w = vw * 0.9;
      h = w / CONFIG.CARD_ASPECT;
    }
    return { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
  }
}
