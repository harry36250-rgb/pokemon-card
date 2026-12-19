"""把识别模型下载到 models/ 目录，之后随网页一起部署，用户端不再访问 Hugging Face。

    python tools/download_model.py            # 从 huggingface.co 下载
    python tools/download_model.py --mirror   # 国内网络可用 hf-mirror.com 镜像
"""
import argparse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = ["config.json", "preprocessor_config.json", "onnx/model_quantized.onnx"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="Xenova/dinov2-small", help="须与 js/config.js 中的 MODEL_ID 一致")
    ap.add_argument("--mirror", action="store_true", help="使用 hf-mirror.com")
    args = ap.parse_args()

    host = "https://hf-mirror.com" if args.mirror else "https://huggingface.co"
    out = ROOT / "models" / args.model
    for f in FILES:
        dest = out / f
        if dest.exists():
            print(f"已存在，跳过 {dest.relative_to(ROOT)}")
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        url = f"{host}/{args.model}/resolve/main/{f}"
        print(f"下载 {url}")
        urllib.request.urlretrieve(url, dest)
        print(f"  {dest.stat().st_size / 1e6:.1f} MB")
    print("完成。若换模型，请同时修改 js/config.js 的 MODEL_ID 并重新生成向量。")


if __name__ == "__main__":
    main()
