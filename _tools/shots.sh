#!/bin/sh
# 批量截图（headless Chrome 需串行执行，故逐张之间 sleep）
# 用法：sh _tools/shots.sh            → 桌面 1920×1080 全部板块
#       sh _tools/shots.sh mobile     → 移动 390×844
CH="/c/Program Files/Google/Chrome/Application/chrome.exe"
ROOT="D:\\召唤机甲-全球官网"
cd "d:/召唤机甲-全球官网" || exit 1

MODE="${1:-desktop}"
if [ "$MODE" = "mobile" ]; then
  SIZE="390,844"
else
  SIZE="1920,1080"
fi

shot () {
  "$CH" --headless=new --disable-gpu --hide-scrollbars --no-first-run \
        --virtual-time-budget=9000 --window-size="$SIZE" \
        --screenshot="$ROOT\\.shots\\$1.png" \
        "file:///D:/召唤机甲-全球官网/_shot.html?e=$2&lang=$3" >/dev/null 2>&1
  sleep 3
}

if [ "$MODE" = "mobile" ]; then
  shot m1-hero    top       zh
  shot m2-eco     ecosystem zh
  shot m3-sol     solutions zh
  shot m4-summon  summon    zh
  shot m5-net     network   zh
  shot m6-partner partners  zh
  echo "MOBILE DONE"
else
  shot 01-hero    top       zh
  shot 02-eco     ecosystem zh
  shot 03-sol     solutions zh
  shot 04-summon  summon    zh
  shot 05-net     network   zh
  shot 06-partner partners  zh
  shot 07-company company   zh
  shot 08-en-hero top       en
  shot 09-en-eco  ecosystem en
  echo "ALL DONE"
fi
