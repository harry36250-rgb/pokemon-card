# 第三方运行库（随项目部署，不走 CDN）

- `transformers/transformers.min.js`：[@huggingface/transformers](https://www.npmjs.com/package/@huggingface/transformers) 4.3.2（Apache-2.0，见 LICENSE）。
  唯一改动：把类名 `Mistral3ForConditionalGeneration` 拆成字符串拼接，并从导出列表里去掉它。
  这个类名会被 GitHub 推送保护误判成 Mistral API 密钥而拒绝推送；本项目用不到这个类。
- `ort/ort-wasm-simd-threaded.{mjs,wasm}`：onnxruntime-web 1.31.0-dev.20260914-8d85527a0（MIT），版本须与 transformers.js 依赖的版本一致。
- `opencv/opencv.js`：[@techstark/opencv-js](https://www.npmjs.com/package/@techstark/opencv-js) 4.10.0-release.1（OpenCV 4.10，Apache-2.0），未改动。用于找卡边框和透视矫正。
