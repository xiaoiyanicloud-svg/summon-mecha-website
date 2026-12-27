/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — map.js
   点阵世界地图（等距圆柱投影，太平洋居中）
   + 中美市场高亮 + 覆盖城市点群 + 枢纽脉冲 + 网络弧线
   纯数据生成，无外部依赖、无地图图片
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var W = 960, H = 480;
  var COLS = 160, ROWS = 80;          /* 2.25° 采样：3° 时北京到上海只隔 1.7 个点 */
  var CW = W / COLS, CH = H / ROWS;

  /* ───────────── 投影：太平洋居中 ─────────────
     经度 180° 落在正中，0° 子午线落在左右两条边缘。
     亚洲在左、美洲在右（标准的太平洋视角）：x 向右增大的方向，经度从 0° 经
     180° 再回到 0°，所以中国在左半边、美国在右半边，中美之间隔着太平洋。
     代价：欧洲与非洲被 0° 经线从中间切开、分到左右两边——这是太平洋居中的
     固有结果，且两者都不是重点市场。
     无需写绕边界逻辑：点阵在真实经纬度空间生成，跨接缝的椭圆自然会在
     两条边缘各出现一半。 */
  function px(lon) {
    var l = ((lon % 360) + 360) % 360;    /* 0..360 */
    return l / 360 * W;
  }
  function py(lat) { return (90 - lat) / 180 * H; }

  /* 屏幕列 → 经度（-180..180）。第 0 列在最左、第 COLS-1 列在最右，
     两者都紧邻 0° 子午线，所以地图左右边缘在地理上是连着的 */
  function lonAt(c) {
    var l = (c + 0.5) / COLS * 360;
    return l > 180 ? l - 360 : l;
  }

  /* ───────────── 陆地点阵 ─────────────
     [中心经度, 中心纬度, 经度半径, 纬度半径]——用椭圆的并集近似大陆轮廓。
     这是"看起来像世界地图"的关键数据，改动后务必截图校准。
     南极洲不画：商用网络地图无意义，且极点附近投影拉伸会出现断带。 */
  var LAND = [
    /* —— 北美 —— */
    [-152, 63, 13, 7],      /* 阿拉斯加 */
    [-140, 62, 8, 6],
    [-158, 59, 7, 4],       /* 阿拉斯加南部海岸 */
    [-164, 64, 6, 5],       /* 阿拉斯加西部 */
    [-150, 69.5, 12, 2.5],  /* 阿拉斯加北坡 */
    [-133, 57, 3, 3],       /* 阿拉斯加狭地 */
    [-120, 57, 14, 10],     /* 加拿大西部 */
    [-100, 58, 20, 12],     /* 加拿大中部 */
    [-78, 55, 15, 12],      /* 加拿大东部 */
    [-95, 72, 25, 6],       /* 北极群岛 */
    [-70, 68, 10, 6],       /* 巴芬岛 */
    [-42, 72, 14, 9],       /* 格陵兰 */
    [-120, 43, 10, 8],      /* 美国西部 */
    [-110, 43, 9, 7],
    [-97, 40, 10, 8],       /* 美国中部 */
    [-83, 37, 12, 9],       /* 美国东部 */
    [-73, 42, 5, 4],        /* 新英格兰 */
    [-85, 31, 8, 5],        /* 美国东南 */
    [-81.5, 27.5, 2.5, 4],  /* 佛罗里达 */
    [-105, 27, 9, 7],       /* 墨西哥北部 */
    [-99, 31, 6, 4],        /* 德州 */
    [-97, 32, 8, 5],        /* 德州 / 路易斯安那 */
    [-111, 32, 6, 4],       /* 亚利桑那 / 新墨西哥 */
    [-106, 35, 6, 4],
    [-117, 33.5, 5, 3],     /* 南加州 */
    [-99, 19, 5, 4],        /* 墨西哥南部 */
    [-89, 20, 3, 2.5],      /* 尤卡坦 */
    [-87, 14, 4, 4],        /* 中美洲——补上原来断掉的链 */
    [-84, 10, 4, 3],
    [-80, 8.5, 2.5, 2],     /* 巴拿马 */
    [-78, 21.5, 6, 1.5],    /* 古巴 */
    [-71, 19, 3, 1.5],      /* 伊斯帕尼奥拉 */

    /* —— 南美 —— */
    [-68, 5, 10, 6],
    [-58, 5, 5, 4],
    [-55, -5, 13, 8],       /* 巴西北部 */
    [-45, -15, 10, 9],      /* 巴西东部 */
    [-52, -25, 9, 7],       /* 巴西南部 */
    [-68, -15, 7, 8],       /* 秘鲁 / 玻利维亚 */
    [-70, -25, 5, 9],       /* 智利北部 */
    [-66, -33, 6, 8],       /* 阿根廷北部 */
    [-68, -45, 5, 8],       /* 巴塔哥尼亚 */
    [-71, -53, 4, 3],

    /* —— 欧洲（0° 经线两侧各一半，会被切到地图两条边缘）—— */
    [-5, 40, 6, 4.5],       /* 伊比利亚 */
    [3, 47, 6, 5],          /* 法国 / 中欧 */
    [11, 51, 5, 3.5],       /* 德国 / 中欧 */
    [-2, 54, 3, 4],         /* 英国 */
    [-8, 53, 2, 2],         /* 爱尔兰 */
    [-19, 65, 3, 2],        /* 冰岛 */
    [15, 62, 10, 7],        /* 斯堪的纳维亚 */
    [24, 62, 7, 6],         /* 芬兰 */
    [26, 53, 10, 6],        /* 东欧 */
    [13, 43, 3.5, 5],       /* 意大利 */
    [22, 41, 5, 4],         /* 巴尔干 / 希腊 */
    [32, 49, 9, 5],         /* 乌克兰 */
    [32, 39, 9, 4],         /* 土耳其 */

    /* —— 非洲 —— */
    [-8, 28, 8, 7],         /* 摩洛哥 / 西撒哈拉 */
    [5, 24, 15, 9],         /* 撒哈拉 */
    [30, 27, 6, 7],         /* 埃及 */
    [-5, 13, 12, 7],        /* 西非 */
    [0, 5, 8, 5],           /* 几内亚湾 */
    [20, 5, 10, 8],         /* 中非——补上原来的空洞 */
    [42, 8, 6, 6],          /* 埃塞俄比亚 */
    [48, 9, 4, 4],          /* 非洲之角 */
    [36, -5, 6, 8],         /* 东非 */
    [25, -10, 9, 8],        /* 刚果 / 赞比亚 */
    [17, -20, 7, 8],        /* 安哥拉 / 纳米比亚 */
    [25, -30, 8, 6],        /* 南非 */
    [35, -18, 4, 7],        /* 莫桑比克 */
    [47, -19, 3, 6],        /* 马达加斯加 */

    /* —— 中东 / 西亚（向东收在 54°E，留出阿拉伯海）—— */
    [45, 23, 9, 8],         /* 阿拉伯半岛 */
    [53, 24, 5, 4.5],       /* 阿联酋 / 阿曼——不补这块迪拜会站在海里 */
    [42, 33, 7, 5],         /* 伊拉克 / 叙利亚 */
    [54, 32, 8, 6],         /* 伊朗 */
    [45, 42, 6, 4],         /* 高加索 */

    /* —— 亚洲 —— */
    [75, 62, 25, 9],        /* 西西伯利亚 */
    [105, 62, 25, 9],       /* 中西伯利亚 */
    [140, 62, 22, 8],       /* 东西伯利亚 */
    [160, 57, 6, 4],        /* 堪察加 */
    [65, 46, 15, 8],        /* 哈萨克 / 中亚 */
    [105, 47, 15, 6],       /* 蒙古 */
    [85, 38, 14, 6],        /* 新疆 / 西藏 */
    [84, 45, 9, 4],         /* 北疆 */
    [85, 34, 8, 4],         /* 藏西——连上印度与新疆之间那一大片 */
    [98, 28.5, 9, 4.5],     /* 西藏东部 / 四川 / 云南——不补这块中国会缺一大角 */
    [103, 36, 10, 5],       /* 青海 / 甘肃 / 陕西——中国中部的主缺口 */
    [106, 41, 14, 4],       /* 内蒙古横带——楼上那条 98-118°E 的空白 */
    [88, 28, 5, 3],         /* 尼泊尔 / 不丹一带（本就是陆地，缺了会留洞） */
    [112, 37, 7, 4],        /* 陕西 / 山西 / 河北 */
    [118, 27.5, 3, 2.5],    /* 福建沿海——收在台湾海峡西岸，不吃掉台湾 */
    [126, 48, 8, 5],        /* 黑龙江 */
    [125, 45, 9, 7],        /* 东北 */
    [127.5, 37, 2, 3],      /* 朝鲜半岛 */
    [115, 32, 9, 7],        /* 中国东部 */
    [110, 24, 9, 5],        /* 中国南部 */
    [121, 23.7, 1.2, 2],    /* 台湾 */
    [138, 37, 3, 5],        /* 日本本州 */
    [142, 43.5, 2.5, 2],    /* 北海道 */
    [131, 33, 2, 1.5],      /* 九州 */
    [68, 30, 5, 6],         /* 巴基斯坦 */
    [78, 22, 8, 10],        /* 印度——靠阿拉伯海与孟加拉湾兜住轮廓 */
    [77, 11, 4, 4],         /* 印度南端 */
    [80.7, 7.5, 1.2, 1.8],  /* 斯里兰卡 */
    [90, 23.5, 3.5, 4],     /* 孟加拉 */
    [98, 19, 5, 6],         /* 缅甸 / 泰国 */
    [105, 13, 5, 5],        /* 中南半岛 */
    [101, 5, 2.5, 5],       /* 马来半岛 */
    [100, -1, 6, 2.5],      /* 苏门答腊 */
    [103, -4, 3, 2],
    [110, -7.5, 5, 1.5],    /* 爪哇 */
    [114, 0.5, 5, 4],       /* 婆罗洲 */
    [121, -2, 2, 4],        /* 苏拉威西 */
    [140, -5, 8, 2.5],      /* 新几内亚 */
    [122, 12, 2.5, 5],      /* 菲律宾 */

    /* —— 大洋洲 —— */
    [122, -25, 12, 9],      /* 澳洲西部 */
    [134, -25, 10, 9],      /* 澳洲中部 */
    [147, -30, 6, 7],       /* 澳洲东部 */
    [143, -14, 4, 5],       /* 约克角 */
    [147, -42, 1.5, 1.5],   /* 塔斯马尼亚 */
    [174, -39, 2, 3],       /* 新西兰北岛 */
    [171, -44, 2, 3]        /* 新西兰南岛 */
  ];

  /* ───────────── 重点市场国境（手写粗精度，50 个点左右）─────────────
     点阵美学盖得住大部分误差，但这不是测绘级轮廓；
     要更准就换更高密度的顶点，机制不用动。 */
  var CHINA = [
    [73.5, 39.5], [75, 41], [80, 45], [83, 47], [87, 49], [90, 47.5],
    [95, 44], [100, 42.5], [105, 42], [110, 43], [115, 45], [120, 50],
    [125, 53], [130, 48], [134, 48], [135, 45], [131, 45], [131, 43],
    [130, 42.5], [126, 41], [124, 40], [122, 39.5], [119, 39], [122, 37],
    [120, 34], [121, 32], [122, 30.5], [121, 28], [120, 26], [118, 24.5],
    [117, 23], [113, 22], [110, 21], [109, 21.5], [108, 21.5], [106, 22.5],
    [105, 23], [103, 22.5], [101, 21.5], [99, 22], [97.5, 24], [98, 25.5],
    [97.5, 28], [92, 27.5], [88, 27.5], [85, 28], [81, 30], [79, 32.5],
    [78, 35], [76, 36], [74, 37]
  ];

  /* 美国本土 48 州 */
  var US = [
    [-124.5, 48.5], [-123, 46], [-124, 43], [-124, 40], [-122, 37],
    [-120.5, 34.5], [-118, 33.5], [-117, 32.5], [-114.5, 32.5], [-111, 31.5],
    [-108, 31.5], [-106.5, 31.8], [-103, 29], [-101, 29.5], [-99, 27.5],
    [-97, 26], [-97, 28.5], [-95, 29.5], [-93, 29.8], [-91, 29.2],
    [-89, 29.2], [-89, 30.5], [-87, 30.3], [-85, 29.8], [-83.5, 29.5],
    [-82.5, 27.5], [-81, 25.2], [-80, 26.5], [-81, 29.5], [-81, 31.5],
    [-79, 33], [-78, 34.5], [-76, 35.5], [-75.5, 37], [-74, 39.5],
    [-72, 41], [-70, 41.5], [-70, 43], [-67, 44.5], [-68, 46],
    [-70, 45.8], [-71, 45], [-71, 43], [-73, 42.5], [-76, 43.5],
    [-79, 43.2], [-82.5, 41.5], [-83, 42.5], [-82.5, 45], [-84.5, 46],
    [-88, 48], [-95, 49], [-124, 49]
  ];

  /* 阿拉斯加（不画的话美国缺掉最大的一块） */
  var ALASKA = [
    [-168, 66], [-166, 68.5], [-160, 70.5], [-156, 71.5], [-148, 70],
    [-141, 70], [-141, 60], [-139, 59.5], [-136, 58], [-131, 55],
    [-133, 56.5], [-135, 58], [-140, 60], [-146, 60.5], [-150, 59],
    [-153, 57], [-158, 56], [-162, 58], [-165, 60]
  ];

  /* ───────────── 覆盖城市点群 ─────────────
     2026-09 已按需求整组删除：原先中国 16 + 美国 15 + 沙特 2 个无标注蓝点，
     名单是为支撑「30+ 覆盖城市」这个说法自己拟的（未经交付记录核实），
     用户判断图面太乱。现在图上只有下面 HUBS 里的具名枢纽。
     要恢复点群：在这里放回坐标数组，并在 build() 里加回渲染循环。 */

  /* 视口裁掉极地空白，聚焦有业务覆盖的纬度带（约 79°N – 69°S） */
  var VIEW = { x: 0, y: 30, w: 960, h: 390 };

  /* ───────────── 枢纽城市 ─────────────
     tier 1 = 一级枢纽：大点 + 脉冲光环 + 参与弧线
     tier 2 = 二级枢纽：小点、淡色、无光环
     单个 tier 1 可用 halo:false 关掉光环（点径不变）——见德州两城
     kind: 'country' = 国名标签，不画点（中国整国一个标签，总部落在上海）
     dx/dy/anchor 是标签排版，按最大宽度（英文大写）手工避让过。
     太平洋居中后中国在左、美国在右，所以：
       · 美国各城：旧金山 / 洛杉矶 / 奥斯汀 甩向左侧（左边是太平洋空处），
         达拉斯-沃斯堡 / 休斯顿 / 纽约 甩向右侧（右边是墨西哥湾与大西洋）
       · 旧金山往上、洛杉矶往下，两行错开；奥斯汀在 LA 标签以右单独一行。
         （奥斯汀原本也甩右侧，加德州两城后让位改到左侧——否则它会和新城标签撞）*/
  var HUBS = [
    { id: 'cn',  kind: 'country', tier: 1, name: { zh: '中国', en: 'CHINA' },   lon: 105.0, lat: 35.0, dx: 0, dy: 0, anchor: 'middle' },
    { id: 'sh',  tier: 1, name: { zh: '上海总部', en: 'SHANGHAI HQ' },          lon: 121.5, lat: 31.2, dx: 12, dy: 4, anchor: 'start' },
    { id: 'sf',  tier: 1, name: { zh: '旧金山', en: 'SAN FRANCISCO' },          lon: -122.4, lat: 37.8, dx: -11, dy: -6, anchor: 'end' },
    { id: 'la',  tier: 1, name: { zh: '洛杉矶', en: 'LOS ANGELES' },            lon: -118.2, lat: 34.1, dx: -11, dy: 10, anchor: 'end' },
    { id: 'aus', tier: 1, name: { zh: '奥斯汀', en: 'AUSTIN' },                 lon: -97.7,  lat: 30.3, dx: -9, dy: 4,  anchor: 'end' },
    /* 德州三城（奥斯汀 / 达拉斯-沃斯堡 / 休斯顿）投影后只相距 6.4–9.2 单位，
       而 tier 1 的光环半径 7（直径 14）—— 三个光环必然糊成一坨，所以新增两城
       halo:false（保留大点径，只去掉脉冲光环）。
       也不能用 tier 2：美国陆地点阵本身就是蓝色、半径 1.5，tier 2 的小点
       （r=2 + 淡色）会淹没在同色点阵里看不见。
       标签排版：奥斯汀改甩向左侧（太平洋方向，LA 标签以右的空白），
       腾出德州右侧给两个新城的标签；两城标签都向右下走。 */
    { id: 'dfw', tier: 1, halo: false, name: { zh: '达拉斯-沃斯堡', en: 'DALLAS-FORT WORTH' }, lon: -97.05, lat: 32.8,  dx: 9,  dy: 7,  anchor: 'start' },
    { id: 'hou', tier: 1, halo: false, name: { zh: '休斯顿', en: 'HOUSTON' },    lon: -95.37, lat: 29.76, dx: 10, dy: 16, anchor: 'start' },
    { id: 'ny',  tier: 1, name: { zh: '纽约', en: 'NEW YORK' },                 lon: -74.0,  lat: 40.7, dx: 11, dy: 4,  anchor: 'start' },
    { id: 'tk',  tier: 2, name: { zh: '东京', en: 'TOKYO' },                    lon: 139.7,  lat: 35.7, dx: 15, dy: -5, anchor: 'start' },
    { id: 'sg',  tier: 2, name: { zh: '新加坡', en: 'SINGAPORE' },              lon: 103.8,  lat: 1.4,  dx: 14, dy: 4,  anchor: 'start' },
    { id: 'dxb', tier: 2, name: { zh: '迪拜', en: 'DUBAI' },                    lon: 55.3,   lat: 25.3, dx: 11, dy: 8,  anchor: 'start' },
    { id: 'ruh', tier: 2, name: { zh: '利雅得', en: 'RIYADH' },                 lon: 46.7,   lat: 24.7, dx: -11, dy: -6, anchor: 'end' },
    { id: 'ber', tier: 2, name: { zh: '柏林', en: 'BERLIN', ja: 'ベルリン' },    lon: 13.4,   lat: 52.5, dx: 10,  dy: 4,  anchor: 'start' }
  ];

  /* ───────────── 网络弧线 ─────────────
     [起点, 终点, 弧度系数, 动画起始延迟(s)]
     弧度系数的正负：统一约定正数朝屏幕上方（北）拱，负数朝南——见 build() 里
     对法线的符号归一化。
     三组关系：中国发出四条、中东内部一条、美国国内一条链。 */
  var ARCS = [
    /* 中国 → 四个市场（全部从上海发出） */
    ['sh',  'tk',  0.30,  0.15],   /* 中国 → 日本 */
    ['sh',  'sg',  0.24,  0.50],   /* 中国 → 新加坡 */
    ['sh',  'dxb', 0.18,  0.85],   /* 中国 → 中东 */
    ['sh',  'sf', -0.16,  1.45],   /* 中国 → 美国：取负 = 朝南拱，从下面绕过太平洋，
                                      不跟东京那条挤在同一片弧线上 */
    /* 中东内部 */
    ['dxb', 'ruh', 0.34,  1.15],   /* 阿联酋 ↔ 沙特 */
    ['dxb', 'ber', 0.22,  1.25],   /* 迪拜 → 德国柏林 */
    /* 美国国内：旧金山—洛杉矶—奥斯汀—纽约 串成一条链 */
    ['sf',  'la',  0.30,  2.00],
    ['la',  'aus', 0.22,  2.25],
    ['aus', 'ny',  0.22,  2.55]
  ];

  function inLand(lon, lat) {
    for (var i = 0; i < LAND.length; i++) {
      var e = LAND[i];
      var u = (lon - e[0]) / e[2];
      var v = (lat - e[1]) / e[3];
      if (u * u + v * v <= 1) return true;
    }
    return false;
  }

  /* 射线法：点是否在多边形内 */
  function inPoly(lon, lat, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1];
      var xj = poly[j][0], yj = poly[j][1];
      if ((yi > lat) !== (yj > lat) &&
          lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function hub(id) {
    for (var i = 0; i < HUBS.length; i++) if (HUBS[i].id === id) return HUBS[i];
    return HUBS[0];
  }

  /* 城市名跟站点语言走；I18N 没加载时退回英文 */
  function label(h) {
    var I = window.I18N;
    if (I && I.pick) return I.pick(h.name);
    return h.name.en;
  }

  function mapAria() {
    var I = window.I18N;
    if (I && I.t) {
      var s = I.t('map.aria');
      if (s && s !== 'map.aria') return s;
    }
    return 'Global robot deployment network map';
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function build() {
    var out = [];
    var BANDS = 14;
    var bands = [];
    var b, i, j;

    for (b = 0; b < BANDS; b++) bands.push([]);

    /* ---- 陆地点阵：灰（其他区域）/ 蓝（中国、美国境内）---- */
    for (var r = 0; r < ROWS; r++) {
      var lat = 90 - (r + 0.5) * (180 / ROWS);
      for (var c = 0; c < COLS; c++) {
        var lon = lonAt(c);
        if (!inLand(lon, lat)) continue;

        var cls = 'wm-dot';
        var rad = 1.35;
        if (inPoly(lon, lat, CHINA)) { cls += ' wm-dot--cn'; rad = 1.5; }
        else if (inPoly(lon, lat, US) || inPoly(lon, lat, ALASKA)) { cls += ' wm-dot--us'; rad = 1.5; }

        var x = (c + 0.5) * CW;
        var y = (r + 0.5) * CH;

        bands[Math.min(BANDS - 1, Math.floor(c / COLS * BANDS))].push(
          '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) +
          '" r="' + rad + '" class="' + cls + '"/>'
        );
      }
    }

    for (b = 0; b < BANDS; b++) {
      if (!bands[b].length) continue;
      out.push(
        '<g class="wm-band" data-bd="' + (b * 62) + '">' + bands[b].join('') + '</g>'
      );
    }

    /* ---- 枢纽城市（国名标签只出文字，不画点）---- */
    out.push('<g class="wm-hubs">');
    for (i = 0; i < HUBS.length; i++) {
      var h = HUBS[i];
      var hx = px(h.lon), hy = py(h.lat);
      var delayMs = (i * 190 + 700);
      var big = h.tier === 1;
      var isCountry = h.kind === 'country';

      out.push('<g class="wm-hub" data-ad="' + delayMs + '">');
      if (!isCountry) {
        if (big && h.halo !== false) {
          out.push('<circle class="wm-hub-halo" cx="' + hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="7"/>');
        }
        out.push('<circle class="wm-hub-core' + (big ? '' : ' wm-hub-core--dim') + '" cx="' +
          hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="' + (big ? 3 : 2) + '"/>');
      }
      out.push('<text class="wm-label' + (isCountry ? ' wm-label--country' : '') +
        '" data-hub="' + h.id + '" x="' + (hx + h.dx).toFixed(1) +
        '" y="' + (hy + h.dy).toFixed(1) + '" text-anchor="' + h.anchor + '">' +
        esc(label(h)) + '</text>');
      out.push('</g>');
    }
    out.push('</g>');

    /* ---- 网络弧线 ---- */
    out.push('<g class="wm-arcs">');
    for (i = 0; i < ARCS.length; i++) {
      var a = hub(ARCS[i][0]), z = hub(ARCS[i][1]), k = ARCS[i][2], delay = ARCS[i][3];
      var x1 = px(a.lon), y1 = py(a.lat), x2 = px(z.lon), y2 = py(z.lat);
      var mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      var nx = -(y2 - y1), ny = (x2 - x1);
      var nlen = Math.sqrt(nx * nx + ny * ny) || 1;
      nx /= nlen; ny /= nlen;
      /* 把法线统一指向上方：这样 k 的正负与起点终点谁在左谁在右无关，
         正 k 永远朝屏幕上方（北）拱。太平洋居中调整后中美弧线变成
         从左往右画，不统一符号的话会翻成朝南拱 */
      if (ny > 0) { nx = -nx; ny = -ny; }
      var off = k * Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
      var cx = mx + nx * off;
      var cy = my + ny * off;
      var d = 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) +
              ' Q' + cx.toFixed(1) + ' ' + cy.toFixed(1) +
              ' ' + x2.toFixed(1) + ' ' + y2.toFixed(1);

      out.push(
        '<path id="arc' + i + '" class="wm-arc" d="' + d + '" pathLength="1"' +
        ' data-ad="' + (delay * 1000).toFixed(0) + '"/>'
      );
      out.push(
        '<circle class="wm-spark" r="2.2">' +
        '<animateMotion dur="5.4s" repeatCount="indefinite" begin="' + delay.toFixed(2) + 's">' +
        '<mpath href="#arc' + i + '"/>' +
        '</animateMotion></circle>'
      );
    }
    out.push('</g>');

    return '<svg viewBox="' + VIEW.x + ' ' + VIEW.y + ' ' + VIEW.w + ' ' + VIEW.h + '" role="img" ' +
      'aria-label="' + esc(mapAria()) + '" ' +
      'xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="arcGrad" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#2F80FF" stop-opacity="0"/>' +
      '<stop offset="0.5" stop-color="#2F80FF" stop-opacity="0.95"/>' +
      '<stop offset="1" stop-color="#2F80FF" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      out.join('') + '</svg>';
  }

  /* 切语言只换标签文本，不重建 SVG——重建会让入场动画重放一遍 */
  function refresh() {
    var host = document.getElementById('mapHost');
    if (!host) return;
    var svg = host.querySelector('svg');
    if (svg) svg.setAttribute('aria-label', mapAria());
    var nodes = host.querySelectorAll('.wm-label[data-hub]');
    for (var i = 0; i < nodes.length; i++) {
      var h = hub(nodes[i].getAttribute('data-hub'));
      if (h) nodes[i].textContent = label(h);
    }
  }

  function mount() {
    var host = document.getElementById('mapHost');
    if (!host) return;
    host.innerHTML = build();

    /* CSP style-src 'self' 下不能把延迟变量拼进内联 style 属性；
       改用 data-* 携带延迟，插入 DOM 后用 CSSOM 写变量，动画时序不变。 */
    var delayed = host.querySelectorAll('[data-bd],[data-ad]');
    for (var d = 0; d < delayed.length; d++) {
      var node = delayed[d];
      if (node.hasAttribute('data-bd')) node.style.setProperty('--bd', node.getAttribute('data-bd') + 'ms');
      if (node.hasAttribute('data-ad')) node.style.setProperty('--ad', node.getAttribute('data-ad') + 'ms');
    }

    document.addEventListener('langchange', refresh);

    /* 进入视口才开始播放动画 */
    if (!('IntersectionObserver' in window)) {
      host.classList.add('is-live');
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          host.classList.add('is-live');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.25 });
    io.observe(host);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
