"""从 TCGdex 下载一个系列的卡牌信息和卡图，生成 data/cards.json。

开发期在自己电脑上运行一次即可，只用 Python 标准库：
    python tools/fetch_cards.py --lang ja --set M1L

M1L 是日版「メガブレイブ」（视频里那包卡）。如果 TCGdex 上的编号不同，脚本会列出名字相近的系列。
卡图仅用于内部演示；对外商用前需要解决版权授权。
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

API = "https://api.tcgdex.net/v2"
ROOT = Path(__file__).resolve().parent.parent
UA = {"User-Agent": "card-scanner-demo/0.1"}


def get_json(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def download(url, dest, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                dest.write_bytes(r.read())
            return True
        except (urllib.error.URLError, TimeoutError) as e:
            print(f"  重试 {i + 1}/{retries}: {e}")
            time.sleep(2)
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", default="ja", help="TCGdex 语言代码，如 ja、zh-tw、zh-cn、en")
    ap.add_argument("--set", default="M1L", help="TCGdex 系列 ID")
    ap.add_argument("--quality", default="high", choices=["high", "low"])
    ap.add_argument("--ext", default="webp", choices=["webp", "png"])
    args = ap.parse_args()

    try:
        s = get_json(f"{API}/{args.lang}/sets/{args.set}")
    except urllib.error.HTTPError as e:
        print(f"找不到系列 {args.set}（HTTP {e.code}）。{args.lang} 下名字或编号相近的系列：")
        for item in get_json(f"{API}/{args.lang}/sets"):
            text = f"{item.get('id')} {item.get('name')}"
            if args.set.lower()[:1] in text.lower() or "メガ" in text:
                print("  ", text)
        sys.exit(1)

    set_name = s.get("name", args.set)
    print(f"系列：{set_name}，共 {len(s.get('cards', []))} 张")
    img_dir = ROOT / "cards"
    img_dir.mkdir(exist_ok=True)

    cards = []
    for c in s.get("cards", []):
        base = c.get("image")
        if not base:
            print(f"  跳过 {c.get('id')}：TCGdex 没有这张卡的图片")
            continue
        fname = f"{c['id']}.{args.ext}"
        dest = img_dir / fname
        if not dest.exists():
            print(f"  下载 {c['id']} {c.get('name')}")
            if not download(f"{base}/{args.quality}.{args.ext}", dest):
                print(f"  下载失败，跳过 {c['id']}")
                continue
        cards.append({
            "id": c["id"],
            "name": c.get("name", c["id"]),
            "number": c.get("localId", ""),
            "set": set_name,
            "lang": args.lang,
            "image": f"cards/{fname}",
        })

    if not cards:
        print(f"TCGdex 上 {args.lang}/{args.set} 没有任何卡图，未写入文件。"
              "可改用英文同系列（如 --lang en --set me01），或用自己拍的卡图。")
        sys.exit(1)

    # 拒识样本：卡背照片。识别结果最像它时，页面按“认不出”处理，避免把卡背认成某张卡
    if (ROOT / "cards" / "card-back.jpg").exists():
        cards.append({"id": "card-back", "name": "卡背", "number": "", "set": "拒识用", "lang": "",
                      "image": "cards/card-back.jpg", "reject": True})

    data_dir = ROOT / "data"
    data_dir.mkdir(exist_ok=True)
    (data_dir / "cards.json").write_text(
        json.dumps({"source": "TCGdex", "cards": cards}, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"已写入 data/cards.json（{len(cards)} 张）")

    deck_path = data_dir / "deck.json"
    if not deck_path.exists() or json.loads(deck_path.read_text(encoding="utf-8")).get("placeholder"):
        sample = {"name": "示例卡组（请按客户卡组修改）", "cards": [{"id": c["id"], "count": 1} for c in cards[:5]]}
        deck_path.write_text(json.dumps(sample, ensure_ascii=False, indent=2), encoding="utf-8")
        print("已生成示例 data/deck.json（前 5 张卡），请按客户的目标卡组修改")

    print("下一步：重新生成向量文件（见 README 第 3 步）")


if __name__ == "__main__":
    main()
