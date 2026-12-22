# CARD SCANNER · 宝可梦卡牌识别

在线体验：https://harry36250-rgb.github.io/pokemon-card/ （首次进入扫卡页约下载 40 MB 识别模型）

黑金风格的单页网站：点击 3D 精灵球开场，卡牌飞出组成卡牌墙；左侧菜单有扫卡识别、牌库（「我的」收藏和阵容、「全部卡牌」筛选）以及几个敬请期待的功能。扫卡识别先在浏览器本地找卡、比对，本地认不出或锁定后，再请云端视觉模型读卡复核（需要部署 `server/`，见 [server/README.md](server/README.md)）。收藏和最近识别存在浏览器本地。

旧网址 `cloud.html`、`proposal-dark.html` 会自动跳转到主页面。之前的基础版（本地）和增强版（云端）页面保留在分支 `legacy-basic-cloud`；更早的纯本地代码在分支 `v1-local`。

开场参数：网址加 `?intro=zoom` 换成“镜头冲进球里”的开场，加 `?ball=gold` 换成全金精灵球，加 `?skip` 跳过开场。

卡牌中文：有官方中文资料的卡（188 张里 183 张）取自宝可梦官方繁体中文卡牌库，转成简体（`data/cards-zh.json`，`official: true`）；其余为参考译文。

第一版卡库用 [TCGdex](https://tcgdex.dev/) 上英文版 Mega Evolution 系列（me01，188 张）的卡图，仅用于内部演示。视频里那包是日版「メガブレイブ」（M1L），TCGdex 有它的卡牌信息但没有卡图；英文版收录了同样的插画，所以先用英文图。卡名会显示英文。

## 识别原理

1. **自动找卡**（`js/detector.worker.js`，OpenCV.js，后台线程）：在画面里找 63:88 的四边形（卡牌边框），用透视变换把卡拉正成竖放的标准卡图。横放、斜拍的卡都会被转正；找不到卡时退回识别框。
2. 拉正后的卡图等比缩放贴到 224×224 正方形画布（`js/preprocess.js`）。
3. 图片特征模型 DINOv2-small（量化版，约 20 多 MB）输出整体特征，以及卡面切成 3×2 共 6 块的区块特征（`js/embedder.worker.js`）。
4. 与提前算好的卡牌库向量比较（`js/matcher.js`）：分数 = 整体相似度 × 0.5 + 6 块相似度平均 × 0.5，一两块被反光盖住也能认。比较前先减去全库平均向量（避免少数卡和什么都像）。库里每张卡存正放和倒放两个方向，卡倒着拿也能认。库里还有一张“卡背”，最像卡背时不算认出。
5. 摄像头模式：最近 4 帧里有 3 帧指向同一张卡，且分数和领先幅度达标，才确认结果；确认后锁定，卡牌移开约 0.6 秒后解锁（`js/stabilizer.js`）。拍照模式：照片里找到的几个四边形、画面中央几个卡牌比例框、整张图各识别一次，取最可信的结果。
6. 云端识别（`js/cloud.js`）：框里有卡 2.5 秒还没认出、或拍照没把握时，把拉正后的卡面发给 `server/` 转发服务，让视觉大模型读出卡名、编号、系列。按英文卡名（日文卡也让模型给英文名）对回卡库：在库里就按卡组提示；不在库里就用紫色显示卡名和系列。每次进框只问一次云端。
7. 识别结果显示卡牌完整介绍、所属阵容和是否已收集，可以一键收进「我的」；框里有卡但都确认不了时，提示未识别到卡牌。

## 目录结构

```
index.html                 主页面（开场、卡牌墙、扫卡、牌库）
cloud.html, proposal-dark.html  旧网址，自动跳转到主页面
css/proposal-dark.css      样式
js/
  proposal-dark.js         页面主逻辑：开场、卡牌墙、卡牌介绍、牌库、收藏
  scan-dark.js             扫卡识别流程（本地识别 + 云端兜底和复核）
  ball3d.js                3D 精灵球（由 tools/ball3d.src.js 打包）
  config.js                所有参数：模型、帧率、确认帧数、分数门槛
  camera.js                摄像头开关、识别框位置
  preprocess.js            卡图预处理（网页和建库共用）
  embedder.js              Worker 封装
  embedder.worker.js       加载本地模型，计算向量（整体 + 分块）
  detector.js              找卡 Worker 封装
  detector.worker.js       OpenCV.js 找卡边框并拉正
  cloud.js                 云端识别：发图、把结果对回卡库
server/                    云端识别转发服务（Cloudflare Workers / Node）
  matcher.js               向量文件读写、相似度检索
  stabilizer.js            连续帧确认与锁定
  deck.js                  目标卡组判断（单元测试用）
data/
  cards.json               卡牌信息（脚本生成）
  embeddings.bin           卡牌向量（工具页生成）
  deck.json                第一次打开时「我的」收藏的初始数据
  cards-detail.json        卡牌详细资料（TCGdex）
  cards-zh.json            卡牌中文
cards/                     卡图（脚本下载）
models/                    识别模型（脚本下载，随网页部署）
vendor/                    Transformers.js 4.3.2、ONNX Runtime Web、OpenCV.js 4.10 运行文件（已放好）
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
- `MIN_SCORE` / `MIN_MARGIN`：分数门槛和第一名领先第二名的幅度，默认 0.4 / 0.05，用网上实拍照片调过。默认值来自客户视频截图的测试（见下），需要用真实卡牌对着摄像头试，看「调试信息」里的分数再定。
- `RELEASE_FRAMES`：卡牌移开多少帧后解锁。

## 部署

整个目录就是网站，没有构建步骤。

- **GitHub Pages**：推到仓库，在 Settings → Pages 选分支即可。国内访问不稳定，只适合内部看效果。
- **给客户演示前**：把同一份文件上传到国内静态托管（阿里云 OSS、腾讯云 COS 等），代码不用改。

`vendor/ort/ort-wasm-simd-threaded.wasm` 约 14 MB，`models/` 约 20 多 MB，`vendor/opencv/opencv.js` 约 10 MB（模型加载完后在后台加载），首次打开要等一会，之后浏览器会缓存。

## 实测结果（2026-12-19）

用网上 20 张实拍照片（多数在评级盒里）和客户视频 3 帧截图测试，加入自动找卡和分块比对后：

- 整张照片直接识别：17 张卡面认对 16 张（优化前 4 张），认错 1 张。照片转 90° / 180° / 270° 共 51 次，认对 48 次。
- 卡放进识别框：17 张认对 16 张，没有认错（和优化前一样）。卡背 12 次全部正确拒识。
- 金色 Mega Lucario #188 认不好：库里这张金卡的图是平涂黄色，和实物差别大，要换真卡照片。
- 客户视频是日文卡，库里只有英文图，3 帧认对 1 帧，没有认错；要加入日文卡图。
- 无头 Chrome 里单帧（找卡 + 识别）约 300 毫秒；拍照识别约 1–2 秒。手机会更慢，需要真机测。

## 端到端测试（无头 Chrome + 模拟摄像头）

用一段模拟摄像头画面（卡图静止 3 秒、视频里手持的 Lt. Surge 卡 2.5 秒、空白桌面交替）跑完整页面：Mega Lucario ex 显示绿色需要，Lt. Surge's Bargain 绿色需要（已有 1 / 2），Bulbasaur 蓝色已集齐，Sizzlipede 灰色不在卡组里；空白桌面不出结果。全程没有向外部网站发请求。

## 路线图

第一步（当前）：打开链接即用；开始识别后显示卡名和卡图；预设目标卡组四色提示；卡库为英文版 Mega Evolution 188 张。

第二步：~~卡牌转向也能识别~~（已完成：自动找卡并拉正）、手机提速（多线程、静止时跳帧）、日版或中文卡图、用户自己编辑卡组、国内静态托管。

## 已知限制

- 卡库用的是官方卡图，个别特殊工艺卡（如金卡）和实物差别大，容易认不出。
- 连续翻两张完全相同的卡时，需要中间把卡移开一下（约半秒），否则第二张不会再次提醒。
- 卡组只判断「在不在」，没有收集数量和进度。
- 卡图版权属于官方，仅用于内部演示。

## 测试

```bash
npm test    # 或 node --test test/*.test.mjs
```
