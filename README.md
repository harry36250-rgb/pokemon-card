# 宝可梦卡牌识别 Demo

在线体验：https://harry36250-rgb.github.io/pokemon-card/ （首次打开约下载 40 MB）

纯静态网页：打开摄像头，点「开始识别」后自动连续识别识别框里的卡牌，连续几帧认出同一张卡才显示结果，并按预设目标卡组用四种颜色提示：绿色需要（有提示音，可点「收下这张」）、蓝色已集齐、灰色不在卡组里、黄色认不出。没有摄像头权限时可以用「拍照 / 选图识别」。所有识别都在浏览器本地完成，不需要后端，也不访问国外 CDN 或 Hugging Face。

第一版卡库用 [TCGdex](https://tcgdex.dev/) 上英文版 Mega Evolution 系列（me01，188 张）的卡图，仅用于内部演示。视频里那包是日版「メガブレイブ」（M1L），TCGdex 有它的卡牌信息但没有卡图；英文版收录了同样的插画，所以先用英文图。卡名会显示英文。

## 识别原理

1. 从视频中裁出识别框区域，等比缩放后贴到 224×224 的正方形画布上（`js/preprocess.js`）。
2. 用图片特征模型 DINOv2-small（量化版，约 20 多 MB）把画面变成一个 384 维向量（`js/embedder.worker.js`，在后台线程运行）。
3. 与提前算好的卡牌库向量逐一比较相似度，取前 3 名（`js/matcher.js`）。比较前先减去全库平均向量，否则少数卡会和什么画面都很像，总抢第一名。
4. 最近 4 帧里有 3 帧指向同一张卡，且分数和领先幅度达标，才确认结果；确认后锁定，卡牌移开约 0.6 秒后解锁（`js/stabilizer.js`）。
5. 查目标卡组（`data/deck.json` 预设，收集进度存在浏览器本地，刷新不丢），给出需要 / 已集齐 / 不需要的提示；框里有东西但约 2 秒都确认不了，提示认不出（`js/deck.js`）。

## 目录结构

```
index.html                 扫描页面
css/style.css              样式（手机优先，大按钮）
js/
  config.js                所有参数：模型、帧率、确认帧数、分数门槛
  app.js                   页面主逻辑
  camera.js                摄像头开关、前后切换、识别框位置
  preprocess.js            卡图预处理（网页和建库共用）
  embedder.js              Worker 封装
  embedder.worker.js       加载本地模型，计算向量
  matcher.js               向量文件读写、相似度检索
  stabilizer.js            连续帧确认与锁定
  deck.js                  目标卡组判断
data/
  cards.json               卡牌信息（脚本生成）
  embeddings.bin           卡牌向量（工具页生成）
  deck.json                目标卡组
cards/                     卡图（脚本下载）
models/                    识别模型（脚本下载，随网页部署）
vendor/                    Transformers.js 4.3.2 与 ONNX Runtime Web 运行文件（已放好）
tools/
  fetch_cards.py           从 TCGdex 下载卡牌信息和卡图
  download_model.py        下载模型（支持 hf-mirror.com 镜像）
  build-embeddings.html    在浏览器里生成 embeddings.bin
test/logic.test.mjs        逻辑模块单元测试
```

## 跑起来（在自己电脑上，需要 Python 3）

```bash
# 1. 下载模型到 models/（国内网络加 --mirror）
python tools/download_model.py --mirror

# 2. 下载卡牌信息和卡图，生成 data/cards.json 和示例 data/deck.json
python tools/fetch_cards.py --lang en --set me01 --quality low

# 3. 启动本地服务器
python -m http.server 8000
#    浏览器打开 http://localhost:8000/tools/build-embeddings.html
#    点「开始生成」，把下载的 embeddings.bin 放进 data/

# 4. 打开 http://localhost:8000/ ，点「开始识别」
```

电脑上用 `localhost` 可以直接调用摄像头。手机测试必须用 HTTPS 链接（例如部署到 GitHub Pages 后访问）。

改了卡牌库或换了模型，都要重新做第 3 步。

## 调参

都在 `js/config.js`：

- `SCAN_FPS`：每秒识别几帧，默认 5。手机慢时会自动跳帧。
- `STABLE_WINDOW` / `STABLE_AGREE`：确认需要的帧数，默认 4 帧中 3 帧。
- `MIN_SCORE` / `MIN_MARGIN`：分数门槛和第一名领先第二名的幅度。默认值来自客户视频截图的测试（见下），需要用真实卡牌对着摄像头试，看「调试信息」里的分数再定。
- `RELEASE_FRAMES`：卡牌移开多少帧后解锁。

## 部署

整个目录就是网站，没有构建步骤。

- **GitHub Pages**：推到仓库，在 Settings → Pages 选分支即可。国内访问不稳定，只适合内部看效果。
- **给客户演示前**：把同一份文件上传到国内静态托管（阿里云 OSS、腾讯云 COS 等），代码不用改。

`vendor/ort/ort-wasm-simd-threaded.wasm` 约 14 MB，`models/` 约 20 多 MB，首次打开要等一会，之后浏览器会缓存。

## 实测结果（2026-12-19）

- 用客户视频第 29.5–30.5 秒手持的 Lt. Surge's Bargain（全图闪卡，有运动模糊、手指遮挡、后面压着别的卡）截了 3 帧，卡牌摆正后 3 帧都认对了，得分 0.26–0.35。
- 卡牌转了 90° 时认不出来，所以识别时卡牌要竖着、正着放进框里。
- 无头 Chrome 里单帧识别约 260–330 毫秒，相当于每秒 3 帧左右；手机会更慢，需要真机测。
- 还没用真实摄像头和手机测过。

## 端到端测试（无头 Chrome + 模拟摄像头）

用一段模拟摄像头画面（卡图静止 3 秒、视频里手持的 Lt. Surge 卡 2.5 秒、空白桌面交替）跑完整页面：Mega Lucario ex 显示绿色需要，Lt. Surge's Bargain 绿色需要（已有 1 / 2），Bulbasaur 蓝色已集齐，Sizzlipede 灰色不在卡组里；空白桌面不出结果。全程没有向外部网站发请求。

## 路线图

第一步（当前）：打开链接即用；开始识别后显示卡名和卡图；预设目标卡组四色提示；卡库为英文版 Mega Evolution 188 张。

第二步：卡牌转向也能识别（`js/matcher.js` 已支持一张卡多个方向的向量，建库工具待加）、手机提速（多线程、静止时跳帧）、日版或中文卡图、用户自己编辑卡组、国内静态托管。

## 已知限制

- 卡牌须竖着、正着放在识别框里，没有自动找卡和旋转。
- 连续翻两张完全相同的卡时，需要中间把卡移开一下（约半秒），否则第二张不会再次提醒。
- 卡组只判断「在不在」，没有收集数量和进度。
- 卡图版权属于官方，仅用于内部演示。

## 测试

```bash
npm test    # 或 node --test test/*.test.mjs
```
