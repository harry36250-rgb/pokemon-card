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
  // 参考：客户视频里手持、模糊、有手指遮挡的 Lt. Surge 卡，正确结果得分 0.26–0.35，第二名低 0.01–0.09。
  // 卡牌静止放进识别框时分数会更高；正式演示前用真卡再调。
  MIN_SCORE: 0.2,
  MIN_MARGIN: 0.02,
  // 已显示结果后，连续 RELEASE 帧认不出这张卡就清空结果，等下一张
  RELEASE_FRAMES: 3,
  // 框里有东西但这么多帧都没确认出结果，就提示“认不出”（5 fps 下约 2 秒）
  UNKNOWN_FRAMES: 10,

  DATA: {
    cards: 'data/cards.json',
    embeddings: 'data/embeddings.bin',
    deck: 'data/deck.json',
  },
};
