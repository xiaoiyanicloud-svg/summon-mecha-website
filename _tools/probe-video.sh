#!/bin/sh
# 慢速 + 重试版探测：Pexels CDN 会在请求过密时限流（表现为超时而非 403），
# 所以必须放慢、加重试，并把每个变体的实际结果打出来，不能再靠"没输出=没命中"。
B="https://videos.pexels.com/video-files"
V="hd_1920_1080_30fps hd_1920_1080_25fps hd_1920_1080_24fps
uhd_3840_2160_30fps uhd_3840_2160_25fps
uhd_2560_1440_30fps uhd_2560_1440_25fps
hd_1280_720_30fps hd_1280_720_25fps
sd_960_540_30fps sd_640_360_30fps sd_640_360_25fps"

id="$1"
for v in $V; do
  code=""
  for try in 1 2 3; do
    code=$(curl -sS -o /dev/null -w "%{http_code}" -m 25 -r 0-200 "$B/$id/$id-$v.mp4" 2>/dev/null)
    [ -z "$code" ] && code="ERR"
    [ "$code" = "206" ] && break
    [ "$code" = "403" ] && [ "$try" -ge 2 ] && break
    sleep 2
  done
  echo "$id  $v  -> $code"
  sleep 1
done
echo "PROBE-DONE $id"
