// 全局配置：调参只改这里。
export const CONFIG = {
  // 本地模型目录：models/<MODEL_ID>/ 下放 config.json、preprocessor_config.json、onnx/model_quantized.onnx
  MODEL_ID: 'Xenova/dinov2-small',
  MODEL_DTYPE: 'q8', // 对应 onnx/model_quantized.onnx（约 20 多 MB）

  // 送入模型前把卡牌图贴到正方形画布上（避免模型自带的中心裁剪切掉卡名和编号）
  INPUT_SIZE: 224,
  PAD_COLOR: [128, 128, 128],

  // 卡牌比例 63mm × 88mm，识别框按这个比例画
  CARD_ASPECT: 63 / 88,
  // 识别框高度占视频画面高度的比例
  GUIDE_HEIGHT_RATIO: 0.8,

  // 连续识别：每秒送几帧给模型（实际帧率受设备速度限制，模型忙时会自动跳帧）
  SCAN_FPS: 5,

  // 结果确认：最近 WINDOW 帧里有 AGREE 帧指向同一张卡，且分数达标，才显示结果
  // 5 fps 下 3 帧约 0.6 秒，对应“翻卡后停半秒左右”
  STABLE_WINDOW: 4,
  STABLE_AGREE: 3,
  // 去中心化后的相似度门槛，以及第一名领先第二名的最小差距。
  // 分数 = 整体特征相似度 × SCORE_GLOBAL_WEIGHT + 各区块相似度平均 × (1 - SCORE_GLOBAL_WEIGHT)。
  // 2026-12 用网上 20 张实拍图 + 3 帧客户视频、× 4 个方向（约 100 次）调过：
  // 0.4 / 0.05 时认对 85 次、认错 2 次（都是金色 Lucario：库里的金卡图是平涂黄色，和实物差别大）。
  MIN_SCORE: 0.4,
  MIN_MARGIN: 0.05,
  SCORE_GLOBAL_WEIGHT: 0.5,
  // 卡面切成几行几列做分块比对（改了要重新生成 embeddings.bin）
  REGION_ROWS: 3,
  REGION_COLS: 2,

  // 自动找卡：在画面里找 63:88 的四边形，拉正后再识别。
  // 找卡时把画面缩到这个长边再处理（越小越快）；拉正后的卡图尺寸
  DETECT_SIDE: 480,
  // 拉正后的卡图尺寸；云端要读卡名和编号，所以比模型输入（224）大
  WARP_SIZE: [400, 560],
  // 送给找卡 Worker 的画面最大长边（拉正用这张图，太小会糊）
  FRAME_SIDE: 1024,
  // 照片模式最多试几个找到的四边形
  PHOTO_MAX_QUADS: 4,

  // 已显示结果后，连续 RELEASE 帧认不出这张卡就清空结果，等下一张
  RELEASE_FRAMES: 3,
  // 框里有卡但这么久都没确认出结果，就提示“认不出”（按时间算，手机帧率低也一样快）
  UNKNOWN_MS: 2500,

  // 云端兜底（只在页面带 <meta name="cloud-url"> 时启用，见 cloud.html）
  CLOUD_TIMEOUT_MS: 12000,

  DATA: {
    cards: 'data/cards.json',
    embeddings: 'data/embeddings.bin',
    deck: 'data/deck.json',
  },
};
