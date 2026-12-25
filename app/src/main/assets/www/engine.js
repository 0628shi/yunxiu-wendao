/*
 * 云岫问道 · 游戏核心
 * 纯 JavaScript、无 DOM 依赖。浏览器里挂到 window.YunxiuEngine，Node 里可 require。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.YunxiuEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var VERSION = 6;
  var PLOT_COUNT = 3;
  var GARDEN_MAX_LEVEL = 12;
  var OFFLINE_MIN_SECONDS = 90;
  var CULTIVATION_SPEED_BASE = 1;
  var OFFLINE_BASE_CAP_SECONDS = 4 * 3600;
  var OFFLINE_BASE_EFFICIENCY = 0.5;
  var TRAIN_COOLDOWN_SECONDS = 120;
  var SEEK_COOLDOWN_SECONDS = 180;
  var TRAIN_WORTH_SECONDS = 90;
  var TRAIN_QI_SECONDS = 60;
  var FORMATION_MAX_LEVEL = 9;
  var FORMATION_BONUS_PER_TIER = 0.20;
  var JOURNAL_LIMIT = 48;
  var MAX_NUMBER = Number.MAX_SAFE_INTEGER;

  // 每次破境所需的修为。数值刻意拉长：小境界约 2.2 倍增长，大境界前需炼丹。
  var REALMS = [
    { name: "炼气一层", chapter: "炼气", threshold: 24, quote: "气入丹田，如春溪初醒。" },
    { name: "炼气二层", chapter: "炼气", threshold: 72, quote: "经脉渐通，松风皆成呼吸。" },
    { name: "炼气三层", chapter: "炼气", threshold: 200, quote: "灵气周流，草木亦识君名。" },
    { name: "炼气四层", chapter: "炼气", threshold: 520, quote: "气行小周天，寒暑不侵。" },
    { name: "炼气五层", chapter: "炼气", threshold: 1300, quote: "内视见微光，心境渐澄明。" },
    { name: "炼气六层", chapter: "炼气", threshold: 3200, quote: "一呼一吸，皆与山岚相和。" },
    { name: "炼气七层", chapter: "炼气", threshold: 7800, quote: "气满窍穴，耳畔似闻鹤唳。" },
    { name: "炼气八层", chapter: "炼气", threshold: 19000, quote: "灵台清明，万事过眼如云。" },
    { name: "炼气九层", chapter: "炼气", threshold: 46000, quote: "炼气圆满，只待一粒筑基丹。" },
    { name: "筑基初期", chapter: "筑基", threshold: 110000, quote: "道基初筑，从此脱去凡胎。" },
    { name: "筑基中期", chapter: "筑基", threshold: 260000, quote: "神庭稳固，灵气如江河归海。" },
    { name: "筑基后期", chapter: "筑基", threshold: 620000, quote: "道基圆融，丹田里一点金光将生。" },
    { name: "金丹初期", chapter: "金丹", threshold: 1450000, quote: "一粒金丹吞入腹，我命由我不由天。" },
    { name: "金丹中期", chapter: "金丹", threshold: 3400000, quote: "丹光照彻百脉，山水皆在方寸间。" },
    { name: "金丹后期", chapter: "金丹", threshold: 8000000, quote: "丹满无瑕，只候结婴之机。" },
    { name: "元婴初期", chapter: "元婴", threshold: 19000000, quote: "婴成出窍，一念可游千里。" },
    { name: "元婴中期", chapter: "元婴", threshold: 44000000, quote: "神与气合，风雨不惊其心。" },
    { name: "元婴后期", chapter: "元婴", threshold: 102000000, quote: "元婴圆满，只待天门一叩。" },
    { name: "化神初期", chapter: "化神", threshold: 0, quote: "神念通玄，此界已见尽头，大道方始。" }
  ];
  REALMS.forEach(function (realm, index) { realm.index = index; });

  var UPGRADES = {
    breathing: {
      key: "breathing", order: 1, indexLabel: "壹", name: "吐纳诀",
      baseCost: 12, costGrowth: 1.58, unlockStage: 0, maxLevel: 30,
      flavor: "一呼一吸，引气归元；吐纳纯熟，周天自转。",
      effectLabel: "修炼速度", speedPerLevel: 0.05
    },
    marrow: {
      key: "marrow", order: 2, indexLabel: "贰", name: "洗髓经",
      baseCost: 72, costGrowth: 1.82, unlockStage: 1, maxLevel: 20,
      flavor: "涤荡经脉，骨血如新；行功一周，胜似旁人十日。",
      effectLabel: "修炼速度", speedPerLevel: 0.08
    },
    turtle: {
      key: "turtle", order: 3, indexLabel: "叁", name: "坐忘篇",
      baseCost: 160, costGrowth: 1.86, unlockStage: 2, maxLevel: 15,
      flavor: "坐而忘形，心与息俱寂；不知岁月，而修为自长。",
      effectLabel: "修炼速度", speedPerLevel: 0.12
    },
    dayan: {
      key: "dayan", order: 4, indexLabel: "肆", name: "大衍诀",
      baseCost: 1800, costGrowth: 1.82, unlockStage: 6, maxLevel: 10,
      flavor: "大衍之数五十，其用四十有九；一息周流，万象皆入丹田。",
      effectLabel: "修炼速度", speedPerLevel: 0.18
    }
  };
  var UPGRADE_KEYS = ["breathing", "marrow", "turtle", "dayan"];

  // 聚灵阵：九阶，每阶修炼速度 +20%。自己布置（灵石原价，需境界）或请阵师代布（1.6 倍价，无境界门槛）。
  var FORMATION_TIERS = [];
  (function () {
    var ownCosts = [80, 220, 560, 1300, 3000, 7000, 16000, 38000, 90000];
    var hireCosts = [140, 360, 920, 2100, 4900, 11500, 26000, 62000, 150000];
    var selfRealms = [0, 2, 4, 6, 8, 10, 12, 14, 16];
    var numerals = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
    var flavors = [
      "引青岚山散灵入庐，方位须以罗盘定准，差一寸便少一分灵气。",
      "以四象为基，将聚来的散灵理顺周天；自此静坐，呼吸间已有潮声。",
      "阵纹深入三尺，地脉微动；夜里松针落得慢了，像被什么轻轻托住。",
      "五行相生，阵成时庐外云雾绕而不散；坐于阵中，寒暑都隔了一层。",
      "引月华入阵，圆缺有时；修行渐如潮汐，不急不缓而自有力量。",
      "阵中藏一小周天，山风过境也循阵纹而行；此时方知何为「聚灵」。",
      "以星河为盖，阵光终夜不灭；凡俗目光已看不见阵纹，只觉此间宜梦。",
      "阴阳二气于阵心相抱，坐忘一炷香，可抵尘世半日奔忙。",
      "聚灵阵至此圆满，山间四时、日月潮汐皆入一呼一吸；阵成，而道自近。"
    ];
    for (var i = 0; i < 9; i++) {
      FORMATION_TIERS.push({
        level: i + 1, name: numerals[i] + "阶聚灵阵", bonus: FORMATION_BONUS_PER_TIER,
        selfRealm: selfRealms[i], ownCost: ownCosts[i], hireCost: hireCosts[i], flavor: flavors[i]
      });
    }
  })();

  var PILL_RECIPES = {
    qi: {
      id: "qi", name: "聚气丹", bonusLabel: "灵气产出 +2% / 枚",
      flavor: "三月炉火，一息凝香。炼成即服，药力永久留存。"
    },
    insight: {
      id: "insight", name: "洗髓丹", bonusLabel: "修为获取 +2% / 枚",
      flavor: "药性温和，涤去浊气。炼成即服，药力永久留存。"
    }
  };
  var PILL_KEYS = ["qi", "insight"];
  var PILL_QI_BONUS = 0.02;
  var PILL_INSIGHT_BONUS = 0.02;
  var BREAKTHROUGH_UNLOCK_STAGE = 2;

  var BREAK_PILL_ORDER = ["zhuji", "jiejin", "huaying", "huashen"];
  var BREAK_PILLS = {
    zhuji: {
      key: "zhuji", name: "筑基丹", fromStage: 8, targetStage: 9,
      herbs: 15, qi: 3500, flavor: "炼气九层破境时服用。道基一立，方见长生门径。"
    },
    jiejin: {
      key: "jiejin", name: "结金丹", fromStage: 11, targetStage: 12,
      herbs: 30, qi: 90000, flavor: "筑基后期破境时服用。一点金性，凝作丹田明珠。"
    },
    huaying: {
      key: "huaying", name: "化婴丹", fromStage: 14, targetStage: 15,
      herbs: 48, qi: 2400000, flavor: "金丹后期破境时服用。破丹成婴，神意自此有形。"
    },
    huashen: {
      key: "huashen", name: "化神丹", fromStage: 17, targetStage: 18,
      herbs: 72, qi: 60000000, flavor: "元婴后期破境时服用。神念化虚，可叩天门。"
    }
  };
  var BREAK_PILL_BY_STAGE = {};
  BREAK_PILL_ORDER.forEach(function (key) { BREAK_PILL_BY_STAGE[BREAK_PILLS[key].fromStage] = key; });

  var TRAVELS = [
    {
      id: "shandong", name: "青岚山麓", unlockStage: 2, durationSeconds: 300,
      herbs: 2, qiSeconds: 180, verse: "松间拾径，听一涧清泉。",
      notes: [
        { title: "松下问童", text: "石径尽处，一株老松斜倚青崖。树下童子煮茶，只说师父入云采药去了，归期不问。你坐了片刻，袖中落满松针。" },
        { title: "听泉", text: "山泉自石罅间流出，泠泠如琴。你循声而上，见一尾青鱼在浅潭里打了个转，搅碎半轮云影，又缓缓游远。" },
        { title: "古碑", text: "荒草间半埋着一块残碑，字迹已被风雨磨平，只余一个「静」字尚可辨认。你拂去苔痕，向碑一揖，不求甚解。" },
        { title: "归鹤", text: "薄暮时，一只白鹤落在竹梢，偏头看你。你屏息不动，它便也歇下，直到晚钟传来，才振翅没入青霭。" }
      ]
    },
    {
      id: "gudu", name: "落霞古渡", unlockStage: 5, durationSeconds: 720,
      herbs: 5, qiSeconds: 360, verse: "一江晚照，载半船烟水。",
      notes: [
        { title: "渡口无人", text: "旧木船系在柳根，船板落了薄薄一层晚霞。艄公不在，只有水面一遍遍把归鸟的影子送向对岸。" },
        { title: "渔火", text: "天将暗时，远处亮起三两渔火。你听见有人隔水唱起古老的调子，词句听不真切，却让心里忽然安静下来。" },
        { title: "残桥", text: "一座石桥断在河心，桥头野菊开得正好。你在桥边拾到一枚旧铜钱，上有模糊云纹，便把它系在行囊上。" },
        { title: "晚钟", text: "对岸山寺的钟声荡过江面，惊起一行白鹭。你数到第一百零八声，云层恰好裂开一道金光。" }
      ]
    },
    {
      id: "yunmeng", name: "云梦泽", unlockStage: 9, durationSeconds: 1500,
      herbs: 10, qiSeconds: 720, verse: "芦花如雪，天地共一白。",
      notes: [
        { title: "芦花如雪", text: "一川芦花白到天际，风过时像有千万人低语。你独自走了很久，回头看时，来路已隐没在雪色里。" },
        { title: "水镜", text: "泽心平静无波，倒映着整片青天。一只蜻蜓点破水镜，涟漪一圈圈散开，云却没有碎——你忽然明白，有些东西不必握在手里。" },
        { title: "泽畔药翁", text: "一位采药老翁在泽畔歇脚，与你分食了半块麦饼。他说泽西湿地青元草最盛，临走只肯送你一句：「慢些走，药才有力气长。」" },
        { title: "月出", text: "夜色初临时，月亮从苇丛后升起，水泽便亮成一片银。远处有舟子收了网，哼着不知名的歌，慢慢摇进梦里。" }
      ]
    },
    {
      id: "guixu", name: "归墟海眼", unlockStage: 12, durationSeconds: 2700,
      herbs: 20, qiSeconds: 1200, verse: "潮生潮落，问海天尽头。",
      notes: [
        { title: "潮声", text: "海潮自极远处层层涌来，声如古寺晨钟。你在礁石上坐到潮退，才发觉衣襟已被咸雾打湿，而心头澄明如洗。" },
        { title: "石上青苔", text: "海眼边的黑色礁石上，生着一层从未见过的青色苔藓。你轻轻抚过，它竟泛起星屑般微光，转瞬又归于沉寂。" },
        { title: "旧舟", text: "一艘朽坏的木舟搁浅在沙滩上，桅杆还缠着半截褪色的红绳。你顺着绳结望向海平线，那里正有一线金乌初升。" },
        { title: "海市", text: "日暮时，海上浮起一座若隐若现的城郭，楼上有人凭栏远望。你朝那身影遥遥一礼，再抬头时，只剩白浪与归风。" }
      ]
    }
  ];
  var TRAVEL_BY_ID = {};
  TRAVELS.forEach(function (travel) { TRAVEL_BY_ID[travel.id] = travel; });

  // 开局三选一的本命词条。flat 属性在战斗计算时叠加，不会写回已分配的属性点。
  var TRAITS = [
    {
      id: "swordbone", name: "剑骨", glyph: "剑",
      summary: "灵性 +2 · 攻击 +8%",
      desc: "灵性 +2；所有攻击伤害 +8%。",
      flavor: "生来剑骨清奇，举手投足自有锋芒。",
      bonus: { spirit: 2, atkPct: 0.08 }
    },
    {
      id: "daoti", name: "道体", glyph: "体",
      summary: "体魄 +2 · 气血 +10%",
      desc: "体魄 +2；气血上限 +10%。",
      flavor: "皮肉如钟，经脉似川，是块修行的好材料。",
      bonus: { physique: 2, hpPct: 0.10 }
    },
    {
      id: "huigen", name: "慧根", glyph: "慧",
      summary: "神识 +2 · 会心伤害 +20%",
      desc: "神识 +2；会心伤害倍率 +20%。",
      flavor: "旁人看山是山，你却能看见山中流转的灵机。",
      bonus: { sense: 2, critDamageAdd: 0.20 }
    },
    {
      id: "fengling", name: "风灵体", glyph: "风",
      summary: "身法 +2 · 闪避 +3%",
      desc: "身法 +2；闪避率 +3%。",
      flavor: "起心动念间，衣袂先于念头而动。",
      bonus: { agility: 2, dodgeAdd: 0.03 }
    },
    {
      id: "qingjing", name: "清静心", glyph: "静",
      summary: "修为获取 +5%",
      desc: "所有途径获得的修为 +5%。",
      flavor: "不逐热闹，不惧冷清；心静处，道自来。",
      bonus: { cultPct: 0.05 }
    },
    {
      id: "qingnang", name: "青囊传人", glyph: "草",
      summary: "灵田每畦多收 1 株",
      desc: "青元草每次收成，每畦额外多得 1 株。",
      flavor: "祖上采药为生，识得青岚山间每一株灵草。",
      bonus: { gardenYieldAdd: 1 }
    }
  ];
  var TRAIT_BY_ID = {};
  TRAITS.forEach(function (trait) { TRAIT_BY_ID[trait.id] = trait; });

  var INITIAL_ATTR_POINTS = 5;
  var ATTRS = {
    physique: { key: "physique", name: "体魄", glyph: "体", short: "气血 · 护体", per: "每点：气血上限 +14、护体 +0.8" },
    spirit: { key: "spirit", name: "灵性", glyph: "灵", short: "攻击", per: "每点：攻击 +3" },
    sense: { key: "sense", name: "神识", glyph: "识", short: "会心", per: "每点：会心 +0.6%" },
    agility: { key: "agility", name: "身法", glyph: "风", short: "闪避", per: "每点：闪避 +0.5%" }
  };
  var ATTR_KEYS = ["physique", "spirit", "sense", "agility"];

  // 山外除祟：六卷剧情，每卷三战。数值按「同境界、均衡加点、无词条」的修士校准。
  var MAPS = [
  {
    "id": "qinglan",
    "order": 1,
    "name": "青岚山",
    "subtitle": "边陲小镇 · 初见妖踪",
    "level": 1,
    "monsterLevelRange": [
      1,
      3
    ],
    "unlockStage": 1,
    "intro": "青岚山就在边陲小镇外。山风里常有妖气，也常有刚踏入修行的少年。地图等级 Lv.1，妖兽从 Lv.1 到 Lv.3 不等；运气好猎一只赤尾小狐，运气差撞见守谷山魈，也只得先退一步。",
    "giftText": "初猎归来，山民赠你一包青元草；山神庙残碑后还夹着半卷《青木回春诀》与一枚赤狐尾穗。你收起东西，记下这座山的路。",
    "reward": {
      "qi": 120,
      "herbs": 3,
      "attrPoints": 1,
      "stones": 40
    },
    "monsters": [
      {
        "name": "赤尾小狐",
        "title": "偷食灵谷的小妖",
        "level": 1,
        "hp": 64,
        "attack": 19,
        "defense": 2,
        "dodge": 0.02,
        "story": "暮色里，青岚村口传来一阵窸窣。一只赤尾小狐叼着半袋灵谷，回头望了你一眼，尾巴上的毛炸成一团火。",
        "victory": "赤尾小狐丢下谷袋，一溜烟钻进了松林。谷袋上还沾着几缕白毛，指向山腰。"
      },
      {
        "name": "守谷山魈",
        "title": "被狐妖差遣的山魈",
        "level": 2,
        "hp": 92,
        "attack": 25,
        "defense": 4,
        "dodge": 0.03,
        "story": "山腰乱石后，一只青面山魈拦住去路。它爪尖还挂着半截赤色狐毛，闷声道：「谷子留下，人走。」",
        "victory": "山魈见拦不住你，挠了挠头，朝山腰的破庙努了努嘴：「白婆婆……她不是坏妖。」"
      },
      {
        "name": "白面狐妖",
        "title": "青丘遗裔 · 白婆婆",
        "level": 3,
        "hp": 116,
        "attack": 28,
        "defense": 5,
        "dodge": 0.04,
        "story": "破庙里点着一盏豆灯。白发老妪护在三只小狐身前，周身浮起一层淡青妖气：「灵谷是我拿的。要罚，便罚我。」",
        "victory": "最后一缕妖气散去。老妪将小狐护在身后，却再无力抬手。"
      },
      {
        "name": "迷路月兔",
        "title": "误食灵谷的月兔",
        "level": 1,
        "hp": 72,
        "attack": 21,
        "defense": 2,
        "dodge": 0.04,
        "story": "草丛里滚出一团雪白，一只圆滚滚的月兔嘴边还沾着灵谷壳，惊慌地想往树洞里钻。",
        "victory": "月兔丢下两颗啃了一半的灵果，一蹦一跳地消失在月色里。"
      }
    ]
  },
  {
    "id": "heishui",
    "order": 4,
    "name": "黑水泽",
    "subtitle": "魔兽山野 · 毒瘴泽地",
    "level": 4,
    "monsterLevelRange": [
      4,
      6
    ],
    "unlockStage": 4,
    "intro": "黑水泽是魔兽山野外缘的毒瘴泽地，芦苇遮天、井脉通幽。地图等级 Lv.4，毒沼蟾与黑水蜈蚣出没，深处的玄水蟒更不是好相与的。",
    "giftText": "你在黑水泽畔收起兵器，芦苇深处浮出一枚玄水鳞甲；污泥里还压着一卷以龟甲纹写成的《玄龟护体诀》。",
    "reward": {
      "qi": 900,
      "herbs": 5,
      "attrPoints": 1,
      "stones": 120
    },
    "monsters": [
      {
        "name": "毒沼蟾",
        "title": "井边跃出的碧绿蟾蜍",
        "level": 4,
        "hp": 185,
        "attack": 43,
        "defense": 8,
        "dodge": 0.02,
        "story": "芦苇深处水声一响，一只磨盘大的碧蟾跃上井台，喉囊鼓动，喷出一团腥绿毒雾。",
        "victory": "毒雾被你的掌风逼散，毒沼蟾翻着肚皮滑回泥里，井沿留下一道湿滑的黏液。"
      },
      {
        "name": "黑水蜈蚣",
        "title": "潜伏井脉的百足妖",
        "level": 5,
        "hp": 230,
        "attack": 48,
        "defense": 10,
        "dodge": 0.03,
        "story": "你掀开枯井石板，一条通体漆黑、百足如钩的蜈蚣从井壁游出，复眼里映着冷光。",
        "victory": "蜈蚣蜷缩着沉入井底暗渠，井水泛起一圈圈黑沫，腥气却淡了几分。"
      },
      {
        "name": "玄水蟒",
        "title": "盘踞泉眼的黑水之主",
        "level": 6,
        "hp": 220,
        "attack": 48,
        "defense": 12,
        "dodge": 0.04,
        "story": "泉眼深处，一条玄色巨蟒缓缓抬起三角头颅。它七寸处嵌着一枚镇水石，妖气正沿着石纹源源不断地渗出。",
        "victory": "玄水蟒重重砸进浅滩，激起的水花洗去了井口的黑泥。镇水石从它身上滚落，发出沉闷的一声响。"
      },
      {
        "name": "泥沼水蛭",
        "title": "井脉里的吸血妖虫",
        "level": 4,
        "hp": 195,
        "attack": 45,
        "defense": 8,
        "dodge": 0.02,
        "story": "芦苇根下钻出一条腕口粗的墨绿水蛭，吸盘一张一合，带着井底特有的腥甜味。",
        "victory": "水蛭缩成一团缩回泥里，井边的腐臭竟随之淡了几分。"
      }
    ]
  },
  {
    "id": "jianzhong",
    "order": 7,
    "name": "落霞古战场",
    "subtitle": "荒漠古道 · 残剑遗迹",
    "level": 7,
    "monsterLevelRange": [
      7,
      9
    ],
    "unlockStage": 7,
    "intro": "落霞古战场曾是旧朝兵戈之地，如今只剩断刃、残甲与不肯散去的执念。地图等级 Lv.7，铁甲残魂、游荡剑灵在荒丘上徘徊。",
    "giftText": "古战场残阳如血。你自断剑旁拾得「听澜」，又在冢心碑下领悟一式《惊雷指》。",
    "reward": {
      "qi": 7000,
      "herbs": 8,
      "attrPoints": 1,
      "stones": 360
    },
    "monsters": [
      {
        "name": "铁甲残魂",
        "title": "不肯卸甲的旧卒",
        "level": 7,
        "hp": 330,
        "attack": 68,
        "defense": 17,
        "dodge": 0.02,
        "story": "荒丘裂开一道缝隙，一具披着锈甲的残魂拄刀起身。它的下颌早已化作尘土，却仍固执地念着：「列阵……迎敌……」",
        "victory": "锈甲哗然散落，残魂朝你行了一个军礼，化作一捧带着铁锈味的黄土。"
      },
      {
        "name": "无面剑客",
        "title": "忘了姓名的剑修",
        "level": 8,
        "hp": 355,
        "attack": 70,
        "defense": 18,
        "dodge": 0.03,
        "story": "一把没有主人的剑从土中自行出鞘。剑身映出你的脸，却照不见持剑人的面容。它横剑当胸，剑意凛冽如霜。",
        "victory": "长剑断成两截，剑意却未立刻散去。它在风中停留片刻，像在认真打量你最后一眼。"
      },
      {
        "name": "断剑残念",
        "title": "剑冢之主",
        "level": 9,
        "hp": 360,
        "attack": 64,
        "defense": 20,
        "dodge": 0.03,
        "story": "百柄断剑同时鸣响。一道模糊的青衫身影立于冢心，手中握着半截没有剑尖的铁剑：「后来者，可识得此剑？」",
        "victory": "半截铁剑从中间缓缓裂开，青衫身影随风淡去，只留一缕金线落在你的掌心。"
      },
      {
        "name": "游荡剑灵",
        "title": "无主断剑的一点灵光",
        "level": 7,
        "hp": 310,
        "attack": 65,
        "defense": 17,
        "dodge": 0.03,
        "story": "一截断剑从土中自行飞出，绕着你转了半圈，像是在打量来者是否配得上它的剑意。",
        "victory": "断剑轻轻嗡鸣一声，调转剑柄朝你点了三下，才恋恋不舍地落回土里。"
      }
    ]
  },
  {
    "id": "yunmeng",
    "order": 10,
    "name": "云梦泽",
    "subtitle": "九州水泽 · 古族遗境",
    "level": 10,
    "monsterLevelRange": [
      10,
      12
    ],
    "unlockStage": 10,
    "intro": "云梦泽烟波浩渺，传说泽心曾有古族楼阁沉入水下。地图等级 Lv.10，蜃气里常见纸伞画妖与引路萤妖，深处的梦貘更会引人生出旧梦。",
    "giftText": "云梦泽的蜃气散开一线，一枚梦蝶玉佩与一卷《镜花水月》静静悬在水面，像是此地古族留给后来者的礼物。",
    "reward": {
      "qi": 90000,
      "herbs": 12,
      "attrPoints": 1,
      "stones": 1000
    },
    "monsters": [
      {
        "name": "雾中水鬼",
        "title": "引路的小舟灯影",
        "level": 10,
        "hp": 470,
        "attack": 94,
        "defense": 23,
        "dodge": 0.02,
        "story": "一叶小舟从雾里摇来，船头挂着一盏青灯。撑篙人的斗笠压得很低，声音却像从水底传来：「客人，楼就在前头，上船么？」",
        "victory": "青灯晃了晃，撑篙人连同小舟一起散入水雾。前方的朱楼反而更清晰了几分。"
      },
      {
        "name": "纸伞画妖",
        "title": "朱楼门前撑伞的仕女",
        "level": 11,
        "hp": 460,
        "attack": 96,
        "defense": 25,
        "dodge": 0.03,
        "story": "朱楼阶前，一位撑伞仕女盈盈下拜。伞面上画着并蒂莲花，雨珠顺着花瓣滚落，却没有一滴真的沾湿她的裙角。",
        "victory": "纸伞破开一道口子，仕女的身影如墨入水般晕开。伞骨落地，成了一地的干枯芦秆。"
      },
      {
        "name": "梦貘",
        "title": "蜃楼主人的真身",
        "level": 12,
        "hp": 520,
        "attack": 88,
        "defense": 28,
        "dodge": 0.04,
        "story": "朱楼最高处，一只似象非象、似狐非狐的异兽卧在月光里。它每呼吸一次，楼中便多出一段故人的笑声。",
        "victory": "梦貘的白雾散尽。朱楼从檐角开始化作流萤，一段段飘向泽心真实的月亮。"
      },
      {
        "name": "引路萤妖",
        "title": "朱楼檐下的灯火",
        "level": 10,
        "hp": 450,
        "attack": 92,
        "defense": 24,
        "dodge": 0.03,
        "story": "一盏青灯摇曳着飘近，灯罩里困着上百只萤火。它们撞着灯壁，拼出一行残缺的字：『别上去』。",
        "victory": "灯罩碎裂，萤火像一场倒着下的雨四散飞走；朱楼的方向，那行字却留在了你心里。"
      }
    ]
  },
  {
    "id": "guixu",
    "order": 13,
    "name": "归墟海眼",
    "subtitle": "无尽海域 · 海眼秘藏",
    "level": 13,
    "monsterLevelRange": [
      13,
      15
    ],
    "unlockStage": 13,
    "intro": "归墟海眼是无尽海域最深的裂隙，黑潮夜夜拍岸。地图等级 Lv.13，巡海夜叉与礁隙巨蟹盘踞，黑潮巨鳌背甲上还卡着沉船残桅。",
    "giftText": "潮退之后，海眼浮起归墟潮珠与一缕星河剑意。你收剑望海，涛声渐平。",
    "reward": {
      "qi": 1200000,
      "herbs": 18,
      "attrPoints": 1,
      "stones": 3000
    },
    "monsters": [
      {
        "name": "巡海夜叉",
        "title": "黑潮领路的先锋",
        "level": 13,
        "hp": 580,
        "attack": 118,
        "defense": 29,
        "dodge": 0.02,
        "story": "黑潮拍上礁石，一名蓝面獠牙的夜叉提着三股叉跃到岸上。它身后，潮水里浮起无数磷火般的眼睛。",
        "victory": "三股叉断在海沙里，夜叉发出一声不甘的低吼，被退去的黑潮卷回深海。"
      },
      {
        "name": "黑潮巨鳌",
        "title": "背负沉船的巨兽",
        "level": 14,
        "hp": 575,
        "attack": 122,
        "defense": 32,
        "dodge": 0.02,
        "story": "海面隆起一座黑色小山，一头巨鳌缓缓探出背甲。龟甲缝里卡着半截腐朽的桅杆，随着它的呼吸一起一伏。",
        "victory": "巨鳌发出一声悠长的低鸣，转身游向远海。它背上那半截桅杆，竟像是对你轻轻颔首。"
      },
      {
        "name": "覆海蛟",
        "title": "海眼之主",
        "level": 15,
        "hp": 640,
        "attack": 111,
        "defense": 36,
        "dodge": 0.04,
        "story": "海眼中央浪涛倒卷，一条覆着青黑鳞片的巨蛟腾空而起。它望着岸上零星亮起的渔火，眼中怒意里竟藏着一丝悲凉。",
        "victory": "覆海蛟坠回海眼，黑潮像退潮般迅速平息。那道裂隙却在海底缓缓张开，你抬手补上了最后一道灵光。"
      },
      {
        "name": "礁隙巨蟹",
        "title": "潮退时横行的小霸",
        "level": 13,
        "hp": 560,
        "attack": 116,
        "defense": 31,
        "dodge": 0.02,
        "story": "退潮后的礁石缝里，一只青壳巨蟹横着身子堵住去路，两只大螯高高举起，壳上还挂着半张破渔网。",
        "victory": "巨蟹松开断掉的半截螯，横着退进礁石缝，顺手把那张破渔网也拖了回去。"
      }
    ]
  },
  {
    "id": "tianmen",
    "order": 16,
    "name": "天门外域",
    "subtitle": "上界边荒 · 大千外域",
    "level": 16,
    "monsterLevelRange": [
      16,
      18
    ],
    "unlockStage": 16,
    "intro": "天门外域是上界边荒，罡风如刀，传闻走过此地的修士，都要先问过自己的心。地图等级 Lv.16，贪念、惧念与镜中旧我，会在同一片荒原上等你。",
    "giftText": "天门外域风声寂寂。你自心魔荒原走出，掌中多了一盏问心灯与一卷《太清问心咒》。",
    "reward": {
      "qi": 12000000,
      "herbs": 25,
      "attrPoints": 1,
      "stones": 9000
    },
    "monsters": [
      {
        "name": "贪念化身",
        "title": "想要更多的那一个你",
        "level": 16,
        "hp": 690,
        "attack": 142,
        "defense": 35,
        "dodge": 0.02,
        "story": "第一个「你」从门里走出，怀里抱着数不清的灵石与丹药，笑着问：「只守着一座小庐，你甘心么？」",
        "victory": "灵石丹药如沙般从「你」的指缝漏尽。他低头看了看空空的双手，苦笑着退入门后的雾里。"
      },
      {
        "name": "惧念化身",
        "title": "害怕失去的那一个你",
        "level": 17,
        "hp": 700,
        "attack": 148,
        "defense": 40,
        "dodge": 0.03,
        "story": "第二个「你」不停回头张望，手里紧攥着一截烧焦的松枝：「若有一日修为尽失、故人不在，你该如何？」",
        "victory": "「你」手中的松枝落在地上，竟抽出一线极细的新绿。惧念退后一步，将松枝轻轻递还给你。"
      },
      {
        "name": "无名道人",
        "title": "你的心魔",
        "level": 18,
        "hp": 760,
        "attack": 134,
        "defense": 44,
        "dodge": 0.04,
        "story": "最后走出的人没有捧任何东西，只是平静地看着你，像看着一面镜子：「你修的，究竟是谁的道？」",
        "victory": "「无名道人」抬手与你对了一掌，身形如烟散去。镜面碎裂，门后露出一条再寻常不过的山路。"
      },
      {
        "name": "镜中旧我",
        "title": "尚未放下的旧事",
        "level": 16,
        "hp": 670,
        "attack": 138,
        "defense": 37,
        "dodge": 0.03,
        "story": "心门里浮出一面旧铜镜。镜中是你初入山门的模样，抱着一捆湿柴，在雨里笑得毫无来由。",
        "victory": "镜面碎成粼粼水光。那个年少的你朝现在的你挥了挥手，转身走进山路尽头的晨雾。"
      }
    ]
  }
];
  var MAP_BY_ID = {};
  MAPS.forEach(function (map, index) { map.index = index; MAP_BY_ID[map.id] = map; });
  // 兼容旧调用处仍使用 ADVENTURES 的地方；数据本身已是可按等级选择的地图。
  var ADVENTURES = MAPS;
  var ADVENTURE_BY_ID = MAP_BY_ID;

  /* ---------- 术法神通 ---------- */
  var ART_SLOTS = 2;
  var ARTS = [
    {
      id: "qi_blade", name: "引气剑诀", glyph: "剑", kind: "术法",
      source: { type: "realm", stage: 1 }, sourceLabel: "炼气二层 · 自悟",
      desc: "每 3 回合，引气化剑，本次攻击伤害 ×1.6。",
      flavor: "气随意转，一呼一吸皆可成剑。",
      effect: { kind: "strike", every: 3, mult: 1.6 }
    },
    {
      id: "spring_heal", name: "青木回春诀", glyph: "木", kind: "术法",
      source: { type: "map", map: "qinglan" }, sourceLabel: "初猎「青岚山」所得",
      desc: "每 4 回合，回复气血上限的 15%。",
      flavor: "白婆婆临别时塞来一枚木牌：草木无情，却最知疼人。",
      effect: { kind: "heal", every: 4, pct: 0.15 }
    },
    {
      id: "tortoise_guard", name: "玄龟护体诀", glyph: "龟", kind: "术法",
      source: { type: "map", map: "heishui" }, sourceLabel: "初猎「黑水泽」所得",
      desc: "每 4 回合，凝甲护身：下一次受到的攻击伤害 −35%。",
      flavor: "玄水蟒的内丹上刻着一圈龟甲纹，触之温润如活物。",
      effect: { kind: "guard", every: 4, reduction: 0.35 }
    },
    {
      id: "thunder_finger", name: "惊雷指", glyph: "雷", kind: "术法",
      source: { type: "map", map: "jianzhong" }, sourceLabel: "初猎「落霞古战场」所得",
      desc: "每 4 回合，引雷追加一击，造成攻击力 90% 的真实伤害。",
      flavor: "断剑上残留的剑意化为一式指诀，起手时隐有雷声滚过云端。",
      effect: { kind: "pierce", every: 4, mult: 0.9 }
    },
    {
      id: "mirror_flower", name: "镜花水月", glyph: "镜", kind: "神通",
      source: { type: "map", map: "yunmeng" }, sourceLabel: "初猎「云梦泽」所得",
      desc: "每 5 回合，幻相惑敌：对手接下来 2 次攻击伤害 −25%。",
      flavor: "蜃气凝成一面小镜，照见的永远不是你此刻的模样。",
      effect: { kind: "weaken", every: 5, turns: 2, reduction: 0.25 }
    },
    {
      id: "star_sword", name: "星河剑域", glyph: "星", kind: "神通",
      source: { type: "map", map: "guixu" }, sourceLabel: "初猎「归墟海眼」所得",
      desc: "每 4 回合，展开剑域，本次攻击伤害 ×2。",
      flavor: "海眼深处有一线星光，落在剑上便成了整条银河。",
      effect: { kind: "strike", every: 4, mult: 2.0 }
    },
    {
      id: "taqing_heart", name: "太清问心咒", glyph: "心", kind: "神通",
      source: { type: "map", map: "tianmen" }, sourceLabel: "初猎「天门外域」所得",
      desc: "每 4 回合，宁神回气，回复气血上限的 20%。",
      flavor: "此咒不伤人，只教人在最乱的时候，听见自己那一声呼吸。",
      effect: { kind: "heal", every: 4, pct: 0.20 }
    }
  ];
  var ART_BY_ID = {};
  ARTS.forEach(function (art) { ART_BY_ID[art.id] = art; });
  var ART_BY_MAP = {
    qinglan: "spring_heal", heishui: "tortoise_guard", jianzhong: "thunder_finger",
    yunmeng: "mirror_flower", guixu: "star_sword", tianmen: "taqing_heart"
  };
  var ART_BY_CHAPTER = ART_BY_MAP;

  /* ---------- 宝物 ---------- */
  var TREASURE_SLOT_KEYS = ["weapon", "armor", "accessory"];
  var TREASURE_SLOTS = { weapon: "本命法器", armor: "护身法宝", accessory: "灵韵饰物" };
  var TREASURE_SLOT_LABELS = { weapon: "法器", armor: "护身", accessory: "饰物" };
  var TREASURES = [
    {
      id: "bamboo_charm", name: "青竹护符", slot: "armor", rarity: "凡品", glyph: "竹",
      desc: "气血上限 +5%；闪避 +1%；灵田每畦多收 1 株。", flavor: "竹隐小庐后山的老竹根雕成，贴身带着有松风的味道。",
      bonus: { hpPct: 0.05, dodgeAdd: 0.01, gardenYieldAdd: 1 }, common: true
    },
    {
      id: "spirit_seal", name: "聚灵小印", slot: "accessory", rarity: "凡品", glyph: "印",
      desc: "灵气获取 +3%；会心 +1%。", flavor: "山下旧货郎换来的小印，印底刻着一个歪歪扭扭的「灵」字。",
      bonus: { qiPct: 0.03, critAdd: 0.01 }, common: true
    },
    {
      id: "redfox_tassel", name: "赤狐尾穗", slot: "accessory", rarity: "灵品", glyph: "穗",
      desc: "会心 +3%；会心伤害 +10%。", flavor: "白婆婆从小狐尾尖上剪下的一撮红毛，编成了平安穗。",
      bonus: { critAdd: 0.03, critDmgAdd: 0.10 }
    },
    {
      id: "blackwater_scale", name: "玄水鳞甲", slot: "armor", rarity: "灵品", glyph: "鳞",
      desc: "气血上限 +8%；护体 +2。", flavor: "玄水蟒额心最硬的一片鳞，洗净后泛着幽蓝的光。",
      bonus: { hpPct: 0.08, defenseFlat: 2 }
    },
    {
      id: "broken_sword", name: "残剑「听澜」", slot: "weapon", rarity: "灵品", glyph: "剑",
      desc: "攻击 +10%；术法威力 +10%。", flavor: "断成两截的古剑，剑格上刻着小小的「听澜」二字。",
      bonus: { atkPct: 0.10, spellPct: 0.10 }
    },
    {
      id: "dream_butterfly", name: "梦蝶玉佩", slot: "accessory", rarity: "灵品", glyph: "蝶",
      desc: "闪避 +4%；会心伤害 +10%。", flavor: "玉里封着一只振翅欲飞的蓝蝶，月光下会轻轻颤动。",
      bonus: { dodgeAdd: 0.04, critDmgAdd: 0.10 }
    },
    {
      id: "tide_pearl", name: "归墟潮珠", slot: "accessory", rarity: "灵品", glyph: "珠",
      desc: "每回合回复 2% 气血；术法威力 +10%。", flavor: "一颗潮汐涨落时才会发亮的鲛珠，握久了掌心会变得温润。",
      bonus: { regenPct: 0.02, spellPct: 0.10 }
    },
    {
      id: "heart_lamp", name: "问心灯", slot: "armor", rarity: "灵品", glyph: "灯",
      desc: "气血上限 +10%；修为获取 +5%。", flavor: "铜灯里没有灯油，却一直亮着一豆小小的青焰。",
      bonus: { hpPct: 0.10, cultPct: 0.05 }
    },
    {
      id: "outer_jade_token", name: "外门青玉令", slot: "accessory", rarity: "宗品", glyph: "玉",
      desc: "灵气获取 +5%；会心 +1%。", flavor: "青岚宗外门弟子的青玉腰牌，背面刻着「青岚」二字。",
      bonus: { qiPct: 0.05, critAdd: 0.01 }
    },
    {
      id: "inner_iron_token", name: "内门玄铁令", slot: "weapon", rarity: "宗品", glyph: "令",
      desc: "攻击 +6%；护体 +2。", flavor: "玄铁所铸的内门令牌，压手得很，也可临时充作短兵。",
      bonus: { atkPct: 0.06, defenseFlat: 2 }
    },
    {
      id: "cloud_robe", name: "真传云纹袍", slot: "armor", rarity: "宗品", glyph: "袍",
      desc: "气血上限 +8%；闪避 +3%。", flavor: "真传弟子的云纹法袍，衣角绣着几朵随风流动的云。",
      bonus: { hpPct: 0.08, dodgeAdd: 0.03 }
    },
    {
      id: "star_sword_case", name: "首席剑匣", slot: "weapon", rarity: "宗品", glyph: "匣",
      desc: "攻击 +12%；会心 +2%。", flavor: "沉木剑匣里躺着一柄未开锋的木剑，剑匣却比真剑更有分量。",
      bonus: { atkPct: 0.12, critAdd: 0.02 }
    },
    {
      id: "elder_gourd", name: "长老紫金葫芦", slot: "accessory", rarity: "宗品", glyph: "葫",
      desc: "术法威力 +25%；每回合回复 2% 气血。", flavor: "青岚真人所赠，葫芦里装的不是酒，是一缕化不开的紫气。",
      bonus: { spellPct: 0.25, regenPct: 0.02 }
    },
    {
      id: "sect_crest", name: "青岚宗徽", slot: "accessory", rarity: "宗品", glyph: "徽",
      desc: "修炼速度 +5%；会心 +2%。", flavor: "外门执事亲手别在你襟前的青岚宗徽，边角已被年月磨得发亮。",
      bonus: { cultPct: 0.05, critAdd: 0.02 }
    },
    {
      id: "legacy_sword", name: "传功木剑", slot: "weapon", rarity: "宗品", glyph: "剑",
      desc: "攻击 +8%；术法威力 +15%。", flavor: "一柄桃木讲剑，历代传功长老都用它敲过弟子的手背与经卷。",
      bonus: { atkPct: 0.08, spellPct: 0.15 }
    },
    {
      id: "spirit_robe", name: "蕴灵道袍", slot: "armor", rarity: "宗品", glyph: "袍",
      desc: "气血上限 +12%；每回合回复 1%。", flavor: "内门弟子月例之外的一份体面，袖口绣着细细的聚灵纹。",
      bonus: { hpPct: 0.12, regenPct: 0.01 }
    },
    {
      id: "thunder_seal", name: "紫电印", slot: "accessory", rarity: "宗品", glyph: "印",
      desc: "会心 +4%；会心伤害 +15%。", flavor: "执法堂旧印，印纽上栖着一只雷纹小兽，触手微麻。",
      bonus: { critAdd: 0.04, critDmgAdd: 0.15 }
    },
    {
      id: "danxia_gourd", name: "丹霞葫芦", slot: "accessory", rarity: "宗品", glyph: "葫",
      desc: "灵田每畦多收 1 株；修炼速度 +4%。", flavor: "丹房执事用来装灵种的小葫芦，倒出来的种子总带着淡淡霞光。",
      bonus: { gardenYieldAdd: 1, cultPct: 0.04 }
    },
    {
      id: "peachwood_sword", name: "青岚桃木剑", slot: "weapon", rarity: "灵品", glyph: "桃",
      desc: "攻击 +6%；术法威力 +8%。", flavor: "取青岚山向阳桃木削成三尺木剑，剑身不沾血，只引清气。",
      bonus: { atkPct: 0.06, spellPct: 0.08 }
    },
    {
      id: "iron_heart_mirror", name: "玄铁护心镜", slot: "armor", rarity: "灵品", glyph: "镜",
      desc: "气血上限 +10%；每回合回复 1%。", flavor: "以乌玄铁与赤铜合炼，镜背錾着避火纹；心口微温，寒暑不侵。",
      bonus: { hpPct: 0.10, regenPct: 0.01 }
    },
    {
      id: "cloud_jade", name: "流云玉佩", slot: "accessory", rarity: "灵品", glyph: "云",
      desc: "闪避 +3%；修炼速度 +4%。", flavor: "玉中有云絮缓缓流动，佩之步履轻快，入定也更容易沉下心。",
      bonus: { dodgeAdd: 0.03, cultPct: 0.04 }
    },
    {
      id: "starlight_orb", name: "星火珠", slot: "accessory", rarity: "宗品", glyph: "珠",
      desc: "会心 +3%；术法威力 +10%。", flavor: "炼器时聚星火成珠，半透明，像凝住了一滴晨星。",
      bonus: { critAdd: 0.03, spellPct: 0.10 }
    }
  ];
  var TREASURE_BY_ID = {};
  TREASURES.forEach(function (treasure) { TREASURE_BY_ID[treasure.id] = treasure; });
  var TREASURE_BY_MAP = {
    qinglan: "redfox_tassel", heishui: "blackwater_scale", jianzhong: "broken_sword",
    yunmeng: "dream_butterfly", guixu: "tide_pearl", tianmen: "heart_lamp"
  };
  var TREASURE_BY_CHAPTER = TREASURE_BY_MAP;
  var TREASURE_BY_SECT = {
    waimen: "outer_jade_token", neimen: "inner_iron_token", zhenzhuan: "cloud_robe",
    shouxi: "star_sword_case", zhanglao: "elder_gourd"
  };
  var COMMON_TREASURE_IDS = ["bamboo_charm", "spirit_seal"];
  var TREASURE_BY_CONTRIBUTION = {
    sect_crest: 60, legacy_sword: 90, spirit_robe: 110, thunder_seal: 85, danxia_gourd: 75
  };
  // 洞府炼器：以灵石为骨、青元草为引，每件只可亲手炼成一次。
  var FORGE_RECIPES = [
    { id: "peachwood_sword", treasureId: "peachwood_sword", unlockStage: 2, stones: 160, herbs: 6 },
    { id: "iron_heart_mirror", treasureId: "iron_heart_mirror", unlockStage: 5, stones: 360, herbs: 12 },
    { id: "cloud_jade", treasureId: "cloud_jade", unlockStage: 9, stones: 900, herbs: 24 },
    { id: "starlight_orb", treasureId: "starlight_orb", unlockStage: 12, stones: 2400, herbs: 45 }
  ];
  var FORGE_BY_ID = {};
  FORGE_RECIPES.forEach(function (recipe) { FORGE_BY_ID[recipe.id] = recipe; });

  // 山外历练：地点战利品、寻宝底钱、冷却与机缘。
  var HUNT_LOOT = {
    qinglan: { stones: 10, qi: 15 },
    heishui: { stones: 22, qi: 45 },
    jianzhong: { stones: 60, qi: 150 },
    yunmeng: { stones: 160, qi: 550 },
    guixu: { stones: 420, qi: 2000 },
    tianmen: { stones: 1100, qi: 8000 }
  };
  var SEEK_STONES = { qinglan: 15, heishui: 42, jianzhong: 110, yunmeng: 300, guixu: 800, tianmen: 2100 };
  var FORTUNE_CHANCE = { train: 0.10, seek: 0.16, hunt: 0.07 };
  var FORTUNES = [
    {
      id: "spirit_spring", title: "灵泉洗髓", weight: 30, kind: "cultivation",
      text: "山壁后有一眼极细的暖泉，泉水映着松影。你掬水洗面，只觉经脉中的郁气随水声散开，丹田里那缕灵气忽然活泛起来。"
    },
    {
      id: "ancient_cache", title: "前人遗宝", weight: 24, kind: "stones",
      text: "半塌的石龛里压着一只旧布囊，囊口绣的纹样早已辨不清。抖开时，几枚灵石滚落掌心，竟还带着几分干燥的香气。"
    },
    {
      id: "beast_core", title: "兽王内丹", weight: 20, kind: "qi_herbs",
      text: "溪边浅滩上卧着一具早已冷透的妖兽残骸，腹间一枚内丹仍有微光。你以灵气引之，一股温厚妖力散入四肢，周遭灵草也像被什么催发了一般。"
    },
    {
      id: "lost_manual", title: "洞府遗匣", weight: 12, kind: "treasure",
      text: "藤蔓垂落处藏着一只没有锁的石匣，匣中并非金银，而是一件旧物。你将它拭净收好，觉得此行像被某位早已远去的人默默照拂了一次。"
    },
    {
      id: "sage_point", title: "散修指点", weight: 6, kind: "attr",
      text: "山亭里歇脚的老散修接过你的水囊，喝完只随手在你手背点了三下。三下之后，你忽然明白先前练岔的一处关窍——原来根骨也可以这样长进。"
    },
    {
      id: "sect_letter", title: "故人荐书", weight: 14, kind: "contribution",
      text: "一位下山办事的执事认出了你，笑着递来一封盖了宗门小印的荐书：「顺手替宗门了结一桩小事，记你一功。」"
    }
  ];

  // 宗门：弟子品阶（累计贡献 + 大比夺魁数）、任务榜与贡献阁。
  var SECT_RANKS = [
    { id: "registered", name: "记名弟子", short: "记名", minContribution: 0, minTitles: 0, desc: "初入青岚，名册末页新添一笔。" },
    { id: "outer", name: "外门弟子", short: "外门", minContribution: 20, minTitles: 0, desc: "外门名册留名，可登小比，也可接宗门差事。" },
    { id: "inner", name: "内门弟子", short: "内门", minContribution: 80, minTitles: 1, desc: "内门弟子，演武场上的常客。" },
    { id: "true", name: "真传弟子", short: "真传", minContribution: 200, minTitles: 2, desc: "得授真传，问剑台上留有名姓。" },
    { id: "core", name: "亲传弟子", short: "亲传", minContribution: 500, minTitles: 3, desc: "长老亲传，宗门薪火所寄。" }
  ];
  var SECT_TASKS = [
    { id: "patrol", name: "巡山猎妖", desc: "在「山外历练」任一地点猎杀妖兽并获胜 2 次。", type: "hunt", target: 2, reward: { contribution: 18, stones: 8 } },
    { id: "meditate", name: "静室值守", desc: "在「山外历练」任一地点静修 1 次。", type: "train", target: 1, reward: { contribution: 10 } },
    { id: "forage", name: "入山寻宝", desc: "在「山外历练」任一地点寻宝 1 次。", type: "seek", target: 1, reward: { contribution: 12 } },
    { id: "spar", name: "演武陪练", desc: "在宗门大比中获胜 1 场。", type: "spar", target: 1, reward: { contribution: 16, stones: 6 } },
    { id: "study", name: "参悟功法", desc: "参悟任意功法 1 重。", type: "upgrade", target: 1, reward: { contribution: 12 } }
  ];
  var SECT_BATTLE_CONTRIBUTION = 4;
  var SECT_TITLE_CONTRIBUTION = [20, 45, 80, 150, 300];
  var FORTUNE_BY_ID = {};
  FORTUNES.forEach(function (fortune) { FORTUNE_BY_ID[fortune.id] = fortune; });
  var SECT_TASK_BY_ID = {};
  SECT_TASKS.forEach(function (task) { SECT_TASK_BY_ID[task.id] = task; });

  // 宗门大比：五个层级的擂台，各三位对手；首夺魁可得属性点。
  var SECT_TIERS = [
    {
      id: "waimen", name: "外门小比", title: "外门魁首", unlockStage: 2, requires: null,
      reward: { qi: 150, herbs: 2, attrPoints: 1 },
      intro: "青岚宗每季开外门小比，点到为止。你以竹隐小庐散修的身份递上名帖——「那就从初赛打起。」",
      outro: "最后一剑收住时，苏晚照的剑尖停在离你咽喉三寸处，被你的灵力轻轻托住。她怔了一瞬，随即收剑还礼：「外门魁首，愿你走得更远。」台下掌声如潮，执事在名册上你的名字旁添了一笔。",
      opponents: [
        {
          name: "陆青禾", title: "同门 · 青禾剑", hp: 150, attack: 31, defense: 5, dodge: 0.02,
          story: "初赛对手是位使青锋剑的少年，剑势轻灵。他抱拳一笑：「在下陆青禾，请赐教。」",
          victory: "青锋剑脱手飞出，陆青禾愣了愣，随即大方认输：「你的灵气，比我稳。」"
        },
        {
          name: "周铁山", title: "同门 · 铁山拳", hp: 160, attack: 34, defense: 6, dodge: 0.02,
          story: "复赛的周铁山赤着双臂，往台上一站像半截铁塔：「我不懂剑，但拳头还算硬。」",
          victory: "周铁山退了三步才站稳，甩着发麻的手腕哈哈大笑：「痛快！这一场算我输。」"
        },
        {
          name: "苏晚照", title: "外门魁首 · 晚照剑", hp: 158, attack: 34, defense: 6, dodge: 0.04,
          story: "决赛台上，苏晚照的剑映着晚霞。她看向你，眼神平静：「外门魁首之位，不是靠运气坐上的。」",
          victory: "晚霞落在你的肩头。苏晚照收剑入鞘，向你郑重一礼。"
        }
      ]
    },
    {
      id: "neimen", name: "内门会武", title: "内门魁首", unlockStage: 5, requires: "waimen",
      reward: { qi: 1200, herbs: 4, attrPoints: 1 },
      intro: "内门会武不同外门小比，台上不禁灵压。演武场四周坐满了人，都想看看那位从竹隐小庐来的散修，能走到哪一步。",
      outro: "裴照野的枪尖点在青石板上，划出一道长长的白痕。他收枪抱拳：「内门魁首，实至名归。」看台上传来长老的轻咳，随即是一声不轻不重的赞许。",
      opponents: [
        {
          name: "沈听雪", title: "内门 · 听雪剑", hp: 230, attack: 52, defense: 12, dodge: 0.02,
          story: "演武台第一场，沈听雪立在风里，剑穗上的雪色流苏一动不动：「请。」",
          victory: "听雪剑归鞘，沈听雪微微颔首：「你的气息很静，是好事。」"
        },
        {
          name: "顾长风", title: "内门 · 长风刀", hp: 255, attack: 57, defense: 14, dodge: 0.03,
          story: "顾长风提着一柄窄背长刀跃上台来。刀未出鞘，台上的风便被割成两半。",
          victory: "长刀擦着你的衣袖劈进青石，顾长风拔刀笑道：「这一局，我输得心服口服。」"
        },
        {
          name: "裴照野", title: "内门魁首 · 照野枪", hp: 285, attack: 56, defense: 15, dodge: 0.04,
          story: "内门魁首裴照野持枪而立，枪缨鲜红：「你的剑路我看了两场。请。」",
          victory: "枪影骤歇，演武台上落了一地碎光。裴照野收枪，目光灼灼。"
        }
      ]
    },
    {
      id: "zhenzhuan", name: "真传试剑", title: "真传之首", unlockStage: 8, requires: "neimen",
      reward: { qi: 9000, herbs: 6, attrPoints: 1 },
      intro: "真传试剑在后山问剑台举行。这里没有看客，只有三位真传与一炉燃了百年的檀香。",
      outro: "谢观澜把断成两截的剑穗系回腰间，向你伸出手：「真传之首，以后若有难处，可来问剑台寻我。」山风掠过，檀香燃尽最后一寸，炉灰里露出一枚温热的玉牌。",
      opponents: [
        {
          name: "云知鹤", title: "真传 · 云鹤掌", hp: 330, attack: 72, defense: 18, dodge: 0.02,
          story: "云知鹤双袖一振，掌风如鹤唳，连炉上的香烟都被推成一圈涟漪。",
          victory: "鹤影散开，云知鹤收掌退到台边，认真看了你一眼：「好根基。」"
        },
        {
          name: "姜拂衣", title: "真传 · 拂衣剑", hp: 365, attack: 78, defense: 21, dodge: 0.03,
          story: "姜拂衣的剑藏在袖中，出鞘时只听见衣袂轻响，一线寒光已到眼前。",
          victory: "寒光贴着你的鬓角落下，姜拂衣抖了抖袖子，笑道：「这一剑，我练了三年。」"
        },
        {
          name: "谢观澜", title: "真传魁首 · 观澜剑", hp: 355, attack: 82, defense: 22, dodge: 0.04,
          story: "谢观澜立在问剑台尽头，身后是翻涌的云海。他横剑于胸前：「请观澜一剑。」",
          victory: "剑鸣如潮，潮退无声。谢观澜看着手中的剑，忽然笑了。"
        }
      ]
    },
    {
      id: "shouxi", name: "首席大典", title: "宗门首席", unlockStage: 11, requires: "zhenzhuan",
      reward: { qi: 120000, herbs: 10, attrPoints: 1 },
      intro: "首席大典在青岚宗主峰举行。钟鸣九响，三代弟子齐聚，连闭关多年的长老也破例出了关。",
      outro: "宋玄机把大师兄的玉冠取下，郑重放在你掌中：「宗门首席，不是压人一头，是替后来人挡一挡风雨。」玉冠微沉，山风穿过千级石阶，带来满山松涛。",
      opponents: [
        {
          name: "纳兰青", title: "首席 · 青鸾剑", hp: 430, attack: 102, defense: 25, dodge: 0.02,
          story: "纳兰青的剑一出手，便有青鸾虚影绕台三匝。她并不急着进攻，只静静等你露出破绽。",
          victory: "青鸾清鸣一声，化作点点青光。纳兰青收剑，目光里多了几分敬意。"
        },
        {
          name: "萧无涯", title: "首席 · 无涯刀", hp: 475, attack: 107, defense: 28, dodge: 0.03,
          story: "萧无涯扛着一柄比人还高的重刀走上台，刀锋在石阶上拖出一路火星：「我这一刀下去，可不会留手。」",
          victory: "重刀砸落台面，萧无涯盯着刀上的缺口，咧嘴一笑：「好，好得很。」"
        },
        {
          name: "宋玄机", title: "大师兄 · 玄机剑", hp: 480, attack: 111, defense: 30, dodge: 0.04,
          story: "宋玄机没有拔剑。他只是看着你，像看着许多年前那个初入山门的自己：「首席之位，重逾千斤。你，准备好了么？」",
          victory: "宋玄机的剑缓缓归鞘，他退后一步，整了整衣冠，向你行了一礼。"
        }
      ]
    },
    {
      id: "zhanglao", name: "长老问剑", title: "客卿长老", unlockStage: 14, requires: "shouxi",
      reward: { qi: 1600000, herbs: 15, attrPoints: 1 },
      intro: "长老问剑不设看台，只在主峰后崖的一株老松下。掌门青岚真人亲自煮了一壶茶，三位长老依次落座，示意你可以开始了。",
      outro: "青岚真人收剑，抚须笑道：「竹隐小庐，出了个了不起的年轻人。」他亲手将一枚客卿长老令放入你手中。从此青岚宗藏经阁向你敞开，而竹隐小庐的灯，仍旧为你留着。",
      opponents: [
        {
          name: "秦望舒", title: "执剑长老", hp: 530, attack: 126, defense: 31, dodge: 0.02,
          story: "执剑长老秦望舒以剑鞘点地，崖边松针簌簌而落：「剑之一道，最怕心浮。让我看看你的剑心。」",
          victory: "落下的松针停在半空，随即被一阵清风送下山崖。秦望舒微微点头，退到一旁。"
        },
        {
          name: "温如晦", title: "传功长老", hp: 590, attack: 131, defense: 35, dodge: 0.03,
          story: "传功长老温如晦笑眯眯地捋着胡须：「老夫教了一辈子徒弟，今日也想向年轻人讨教一招。」",
          victory: "温如晦掸了掸袖口的茶渍，笑得眼睛都眯了起来：「后生可畏，后生可畏。」"
        },
        {
          name: "青岚真人", title: "青岚宗掌门", hp: 565, attack: 124, defense: 37, dodge: 0.04,
          story: "青岚真人放下茶盏，起身时，满山松风忽然静了：「最后一问。你为何修行？」",
          victory: "青岚真人的剑尖停在你身前三寸。他望着你身后的小庐方向，慢慢收了剑。"
        }
      ]
    }
  ];
  var SECT_BY_ID = {};
  SECT_TIERS.forEach(function (tier, index) { tier.index = index; SECT_BY_ID[tier.id] = tier; });

  function nowMs(value) {
    return typeof value === "number" && isFinite(value) ? value : Date.now();
  }

  function num(value, fallback) {
    return typeof value === "number" && isFinite(value) ? value : (fallback || 0);
  }

  function int(value, fallback, min, max) {
    var n = Math.floor(num(value, fallback));
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function safeCost(value) {
    if (!isFinite(value) || value > MAX_NUMBER) return Infinity;
    return Math.ceil(value);
  }

  function emptyPlot() {
    return { plantedAt: null, readyAt: null };
  }

  function rollTraitOffers(seed) {
    var rng = makeRng(Math.floor(num(seed, 1)) >>> 0);
    var pool = TRAITS.map(function (trait) { return trait.id; });
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, 3);
  }

  function normalizeTraitOffers(rawOffers, seed) {
    var offers = [];
    if (Array.isArray(rawOffers)) {
      rawOffers.forEach(function (id) {
        if (typeof id === "string" && TRAIT_BY_ID[id] && offers.indexOf(id) < 0) offers.push(id);
      });
    }
    if (offers.length > 3) offers = offers.slice(0, 3);
    if (offers.length < 3) {
      rollTraitOffers(seed).forEach(function (id) {
        if (offers.length < 3 && offers.indexOf(id) < 0) offers.push(id);
      });
    }
    if (offers.length < 3) {
      TRAITS.forEach(function (trait) {
        if (offers.length < 3 && offers.indexOf(trait.id) < 0) offers.push(trait.id);
      });
    }
    return offers;
  }

  function hashString(text) {
    var hash = 2166136261;
    var str = String(text || "");
    for (var i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function makeRng(seed) {
    var a = (typeof seed === "number" && isFinite(seed) ? seed : 1) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 破境所得属性点：小破境 +2，进入筑基/金丹/元婴/化神时再 +2。
  function attrPointsForBreakthrough(targetStage) {
    var extra = (targetStage === 9 || targetStage === 12 || targetStage === 15 || targetStage === 18) ? 2 : 0;
    return 2 + extra;
  }

  function attrPointsByRealm(realm) {
    var total = INITIAL_ATTR_POINTS;
    for (var stage = 1; stage <= realm; stage++) total += attrPointsForBreakthrough(stage);
    return total;
  }

  function grantAttrPoints(state, points) {
    points = Math.max(0, Math.floor(num(points, 0)));
    if (!points) return 0;
    state.attrEarned = Math.min(MAX_NUMBER, state.attrEarned + points);
    state.attrs.free = Math.min(MAX_NUMBER, state.attrs.free + points);
    return points;
  }

  function emptySectTasks() {
    var tasks = {};
    SECT_TASKS.forEach(function (task) { tasks[task.id] = { active: false, progress: 0 }; });
    return tasks;
  }

  function createState(now) {
    now = nowMs(now);
    var state = {
      version: VERSION,
      cultivating: true,
      createdAt: now,
      lastTick: now,
      realm: 0,
      qi: 0,
      cultivation: 0,
      totalQi: 0,
      totalCultivation: 0,
      taps: 0,
      breakthroughs: 0,
      upgrades: { breathing: 0, marrow: 0, turtle: 0, dayan: 0 },
      formation: { level: 0 },
      stones: 0,
      herbs: 0,
      garden: {
        level: 0,
        harvests: 0,
        plots: [emptyPlot(), emptyPlot(), emptyPlot()]
      },
      pills: {
        qi: 0,
        insight: 0,
        breakthrough: { zhuji: 0, jiejin: 0, huaying: 0, huashen: 0 }
      },
      travel: {
        active: null,
        trips: 0,
        discovered: { shandong: 0, gudu: 0, yunmeng: 0, guixu: 0 }
      },
      attrs: { free: INITIAL_ATTR_POINTS, physique: 0, spirit: 0, sense: 0, agility: 0 },
      attrEarned: INITIAL_ATTR_POINTS,
      traits: { chosen: false, id: null, offered: rollTraitOffers(now) },
      adventure: {
        gifted: { qinglan: false, heishui: false, jianzhong: false, yunmeng: false, guixu: false, tianmen: false },
        attempts: 0, wins: 0, explorations: 0, flees: 0,
        trainings: 0, seeks: 0, fortunes: 0, trainReadyAt: 0, seekReadyAt: 0
      },
      sect: {
        progress: { waimen: 0, neimen: 0, zhenzhuan: 0, shouxi: 0, zhanglao: 0 },
        attempts: 0, wins: 0, clears: 0,
        contribution: 0, earnedContribution: 0, tasksCompleted: 0, tasks: emptySectTasks()
      },
      arts: { learned: [], equipped: [] },
      treasures: {
        owned: [],
        equipped: { weapon: null, armor: null, accessory: null },
        dropPity: 0
      },
      journal: [],
      flags: {},
      settings: { sound: true, haptic: true }
    };
    addJournal(state, "origin", "初入青岚",
      "竹隐小庐前松风一阵，你合目静坐，听见第一缕灵气入息。", now);
    return state;
  }

  function normalize(raw, now) {
    now = nowMs(now);
    if (typeof raw === "string") {
      try { raw = JSON.parse(raw); } catch (err) { raw = null; }
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return createState(now);

    var state = createState(now);
    state.createdAt = num(raw.createdAt, now) > 0 ? Math.min(num(raw.createdAt, now), now) : now;
    state.lastTick = Math.min(num(raw.lastTick, now), now);
    state.lastTick = Math.max(state.lastTick, 0);
    state.realm = int(raw.realm, 0, 0, REALMS.length - 1);
    state.qi = clamp(num(raw.qi, 0), 0, MAX_NUMBER);
    state.cultivation = clamp(num(raw.cultivation, 0), 0, MAX_NUMBER);
    state.totalQi = clamp(num(raw.totalQi, state.qi), 0, MAX_NUMBER);
    state.totalCultivation = clamp(num(raw.totalCultivation, state.cultivation), 0, MAX_NUMBER);
    state.taps = int(raw.taps, 0, 0, MAX_NUMBER);
    state.breakthroughs = int(raw.breakthroughs, 0, 0, REALMS.length);
    state.herbs = int(raw.herbs, 0, 0, MAX_NUMBER);

    var up = raw.upgrades && typeof raw.upgrades === "object" ? raw.upgrades : {};
    UPGRADE_KEYS.forEach(function (key) {
      var max = UPGRADES[key].maxLevel || 100000;
      state.upgrades[key] = int(up[key], 0, 0, max);
    });
    // v1.2 及更早：「聚灵阵」还是「贰」卷功法（upgrades.array）。v1.3 起改为洞府阵法，
    // 旧档已参悟的聚灵阵重数直接迁为聚灵阵阶数（最高九阶），原有投入不会作废。
    var legacyArray = int(up.array, 0, 0, 100000);
    var formationRaw = raw.formation && typeof raw.formation === "object" ? raw.formation : {};
    var formationLevel = int(formationRaw.level, 0, 0, FORMATION_MAX_LEVEL);
    if (formationRaw.level === undefined && num(raw.version, 0) < 4) {
      formationLevel = Math.min(FORMATION_MAX_LEVEL, legacyArray);
    }
    state.formation.level = formationLevel;
    state.stones = clamp(num(raw.stones, 0), 0, MAX_NUMBER);

    var garden = raw.garden && typeof raw.garden === "object" ? raw.garden : {};
    state.garden.level = int(garden.level, 0, 0, GARDEN_MAX_LEVEL);
    state.garden.harvests = int(garden.harvests, 0, 0, MAX_NUMBER);
    if (Array.isArray(garden.plots)) {
      for (var p = 0; p < PLOT_COUNT; p++) {
        var plot = garden.plots[p];
        if (plot && typeof plot === "object" && isFinite(plot.plantedAt) && isFinite(plot.readyAt) &&
            plot.plantedAt > 0 && plot.readyAt > plot.plantedAt) {
          state.garden.plots[p] = { plantedAt: plot.plantedAt, readyAt: plot.readyAt };
        }
      }
    }

    var pills = raw.pills && typeof raw.pills === "object" ? raw.pills : {};
    state.pills.qi = int(pills.qi, 0, 0, 100000);
    state.pills.insight = int(pills.insight, 0, 0, 100000);
    var bp = pills.breakthrough && typeof pills.breakthrough === "object" ? pills.breakthrough : {};
    BREAK_PILL_ORDER.forEach(function (key) {
      state.pills.breakthrough[key] = int(bp[key], 0, 0, 99);
    });

    var travel = raw.travel && typeof raw.travel === "object" ? raw.travel : {};
    state.travel.trips = int(travel.trips, 0, 0, MAX_NUMBER);
    var discovered = travel.discovered && typeof travel.discovered === "object" ? travel.discovered : {};
    TRAVELS.forEach(function (dest) {
      state.travel.discovered[dest.id] = int(discovered[dest.id], 0, 0, dest.notes.length);
    });
    if (travel.active && typeof travel.active === "object" &&
        TRAVEL_BY_ID[travel.active.id] && isFinite(travel.active.startedAt) &&
        isFinite(travel.active.endsAt) && travel.active.endsAt > travel.active.startedAt) {
      state.travel.active = {
        id: travel.active.id,
        startedAt: travel.active.startedAt,
        endsAt: travel.active.endsAt
      };
    }

    // 属性点：旧存档没有 attrs 时，按已走过的境界补发全部应得点数；
    // 新存档保留已分配项与未分配点，同时确保境界带来的基础点数不会丢失。
    var attrsRaw = raw.attrs && typeof raw.attrs === "object" ? raw.attrs : null;
    var minEarned = attrPointsByRealm(state.realm);
    if (attrsRaw) {
      ATTR_KEYS.forEach(function (key) { state.attrs[key] = int(attrsRaw[key], 0, 0, 100000); });
      var earned = Math.max(minEarned, int(raw.attrEarned, minEarned, 0, MAX_NUMBER));
      state.attrEarned = earned;
      var allocated = 0;
      ATTR_KEYS.forEach(function (key) { allocated += state.attrs[key]; });
      var maxFree = Math.max(0, earned - allocated);
      state.attrs.free = Math.min(int(attrsRaw.free, maxFree, 0, MAX_NUMBER), maxFree);
    } else {
      state.attrEarned = minEarned;
      ATTR_KEYS.forEach(function (key) { state.attrs[key] = 0; });
      state.attrs.free = minEarned;
    }

    var traitsRaw = raw.traits && typeof raw.traits === "object" ? raw.traits : {};
    state.traits.offered = normalizeTraitOffers(traitsRaw.offered, state.createdAt + state.realm * 97);
    if (traitsRaw.chosen === true && typeof traitsRaw.id === "string" && TRAIT_BY_ID[traitsRaw.id]) {
      state.traits.chosen = true;
      state.traits.id = traitsRaw.id;
    } else {
      state.traits.chosen = false;
      state.traits.id = null;
    }

    var adventureRaw = raw.adventure && typeof raw.adventure === "object" ? raw.adventure : {};
    var adventureProgress = adventureRaw.progress && typeof adventureRaw.progress === "object" ? adventureRaw.progress : {};
    var adventureGifted = adventureRaw.gifted && typeof adventureRaw.gifted === "object" ? adventureRaw.gifted : {};
    MAPS.forEach(function (map) {
      // v1.4 起是开放地图：旧档三胜「了结」的地图视为已领初猎馈赠；
      // 旧档只打过一两胜的，地图保留，新版本第一次获胜时补领初猎馈赠。
      // v1.3 每张图是三战结构：progress 达到 3 才是旧档已「了结」并领过首通。
      // v1.4 的地图是四种妖兽随机池，不能拿 monsters.length (4) 判断旧进度。
      var wasCompleted = int(adventureProgress[map.id], 0, 0, 3) >= 3;
      state.adventure.gifted[map.id] = adventureGifted[map.id] === true ||
        (adventureGifted[map.id] === undefined && wasCompleted);
    });
    state.adventure.attempts = int(adventureRaw.attempts, 0, 0, MAX_NUMBER);
    state.adventure.wins = int(adventureRaw.wins, 0, 0, MAX_NUMBER);
    state.adventure.explorations = int(adventureRaw.explorations, 0, 0, MAX_NUMBER);
    state.adventure.flees = int(adventureRaw.flees, 0, 0, MAX_NUMBER);
    state.adventure.trainings = int(adventureRaw.trainings, 0, 0, MAX_NUMBER);
    state.adventure.seeks = int(adventureRaw.seeks, 0, 0, MAX_NUMBER);
    state.adventure.fortunes = int(adventureRaw.fortunes, 0, 0, MAX_NUMBER);
    state.adventure.trainReadyAt = clamp(num(adventureRaw.trainReadyAt, 0), 0, MAX_NUMBER);
    state.adventure.seekReadyAt = clamp(num(adventureRaw.seekReadyAt, 0), 0, MAX_NUMBER);

    var sectRaw = raw.sect && typeof raw.sect === "object" ? raw.sect : {};
    var sectProgress = sectRaw.progress && typeof sectRaw.progress === "object" ? sectRaw.progress : {};
    SECT_TIERS.forEach(function (tier) {
      state.sect.progress[tier.id] = int(sectProgress[tier.id], 0, 0, tier.opponents.length);
    });
    state.sect.attempts = int(sectRaw.attempts, 0, 0, MAX_NUMBER);
    state.sect.wins = int(sectRaw.wins, 0, 0, MAX_NUMBER);
    state.sect.clears = int(sectRaw.clears, 0, 0, SECT_TIERS.length);
    state.sect.contribution = int(sectRaw.contribution, 0, 0, MAX_NUMBER);
    var hadEarnedContribution = sectRaw.earnedContribution !== undefined;
    var earnedContribution = Math.max(state.sect.contribution, int(sectRaw.earnedContribution, state.sect.contribution, 0, MAX_NUMBER));
    if (!hadEarnedContribution && num(raw.version, 0) < 4) {
      var legacyEarned = state.sect.wins * SECT_BATTLE_CONTRIBUTION;
      SECT_TIERS.forEach(function (tier, tierIndex) {
        if (state.sect.progress[tier.id] >= tier.opponents.length) legacyEarned += SECT_TITLE_CONTRIBUTION[tierIndex] || 0;
      });
      earnedContribution = Math.max(earnedContribution, legacyEarned);
    }
    state.sect.earnedContribution = earnedContribution;
    state.sect.tasksCompleted = int(sectRaw.tasksCompleted, 0, 0, MAX_NUMBER);
    var tasksRaw = sectRaw.tasks && typeof sectRaw.tasks === "object" ? sectRaw.tasks : {};
    SECT_TASKS.forEach(function (task) {
      var savedTask = tasksRaw[task.id] && typeof tasksRaw[task.id] === "object" ? tasksRaw[task.id] : {};
      var active = savedTask.active === true;
      state.sect.tasks[task.id] = {
        active: active,
        progress: active ? int(savedTask.progress, 0, 0, task.target) : 0
      };
    });

    var artsRaw = raw.arts && typeof raw.arts === "object" ? raw.arts : {};
    var learnedArts = [];
    if (Array.isArray(artsRaw.learned)) {
      artsRaw.learned.forEach(function (id) {
        if (typeof id === "string" && ART_BY_ID[id] && learnedArts.indexOf(id) < 0) learnedArts.push(id);
      });
    }
    var equippedArts = [];
    if (Array.isArray(artsRaw.equipped)) {
      artsRaw.equipped.forEach(function (id) {
        if (typeof id === "string" && ART_BY_ID[id] && learnedArts.indexOf(id) >= 0 &&
            equippedArts.indexOf(id) < 0 && equippedArts.length < ART_SLOTS) equippedArts.push(id);
      });
    }
    state.arts.learned = learnedArts;
    state.arts.equipped = equippedArts;
    // 旧档（或直接改境界的存档）自动补悟已满足条件的术法；新悟得的会自动填入空余术法栏。
    syncLearnedArts(state, null, false);

    var trRaw = raw.treasures && typeof raw.treasures === "object" ? raw.treasures : {};
    var ownedTreasures = [];
    if (Array.isArray(trRaw.owned)) {
      trRaw.owned.forEach(function (id) {
        if (typeof id === "string" && TREASURE_BY_ID[id] && ownedTreasures.indexOf(id) < 0) ownedTreasures.push(id);
      });
    }
    state.treasures.owned = ownedTreasures;
    var trEquippedRaw = trRaw.equipped && typeof trRaw.equipped === "object" ? trRaw.equipped : {};
    TREASURE_SLOT_KEYS.forEach(function (slot) {
      var id = trEquippedRaw[slot];
      if (typeof id === "string" && TREASURE_BY_ID[id] && TREASURE_BY_ID[id].slot === slot && ownedTreasures.indexOf(id) >= 0) {
        state.treasures.equipped[slot] = id;
      }
    });
    state.treasures.dropPity = int(trRaw.dropPity, 0, 0, 1000);

    if (Array.isArray(raw.journal)) {
      state.journal = raw.journal.filter(function (entry) {
        return entry && typeof entry === "object" && typeof entry.title === "string" &&
          typeof entry.text === "string" && isFinite(entry.at);
      }).slice(0, JOURNAL_LIMIT).map(function (entry) {
        return {
          type: typeof entry.type === "string" ? entry.type.slice(0, 24) : "note",
          kicker: typeof entry.kicker === "string" ? entry.kicker.slice(0, 24) : "",
          title: entry.title.slice(0, 40),
          text: entry.text.slice(0, 400),
          at: num(entry.at, now)
        };
      });
    }
    if (!state.journal.length) {
      addJournal(state, "origin", "初入青岚", "竹隐小庐前松风一阵，你合目静坐，听见第一缕灵气入息。", state.createdAt);
    }

    var flags = raw.flags && typeof raw.flags === "object" ? raw.flags : {};
    Object.keys(flags).slice(0, 100).forEach(function (key) {
      if (/^[a-zA-Z0-9_]{1,48}$/.test(key) && typeof flags[key] === "boolean") state.flags[key] = flags[key];
    });
    var settings = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
    state.settings.sound = typeof settings.sound === "boolean" ? settings.sound : true;
    state.settings.haptic = typeof settings.haptic === "boolean" ? settings.haptic : true;
    // v1.5 及更早版本没有「是否正在修炼」字段；旧档默认仍在打坐。
    state.cultivating = raw.cultivating === undefined ? true : raw.cultivating === true;

    // 若旧存档中的修为已超过当下境界需求，截在上限，避免「读数越限却点不了破境」。
    var req = getRequirement(state);
    if (isFinite(req) && state.cultivation > req) state.cultivation = req;
    return state;
  }

  function addJournal(state, type, title, text, at, kicker) {
    state.journal.unshift({
      type: type || "note",
      kicker: kicker || "",
      title: String(title || "").slice(0, 40),
      text: String(text || "").slice(0, 400),
      at: num(at, Date.now())
    });
    if (state.journal.length > JOURNAL_LIMIT) state.journal.length = JOURNAL_LIMIT;
  }

  function getRealm(state) {
    return REALMS[clamp(state.realm, 0, REALMS.length - 1)];
  }

  function getRequirement(state) {
    if (state.realm >= REALMS.length - 1) return Infinity;
    return REALMS[state.realm].threshold;
  }

  function getNextRealm(state) {
    if (state.realm >= REALMS.length - 1) return null;
    return REALMS[state.realm + 1];
  }

  function getTrait(state) {
    if (!state.traits || !state.traits.chosen || !state.traits.id) return null;
    return TRAIT_BY_ID[state.traits.id] || null;
  }

  // 修炼速度 = 初始 1 + 四卷功法加成 + 聚灵阵加成 + 词条/宝物修为加成。
  function getTechniqueSpeedBonus(state) {
    var up = state.upgrades || {};
    var total = 0;
    UPGRADE_KEYS.forEach(function (key) { total += (up[key] || 0) * UPGRADES[key].speedPerLevel; });
    return total;
  }

  function getFormationBonus(state) {
    var level = clamp(int(state.formation && state.formation.level, 0, 0, FORMATION_MAX_LEVEL), 0, FORMATION_MAX_LEVEL);
    return level * FORMATION_BONUS_PER_TIER;
  }

  function getCultivationBreakdown(state) {
    var trait = getTrait(state);
    var traitCultPct = trait && trait.bonus && trait.bonus.cultPct ? trait.bonus.cultPct : 0;
    var treasureCultPct = getTreasureBonuses(state).cultPct;
    var technique = getTechniqueSpeedBonus(state);
    var formation = getFormationBonus(state);
    return {
      base: CULTIVATION_SPEED_BASE,
      technique: technique,
      formation: formation,
      formationLevel: clamp(int(state.formation && state.formation.level, 0, 0, FORMATION_MAX_LEVEL), 0, FORMATION_MAX_LEVEL),
      trait: traitCultPct,
      traitName: trait ? trait.name : null,
      treasure: treasureCultPct,
      total: CULTIVATION_SPEED_BASE + technique + formation + traitCultPct + treasureCultPct
    };
  }

  function getCultivationSpeed(state) {
    return getCultivationBreakdown(state).total;
  }

  function getTreasureBonuses(state) {
    var total = {
      atkPct: 0, hpPct: 0, defenseFlat: 0, critAdd: 0, critDmgAdd: 0,
      dodgeAdd: 0, qiPct: 0, cultPct: 0, gardenYieldAdd: 0, spellPct: 0, regenPct: 0
    };
    if (!state.treasures || !state.treasures.equipped || !Array.isArray(state.treasures.owned)) return total;
    TREASURE_SLOT_KEYS.forEach(function (slot) {
      var id = state.treasures.equipped[slot];
      if (!id || state.treasures.owned.indexOf(id) < 0) return;
      var item = TREASURE_BY_ID[id];
      if (!item || item.slot !== slot || !item.bonus) return;
      Object.keys(total).forEach(function (key) {
        if (typeof item.bonus[key] === "number") total[key] += item.bonus[key];
      });
    });
    return total;
  }

  function artUnlocked(state, art) {
    if (!art || !art.source) return false;
    if (art.source.type === "realm") return state.realm >= art.source.stage;
    if (art.source.type === "map") {
      return !!state.adventure.gifted && state.adventure.gifted[art.source.map] === true;
    }
    return false;
  }

  function syncLearnedArts(state, now, withJournal) {
    if (!state.arts) state.arts = { learned: [], equipped: [] };
    if (!Array.isArray(state.arts.learned)) state.arts.learned = [];
    if (!Array.isArray(state.arts.equipped)) state.arts.equipped = [];
    var newly = [];
    ARTS.forEach(function (art) {
      if (state.arts.learned.indexOf(art.id) < 0 && artUnlocked(state, art)) {
        state.arts.learned.push(art.id);
        newly.push(art);
      }
    });
    newly.forEach(function (art) {
      if (state.arts.equipped.length < ART_SLOTS && state.arts.equipped.indexOf(art.id) < 0) {
        state.arts.equipped.push(art.id);
      }
      if (withJournal && now) {
        addJournal(state, "art", "悟法 · " + art.name, art.desc + " " + art.flavor, now, "术法神通");
      }
    });
    return newly;
  }

  function getEquippedArts(state) {
    if (!state.arts || !Array.isArray(state.arts.equipped)) return [];
    return state.arts.equipped.map(function (id) { return ART_BY_ID[id]; }).filter(function (art) {
      return !!art && state.arts.learned.indexOf(art.id) >= 0;
    });
  }

  function toggleArt(state, id) {
    var art = ART_BY_ID[id];
    if (!art) return { ok: false, reason: "unknown" };
    if (!state.arts || state.arts.learned.indexOf(id) < 0) return { ok: false, reason: "locked" };
    var index = state.arts.equipped.indexOf(id);
    if (index >= 0) {
      state.arts.equipped.splice(index, 1);
      return { ok: true, id: id, name: art.name, equipped: false, equippedCount: state.arts.equipped.length };
    }
    if (state.arts.equipped.length >= ART_SLOTS) {
      return { ok: false, reason: "full", name: art.name, max: ART_SLOTS };
    }
    state.arts.equipped.push(id);
    return { ok: true, id: id, name: art.name, equipped: true, equippedCount: state.arts.equipped.length };
  }

  function grantTreasure(state, id) {
    var item = TREASURE_BY_ID[id];
    if (!item) return { ok: false, reason: "unknown" };
    if (!state.treasures) state.treasures = { owned: [], equipped: { weapon: null, armor: null, accessory: null }, dropPity: 0 };
    if (state.treasures.owned.indexOf(id) >= 0) {
      return { ok: true, treasure: item, newly: false, equipped: state.treasures.equipped[item.slot] === id };
    }
    state.treasures.owned.push(id);
    var equipped = false;
    if (!state.treasures.equipped[item.slot]) {
      state.treasures.equipped[item.slot] = id;
      equipped = true;
    }
    return { ok: true, treasure: item, newly: true, equipped: equipped };
  }

  function toggleTreasure(state, id) {
    var item = TREASURE_BY_ID[id];
    if (!item) return { ok: false, reason: "unknown" };
    if (!state.treasures || state.treasures.owned.indexOf(id) < 0) return { ok: false, reason: "locked" };
    var current = state.treasures.equipped[item.slot];
    if (current === id) {
      state.treasures.equipped[item.slot] = null;
      return { ok: true, id: id, name: item.name, equipped: false, slot: item.slot };
    }
    state.treasures.equipped[item.slot] = id;
    return { ok: true, id: id, name: item.name, equipped: true, slot: item.slot, replaced: current || null };
  }

  function getUpgradeCost(state, key) {
    var def = UPGRADES[key];
    if (!def) return Infinity;
    var level = state.upgrades[key] || 0;
    if (def.maxLevel && level >= def.maxLevel) return Infinity;
    return safeCost(def.baseCost * Math.pow(def.costGrowth, level));
  }

  function getGardenStats(state) {
    var level = state.garden.level;
    var growSeconds = Math.max(45, Math.round(120 * Math.pow(0.92, level)));
    var trait = getTrait(state);
    var yieldBonus = trait && trait.bonus && trait.bonus.gardenYieldAdd ? trait.bonus.gardenYieldAdd : 0;
    var treasureYield = getTreasureBonuses(state).gardenYieldAdd;
    var yieldPerPlot = 2 + Math.floor(level / 3) + yieldBonus + treasureYield;
    var nextLevel = level + 1;
    var maxed = level >= GARDEN_MAX_LEVEL;
    return {
      level: level,
      maxLevel: GARDEN_MAX_LEVEL,
      growSeconds: growSeconds,
      growMs: growSeconds * 1000,
      yieldPerPlot: yieldPerPlot,
      nextGrowSeconds: maxed ? growSeconds : Math.max(45, Math.round(120 * Math.pow(0.92, nextLevel))),
      nextYieldPerPlot: maxed ? yieldPerPlot : 2 + Math.floor(nextLevel / 3) + yieldBonus + treasureYield,
      upgradeCost: maxed ? Infinity : Math.ceil(4 * Math.pow(1.68, level)),
      maxed: maxed
    };
  }

  function getPillCost(state, id) {
    if (id === "qi") {
      var qCount = state.pills.qi;
      return {
        herbs: safeCost(3 * Math.pow(1.22, qCount)),
        qi: safeCost(45 * Math.pow(1.30, qCount))
      };
    }
    if (id === "insight") {
      var iCount = state.pills.insight;
      return {
        herbs: safeCost(3 * Math.pow(1.25, iCount)),
        qi: safeCost(90 * Math.pow(1.34, iCount))
      };
    }
    return { herbs: Infinity, qi: Infinity };
  }

  function getEffects(state) {
    var realm = state.realm;
    var qiPillMult = 1 + PILL_QI_BONUS * state.pills.qi;
    var insightPillMult = 1 + PILL_INSIGHT_BONUS * state.pills.insight;
    var realmQiMult = Math.pow(1.26, realm);
    var treasure = getTreasureBonuses(state);
    var breakdown = getCultivationBreakdown(state);
    var cultivationSpeed = breakdown.total;
    // 吐纳与聚气的基数只随境界与丹药增长；修炼速度专门增幅吐纳与静修得到的修为。
    var tapQi = realmQiMult * qiPillMult * (1 + treasure.qiPct);
    var qiPerSec = 0.15 * realmQiMult * qiPillMult * (1 + treasure.qiPct);
    var insightBase = (0.07 + 0.02 * realm) * Math.pow(1.115, realm);
    var cultivationPerSec = insightBase * insightPillMult * cultivationSpeed;
    var tapCultivation = 0.42 * Math.sqrt(tapQi) * insightPillMult * cultivationSpeed;
    var cultivating = state.cultivating !== false;
    return {
      cultivating: cultivating,
      tapQi: tapQi,
      qiPerSec: qiPerSec,
      passiveQiPerSec: cultivating ? qiPerSec : 0,
      tapCultivation: tapCultivation,
      cultivationPerSec: cultivationPerSec,
      passiveCultivationPerSec: cultivating ? cultivationPerSec : 0,
      realmQiMult: realmQiMult,
      qiPillMult: qiPillMult,
      insightPillMult: insightPillMult,
      marrowMult: 1,
      cultPct: cultivationSpeed - 1,
      traitCultPct: breakdown.trait,
      qiPct: treasure.qiPct,
      cultivationSpeed: cultivationSpeed,
      speedBreakdown: breakdown,
      techniqueSpeed: breakdown.technique,
      formationSpeed: breakdown.formation,
      treasureCultPct: breakdown.treasure,
      offlineCapSeconds: OFFLINE_BASE_CAP_SECONDS,
      offlineEfficiency: OFFLINE_BASE_EFFICIENCY
    };
  }

  function getUpgradeInfo(state, key) {
    var def = UPGRADES[key];
    var level = state.upgrades[key] || 0;
    var cost = getUpgradeCost(state, key);
    var maxed = !!def.maxLevel && level >= def.maxLevel;
    var unlocked = state.realm >= def.unlockStage;
    return {
      key: key,
      name: def.name,
      level: level,
      unlocked: unlocked,
      maxed: maxed,
      cost: cost,
      affordable: unlocked && !maxed && state.qi >= cost
    };
  }

  function getBreakPill(state) {
    var key = BREAK_PILL_BY_STAGE[state.realm];
    return key ? BREAK_PILLS[key] : null;
  }

  function getBreakthroughStatus(state) {
    var req = getRequirement(state);
    if (!isFinite(req)) {
      return { ok: false, reason: "max", req: Infinity, pill: null, hasPill: true };
    }
    var pill = getBreakPill(state);
    var hasPill = !pill || state.pills.breakthrough[pill.key] > 0;
    if (state.cultivation < req) {
      return { ok: false, reason: "cultivation", req: req, pill: pill, hasPill: hasPill };
    }
    if (!hasPill) {
      return { ok: false, reason: "pill", req: req, pill: pill, hasPill: false };
    }
    return { ok: true, reason: null, req: req, pill: pill, hasPill: true };
  }

  function getTravelState(state, now, travelId) {
    now = nowMs(now);
    var active = state.travel.active;
    var activeDest = active ? TRAVEL_BY_ID[active.id] : null;
    var remainingMs = active ? Math.max(0, active.endsAt - now) : 0;
    var result = {
      active: active,
      destination: activeDest,
      remainingMs: remainingMs,
      remainingSeconds: Math.ceil(remainingMs / 1000),
      ready: !!active && now >= active.endsAt,
      progress: active ? clamp((now - active.startedAt) / (active.endsAt - active.startedAt), 0, 1) : 0
    };
    if (travelId) {
      var dest = TRAVEL_BY_ID[travelId];
      result.destinationById = dest || null;
      result.unlocked = !!dest && state.realm >= dest.unlockStage;
      result.discovered = dest ? state.travel.discovered[dest.id] : 0;
      result.totalNotes = dest ? dest.notes.length : 0;
      result.currentTrip = !!active && active.id === travelId;
    }
    return result;
  }

  function getPlayerTitle(state) {
    var title = "无名散修";
    if (!state || !state.sect) return title;
    SECT_TIERS.forEach(function (tier) {
      if (state.sect.progress[tier.id] >= tier.opponents.length) title = tier.title;
    });
    return title;
  }

  // 时间推进。离线超过 90 秒按「龟息术」结算，修为止于当前境界上限。
  function sync(state, now) {
    now = nowMs(now);
    var dt = (now - state.lastTick) / 1000;
    if (!(dt > 0)) {
      // 设备时间被往回调时，从当前时刻重新起算，避免修为被“卡”在未来。
      state.lastTick = now;
      return { offline: null, qi: 0, cultivation: 0 };
    }
    state.lastTick = now;
    // 停功后不再自行聚气/悟道；停功期间的离线也不弹「闭关归来」。
    var offline = dt >= OFFLINE_MIN_SECONDS && state.cultivating !== false;
    var effects = getEffects(state);
    var capSeconds = effects.offlineCapSeconds;
    var efficiency = offline ? effects.offlineEfficiency : 1;
    var appliedSeconds = offline ? Math.min(dt, capSeconds) : dt;
    var qiGain = effects.passiveQiPerSec * appliedSeconds * efficiency;
    var req = getRequirement(state);
    var remainingCultivation = isFinite(req) ? Math.max(0, req - state.cultivation) : Infinity;
    var cultivationGain = Math.min(remainingCultivation, effects.passiveCultivationPerSec * appliedSeconds * efficiency);
    state.qi = Math.min(MAX_NUMBER, state.qi + qiGain);
    state.totalQi = Math.min(MAX_NUMBER, state.totalQi + qiGain);
    state.cultivation = Math.min(MAX_NUMBER, state.cultivation + cultivationGain);
    state.totalCultivation = Math.min(MAX_NUMBER, state.totalCultivation + cultivationGain);

    var summary = null;
    if (offline && appliedSeconds > 0) {
      var readyPlots = 0;
      for (var i = 0; i < state.garden.plots.length; i++) {
        var plot = state.garden.plots[i];
        if (plot.plantedAt && now >= plot.readyAt) readyPlots++;
      }
      summary = {
        awaySeconds: dt,
        appliedSeconds: appliedSeconds,
        capSeconds: capSeconds,
        capped: dt > capSeconds,
        efficiency: efficiency,
        qi: qiGain,
        cultivation: cultivationGain,
        readyPlots: readyPlots,
        travelReady: !!state.travel.active && now >= state.travel.active.endsAt
      };
    }
    return { offline: summary, qi: qiGain, cultivation: cultivationGain };
  }

  function tap(state, now) {
    now = nowMs(now);
    var time = sync(state, now);
    var resumed = state.cultivating === false;
    state.cultivating = true;
    var effects = getEffects(state);
    var req = getRequirement(state);
    var remaining = isFinite(req) ? Math.max(0, req - state.cultivation) : Infinity;
    var qiGain = effects.tapQi;
    var cultivationGain = Math.min(remaining, effects.tapCultivation);
    state.qi = Math.min(MAX_NUMBER, state.qi + qiGain);
    state.totalQi = Math.min(MAX_NUMBER, state.totalQi + qiGain);
    state.cultivation = Math.min(MAX_NUMBER, state.cultivation + cultivationGain);
    state.totalCultivation = Math.min(MAX_NUMBER, state.totalCultivation + cultivationGain);
    state.taps += 1;
    state.lastTick = now;
    return {
      ok: true,
      qi: qiGain,
      cultivation: cultivationGain,
      resumed: resumed,
      capped: cultivationGain < effects.tapCultivation,
      offline: time.offline
    };
  }

  // 停功：先结算到此刻的灵息，再停止自行运转；外事成功后由包装层自动调用。
  function stopCultivation(state, now) {
    now = nowMs(now);
    sync(state, now);
    var was = state.cultivating !== false;
    state.cultivating = false;
    return { ok: true, wasCultivating: was, speed: getCultivationSpeed(state) };
  }

  // 续修：停功期间的空白不补算，从此刻起重续每息灵息。
  function resumeCultivation(state, now) {
    now = nowMs(now);
    sync(state, now);
    var was = state.cultivating !== false;
    state.cultivating = true;
    return { ok: true, resumed: !was, speed: getCultivationSpeed(state) };
  }

  function buyUpgrade(state, key, now) {
    now = nowMs(now);
    sync(state, now);
    var def = UPGRADES[key];
    if (!def) return { ok: false, reason: "unknown" };
    if (state.realm < def.unlockStage) return { ok: false, reason: "locked", unlockStage: def.unlockStage };
    var info = getUpgradeInfo(state, key);
    if (info.maxed) return { ok: false, reason: "max" };
    if (state.qi < info.cost) return { ok: false, reason: "qi", cost: info.cost };
    state.qi -= info.cost;
    state.upgrades[key] += 1;
    var tasksReady = advanceTasks(state, "upgrade", 1);
    return { ok: true, key: key, cost: info.cost, level: state.upgrades[key], name: def.name, tasksReady: tasksReady };
  }

  function buyGardenUpgrade(state, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < 1) return { ok: false, reason: "locked", unlockStage: 1 };
    var stats = getGardenStats(state);
    if (stats.maxed) return { ok: false, reason: "max" };
    if (state.herbs < stats.upgradeCost) return { ok: false, reason: "herbs", cost: stats.upgradeCost };
    state.herbs -= stats.upgradeCost;
    state.garden.level += 1;
    return { ok: true, level: state.garden.level, cost: stats.upgradeCost };
  }

  function plotIsReady(plot, now) {
    return !!plot.plantedAt && now >= plot.readyAt;
  }

  function harvestGarden(state, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < 1) return { ok: false, reason: "locked", harvested: 0, herbs: 0, planted: 0 };
    var stats = getGardenStats(state);
    var harvested = 0;
    for (var i = 0; i < state.garden.plots.length; i++) {
      var plot = state.garden.plots[i];
      if (plotIsReady(plot, now)) {
        harvested++;
        state.garden.plots[i] = emptyPlot();
      }
    }
    if (harvested > 0) {
      var gained = harvested * stats.yieldPerPlot;
      state.herbs = Math.min(MAX_NUMBER, state.herbs + gained);
      state.garden.harvests += harvested;
      if (!state.flags.firstHarvest) {
        state.flags.firstHarvest = true;
        addJournal(state, "garden", "初收灵草",
          "三畦青元草沾着晨露入篓。药翁说过：慢些长，药才有力气。", now, "洞府");
      }
      return { ok: true, harvested: harvested, herbs: gained, planted: 0 };
    }
    return { ok: true, harvested: 0, herbs: 0, planted: 0 };
  }

  function plantGarden(state, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < 1) return { ok: false, reason: "locked", planted: 0, harvested: 0, herbs: 0 };
    var stats = getGardenStats(state);
    var planted = 0;
    for (var i = 0; i < state.garden.plots.length; i++) {
      if (!state.garden.plots[i].plantedAt) {
        state.garden.plots[i] = { plantedAt: now, readyAt: now + stats.growMs };
        planted++;
      }
    }
    return { ok: true, planted: planted, harvested: 0, herbs: 0 };
  }

  function tendGarden(state, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < 1) return { ok: false, reason: "locked", planted: 0, harvested: 0, herbs: 0 };
    var harvest = harvestGarden(state, now);
    var plant = plantGarden(state, now);
    return {
      ok: true,
      harvested: harvest.harvested,
      herbs: harvest.herbs,
      planted: plant.planted
    };
  }

  function craftPill(state, id, now) {
    now = nowMs(now);
    sync(state, now);
    if (state.realm < BREAKTHROUGH_UNLOCK_STAGE) {
      return { ok: false, reason: "locked", unlockStage: BREAKTHROUGH_UNLOCK_STAGE };
    }
    if (PILL_KEYS.indexOf(id) < 0) return { ok: false, reason: "unknown" };
    var cost = getPillCost(state, id);
    if (state.pills[id] >= 100000) return { ok: false, reason: "max" };
    if (!isFinite(cost.qi) || state.qi < cost.qi) return { ok: false, reason: "qi", cost: cost };
    if (state.herbs < cost.herbs) return { ok: false, reason: "herbs", cost: cost };
    state.qi -= cost.qi;
    state.herbs -= cost.herbs;
    state.pills[id] += 1;
    var flagKey = id === "qi" ? "firstQiPill" : "firstInsightPill";
    if (!state.flags[flagKey]) {
      state.flags[flagKey] = true;
      addJournal(state, "pill", id === "qi" ? "初炼聚气丹" : "初炼洗髓丹",
        PILL_RECIPES[id].flavor, now, "丹房");
    }
    return {
      ok: true,
      id: id,
      name: PILL_RECIPES[id].name,
      count: state.pills[id],
      cost: cost
    };
  }

  function craftBreakPill(state, key, now) {
    now = nowMs(now);
    sync(state, now);
    var recipe = BREAK_PILLS[key];
    if (!recipe) return { ok: false, reason: "unknown" };
    if (state.realm < BREAKTHROUGH_UNLOCK_STAGE) return { ok: false, reason: "locked", unlockStage: BREAKTHROUGH_UNLOCK_STAGE };
    if (state.realm !== recipe.fromStage) return { ok: false, reason: "notNeeded", currentStage: state.realm };
    if (state.pills.breakthrough[key] >= 1) return { ok: false, reason: "have" };
    if (state.qi < recipe.qi) return { ok: false, reason: "qi", cost: { herbs: recipe.herbs, qi: recipe.qi } };
    if (state.herbs < recipe.herbs) return { ok: false, reason: "herbs", cost: { herbs: recipe.herbs, qi: recipe.qi } };
    state.qi -= recipe.qi;
    state.herbs -= recipe.herbs;
    state.pills.breakthrough[key] = 1;
    addJournal(state, "pill", "丹成 · " + recipe.name, recipe.flavor, now, "丹房");
    return { ok: true, key: key, name: recipe.name, count: 1 };
  }

  function breakthrough(state, now) {
    now = nowMs(now);
    sync(state, now);
    var status = getBreakthroughStatus(state);
    if (!status.ok) {
      return {
        ok: false,
        reason: status.reason,
        req: status.req,
        pill: status.pill
      };
    }
    var from = REALMS[state.realm];
    var req = status.req;
    state.cultivation = Math.max(0, state.cultivation - req);
    if (status.pill) state.pills.breakthrough[status.pill.key] -= 1;
    state.realm += 1;
    state.breakthroughs += 1;
    var attrPoints = attrPointsForBreakthrough(state.realm);
    grantAttrPoints(state, attrPoints);
    var newArts = syncLearnedArts(state, now, true);
    var to = REALMS[state.realm];
    var final = state.realm === REALMS.length - 1;
    addJournal(state, "realm", "破境 · " + to.name, to.quote, now, final ? "大道初成" : "破境");
    state.lastTick = now;
    return {
      ok: true,
      from: from,
      realm: to,
      pillUsed: status.pill || null,
      final: final,
      attrPoints: attrPoints,
      newArts: newArts,
      nextThreshold: isFinite(getRequirement(state)) ? getRequirement(state) : null
    };
  }

  function startTravel(state, travelId, now) {
    now = nowMs(now);
    sync(state, now);
    var dest = TRAVEL_BY_ID[travelId];
    if (!dest) return { ok: false, reason: "unknown" };
    if (state.realm < dest.unlockStage) return { ok: false, reason: "locked", unlockStage: dest.unlockStage };
    if (state.travel.active) {
      var done = now >= state.travel.active.endsAt;
      return { ok: false, reason: done ? "claimFirst" : "busy", active: state.travel.active };
    }
    state.travel.active = {
      id: dest.id,
      startedAt: now,
      endsAt: now + dest.durationSeconds * 1000
    };
    return { ok: true, destinationId: dest.id, endsAt: state.travel.active.endsAt };
  }

  function claimTravel(state, now) {
    now = nowMs(now);
    sync(state, now);
    var active = state.travel.active;
    if (!active) return { ok: false, reason: "idle" };
    if (now < active.endsAt) {
      return { ok: false, reason: "traveling", remainingSeconds: Math.ceil((active.endsAt - now) / 1000) };
    }
    var dest = TRAVEL_BY_ID[active.id];
    var effects = getEffects(state);
    var qiGain = effects.qiPerSec * dest.qiSeconds;
    var herbsGain = dest.herbs;
    state.qi = Math.min(MAX_NUMBER, state.qi + qiGain);
    state.totalQi = Math.min(MAX_NUMBER, state.totalQi + qiGain);
    state.herbs = Math.min(MAX_NUMBER, state.herbs + herbsGain);
    state.travel.trips += 1;
    var before = state.travel.discovered[dest.id];
    var isNew = before < dest.notes.length;
    var note = dest.notes[Math.min(before, dest.notes.length - 1)];
    if (isNew) {
      state.travel.discovered[dest.id] = before + 1;
      addJournal(state, "travel", "见闻 · " + note.title, note.text, now, dest.name);
      if (!state.flags.firstTravel) {
        state.flags.firstTravel = true;
      }
    }
    state.travel.active = null;
    return {
      ok: true,
      destinationId: dest.id,
      destinationName: dest.name,
      qi: qiGain,
      herbs: herbsGain,
      note: note,
      isNew: isNew,
      discovered: state.travel.discovered[dest.id],
      totalNotes: dest.notes.length
    };
  }

  /* ---------- 灵石、聚灵阵、宗门任务与山外机缘 ---------- */
  function addStones(state, amount) {
    amount = Math.max(0, Math.floor(Number(amount) || 0));
    if (!amount) return 0;
    state.stones = Math.min(MAX_NUMBER, (state.stones || 0) + amount);
    return amount;
  }

  function addQiAmount(state, amount) {
    amount = Math.max(0, Math.floor(Number(amount) || 0));
    if (!amount) return 0;
    state.qi = Math.min(MAX_NUMBER, state.qi + amount);
    state.totalQi = Math.min(MAX_NUMBER, state.totalQi + amount);
    return amount;
  }

  function addCultivationAmount(state, amount) {
    amount = Math.max(0, Number(amount) || 0);
    if (!amount) return 0;
    var req = getRequirement(state);
    var room = isFinite(req) ? Math.max(0, req - state.cultivation) : amount;
    var gained = Math.min(room, amount);
    state.cultivation = Math.min(MAX_NUMBER, state.cultivation + gained);
    state.totalCultivation = Math.min(MAX_NUMBER, state.totalCultivation + gained);
    return gained;
  }

  function getFormationStatus(state) {
    var level = clamp(int(state.formation && state.formation.level, 0, 0, FORMATION_MAX_LEVEL), 0, FORMATION_MAX_LEVEL);
    return {
      level: level,
      maxLevel: FORMATION_MAX_LEVEL,
      current: level > 0 ? FORMATION_TIERS[level - 1] : null,
      next: level < FORMATION_MAX_LEVEL ? FORMATION_TIERS[level] : null,
      bonus: level * FORMATION_BONUS_PER_TIER,
      maxed: level >= FORMATION_MAX_LEVEL
    };
  }

  function buildFormation(state, method, now) {
    now = nowMs(now);
    sync(state, now);
    var info = getFormationStatus(state);
    if (info.maxed) return { ok: false, reason: "max" };
    if (method !== "self" && method !== "hire") return { ok: false, reason: "method" };
    var tier = info.next;
    var cost = method === "self" ? tier.ownCost : tier.hireCost;
    if (method === "self" && state.realm < tier.selfRealm) {
      return { ok: false, reason: "realm", needRealm: tier.selfRealm, cost: cost, tier: tier };
    }
    if (state.stones < cost) return { ok: false, reason: "stones", cost: cost, stones: state.stones, tier: tier };
    state.stones -= cost;
    state.formation.level = tier.level;
    var text = method === "self"
      ? "你按阵图亲自丈量方位、埋下灵石，费了半日功夫，阵成时庐中灵气为之一清。"
      : "你备好灵石，请了青岚宗的阵师上门。阵师绕庐三匝，拂尘一引，阵纹自行亮起，又交代了几句温养之法。";
    addJournal(state, "formation", "布阵 · " + tier.name, text + tier.flavor, now, "洞府阵法");
    return {
      ok: true, method: method, tier: tier, level: tier.level, name: tier.name,
      cost: cost, bonus: tier.bonus, speed: getCultivationSpeed(state)
    };
  }

  function getSectRank(state) {
    var earned = state.sect ? state.sect.earnedContribution || 0 : 0;
    var titles = state.sect ? state.sect.clears || 0 : 0;
    var index = 0;
    for (var i = 0; i < SECT_RANKS.length; i++) {
      if (earned >= SECT_RANKS[i].minContribution && titles >= SECT_RANKS[i].minTitles) index = i;
    }
    var current = SECT_RANKS[index];
    var next = SECT_RANKS[index + 1] || null;
    return {
      index: index, id: current.id, name: current.name, short: current.short, desc: current.desc,
      contribution: state.sect ? state.sect.contribution : 0,
      earnedContribution: earned, titles: titles, title: getPlayerTitle(state),
      next: next,
      needContribution: next ? Math.max(0, next.minContribution - earned) : 0,
      needTitles: next ? Math.max(0, next.minTitles - titles) : 0
    };
  }

  function grantContribution(state, amount) {
    amount = Math.max(0, Math.floor(Number(amount) || 0));
    if (!amount) return 0;
    state.sect.contribution = Math.min(MAX_NUMBER, state.sect.contribution + amount);
    state.sect.earnedContribution = Math.min(MAX_NUMBER, state.sect.earnedContribution + amount);
    return amount;
  }

  function advanceTasks(state, type, count) {
    if (!state.sect || !state.sect.tasks) return [];
    count = count === undefined ? 1 : Math.max(1, Math.floor(Number(count) || 1));
    var newlyReady = [];
    SECT_TASKS.forEach(function (task) {
      if (task.type !== type) return;
      var t = state.sect.tasks[task.id];
      if (!t || !t.active || t.progress >= task.target) return;
      t.progress = Math.min(task.target, t.progress + count);
      if (t.progress >= task.target) newlyReady.push(task);
    });
    return newlyReady;
  }

  function acceptTask(state, id) {
    var task = SECT_TASK_BY_ID[id];
    if (!task) return { ok: false, reason: "unknown" };
    if (!state.sect.tasks[id]) state.sect.tasks[id] = { active: false, progress: 0 };
    var t = state.sect.tasks[id];
    if (t.active) return { ok: false, reason: "active", task: task };
    t.active = true;
    t.progress = 0;
    return { ok: true, task: task, progress: 0 };
  }

  function claimTask(state, id, now) {
    now = nowMs(now);
    var task = SECT_TASK_BY_ID[id];
    if (!task) return { ok: false, reason: "unknown" };
    var t = state.sect.tasks[id];
    if (!t || !t.active) return { ok: false, reason: "inactive", task: task };
    if (t.progress < task.target) return { ok: false, reason: "incomplete", task: task, progress: t.progress };
    var rankBefore = getSectRank(state).index;
    var contribution = grantContribution(state, task.reward.contribution || 0);
    var stones = addStones(state, task.reward.stones || 0);
    t.active = false;
    t.progress = 0;
    state.sect.tasksCompleted += 1;
    addJournal(state, "task", "交差 · " + task.name, "你把「" + task.name + "」的差事办妥，执事在名册上记下一笔：" +
      "贡献 +" + contribution + (stones ? "，灵石 +" + stones : "") + "。", now, "宗门任务");
    var rankAfter = getSectRank(state);
    return {
      ok: true, task: task, taskId: task.id, name: task.name,
      contribution: contribution, stones: stones,
      rankBefore: rankBefore, rank: rankAfter, rankUp: rankAfter.index > rankBefore ? rankAfter : null
    };
  }

  function exchangeTreasure(state, treasureId, now) {
    now = nowMs(now);
    var item = TREASURE_BY_ID[treasureId];
    var cost = TREASURE_BY_CONTRIBUTION[treasureId];
    if (!item || !cost) return { ok: false, reason: "unknown" };
    if (state.treasures.owned.indexOf(treasureId) >= 0) return { ok: false, reason: "owned", item: item };
    if (state.sect.contribution < cost) {
      return { ok: false, reason: "contribution", cost: cost, contribution: state.sect.contribution, item: item };
    }
    state.sect.contribution -= cost;
    var granted = grantTreasure(state, treasureId);
    addJournal(state, "exchange", "兑换 · " + item.name,
      "以宗门贡献 " + cost + " 点，从贡献阁换得「" + item.name + "」。" + item.flavor, now, "宗门贡献阁");
    return {
      ok: true, id: treasureId, item: item, name: item.name, cost: cost,
      contribution: state.sect.contribution, granted: granted
    };
  }

  function getForgeInfo(state, recipeId) {
    var recipe = FORGE_BY_ID[recipeId];
    if (!recipe) return null;
    var item = TREASURE_BY_ID[recipe.treasureId];
    if (!item) return null;
    var owned = state.treasures.owned.indexOf(recipe.treasureId) >= 0;
    var unlocked = state.realm >= recipe.unlockStage;
    var enoughStones = state.stones >= recipe.stones;
    var enoughHerbs = state.herbs >= recipe.herbs;
    return {
      id: recipe.id,
      recipe: recipe,
      item: item,
      name: item.name,
      owned: owned,
      unlocked: unlocked,
      unlockStage: recipe.unlockStage,
      enoughStones: enoughStones,
      enoughHerbs: enoughHerbs,
      canForge: !owned && unlocked && enoughStones && enoughHerbs
    };
  }

  // 炼器：消耗灵石与青元草，把一件专属法器/宝物加入已得宝物（空佩位会自动装备）。
  function forgeArtifact(state, recipeId, now) {
    now = nowMs(now);
    sync(state, now);
    var info = getForgeInfo(state, recipeId);
    if (!info) return { ok: false, reason: "unknown" };
    var recipe = info.recipe;
    if (info.owned) return { ok: false, reason: "owned", name: info.name, item: info.item };
    if (!info.unlocked) {
      return { ok: false, reason: "locked", unlockStage: info.unlockStage, name: info.name, item: info.item };
    }
    if (!info.enoughStones) {
      return { ok: false, reason: "stones", cost: recipe.stones, have: state.stones, name: info.name, item: info.item };
    }
    if (!info.enoughHerbs) {
      return { ok: false, reason: "herbs", cost: recipe.herbs, have: state.herbs, name: info.name, item: info.item };
    }
    state.stones -= recipe.stones;
    state.herbs -= recipe.herbs;
    var granted = grantTreasure(state, recipe.treasureId);
    addJournal(state, "forge", "炼器 · " + info.name,
      "以灵石 " + recipe.stones + "、青元草 " + recipe.herbs + " 入炉，火候三转，终成「" + info.name + "」。" + info.item.flavor,
      now, "洞府 · 炼器");
    return {
      ok: true, id: recipe.id, treasureId: recipe.treasureId, item: info.item, name: info.name,
      cost: { stones: recipe.stones, herbs: recipe.herbs },
      stones: state.stones, herbs: state.herbs, granted: granted
    };
  }

  function applyFortune(state, mapId, fortuneId, now) {
    now = nowMs(now);
    var map = MAP_BY_ID[mapId];
    var fortune = FORTUNE_BY_ID[fortuneId];
    if (!map || !fortune) return { ok: false, reason: "unknown" };
    var locIndex = map.index || 0;
    var reward = {};
    var newTreasures = [];
    var effects = getEffects(state);
    var req = getRequirement(state);
    if (fortune.kind === "cultivation") {
      var want = isFinite(req) ? Math.max(1, Math.round(req * 0.12)) : 100;
      reward.cultivation = addCultivationAmount(state, want);
      reward.qi = addQiAmount(state, Math.round(effects.qiPerSec * 120));
    } else if (fortune.kind === "stones") {
      reward.stones = addStones(state, Math.max(1, Math.round(SEEK_STONES[map.id] * 2.5)));
    } else if (fortune.kind === "qi_herbs") {
      reward.qi = addQiAmount(state, Math.max(1, Math.round(effects.qiPerSec * 240)));
      reward.herbs = 1 + Math.floor(locIndex / 2);
      state.herbs = Math.min(MAX_NUMBER, state.herbs + reward.herbs);
    } else if (fortune.kind === "treasure") {
      var unowned = COMMON_TREASURE_IDS.filter(function (id) { return state.treasures.owned.indexOf(id) < 0; });
      if (unowned.length) {
        var frng = makeRng(hashString("fortune-treasure:" + map.id + ":" + state.adventure.fortunes + ":" + now));
        var granted = grantTreasure(state, unowned[Math.floor(frng() * unowned.length)]);
        if (granted.ok && granted.newly) newTreasures.push(granted.treasure);
      } else {
        reward.stones = addStones(state, Math.max(1, Math.round(SEEK_STONES[map.id] * 1.8)));
      }
    } else if (fortune.kind === "attr") {
      reward.attrPoints = grantAttrPoints(state, 1);
    } else if (fortune.kind === "contribution") {
      reward.contribution = grantContribution(state, 8 + locIndex * 4);
    }
    state.adventure.fortunes += 1;
    addJournal(state, "fortune", "机缘 · " + fortune.title, fortune.text, now, "山外机缘");
    return {
      ok: true, id: fortune.id, title: fortune.title, text: fortune.text, kind: fortune.kind,
      reward: reward, newTreasures: newTreasures
    };
  }

  function rollFortune(state, mapId, source, seed, now) {
    var chance = FORTUNE_CHANCE[source] || 0;
    var rng = makeRng(seed);
    if (rng() >= chance) return null;
    var totalWeight = 0;
    FORTUNES.forEach(function (fortune) { totalWeight += fortune.weight; });
    var roll = rng() * totalWeight;
    var chosen = FORTUNES[FORTUNES.length - 1];
    for (var i = 0; i < FORTUNES.length; i++) {
      roll -= FORTUNES[i].weight;
      if (roll < 0) { chosen = FORTUNES[i]; break; }
    }
    var applied = applyFortune(state, mapId, chosen.id, now);
    if (applied.ok) {
      applied.chance = chance;
      applied.source = source;
    }
    return applied;
  }

  function trainAtLocation(state, mapId, now) {
    now = nowMs(now);
    sync(state, now);
    var status = getMapStatus(state, mapId);
    if (!status) return { ok: false, reason: "unknown" };
    if (status.lockedReason) {
      return { ok: false, reason: status.lockedReason, unlockStage: status.map.unlockStage };
    }
    if (now < state.adventure.trainReadyAt) {
      return { ok: false, reason: "cooldown", readyAt: state.adventure.trainReadyAt, remainingMs: state.adventure.trainReadyAt - now };
    }
    var map = status.map;
    state.adventure.trainings += 1;
    state.adventure.trainReadyAt = now + TRAIN_COOLDOWN_SECONDS * 1000;
    var effects = getEffects(state);
    var locationMult = 1 + (map.index || 0) * 0.12;
    var cultivation = addCultivationAmount(state, Math.round(effects.cultivationPerSec * TRAIN_WORTH_SECONDS * locationMult));
    var qi = addQiAmount(state, Math.round(effects.qiPerSec * TRAIN_QI_SECONDS));
    var fortune = rollFortune(state, map.id, "train",
      hashString("fortune:train:" + map.id + ":" + state.adventure.trainings + ":" + now), now);
    var tasksReady = advanceTasks(state, "train", 1);
    return {
      ok: true, mode: "train", map: map, mapId: map.id, mapName: map.name, mapSubtitle: map.subtitle,
      cultivation: cultivation, qi: qi, locationMult: locationMult, fortune: fortune,
      tasksReady: tasksReady, cooldownUntil: state.adventure.trainReadyAt,
      cooldownSeconds: TRAIN_COOLDOWN_SECONDS
    };
  }

  function seekAtLocation(state, mapId, now) {
    now = nowMs(now);
    sync(state, now);
    var status = getMapStatus(state, mapId);
    if (!status) return { ok: false, reason: "unknown" };
    if (status.lockedReason) {
      return { ok: false, reason: status.lockedReason, unlockStage: status.map.unlockStage };
    }
    if (now < state.adventure.seekReadyAt) {
      return { ok: false, reason: "cooldown", readyAt: state.adventure.seekReadyAt, remainingMs: state.adventure.seekReadyAt - now };
    }
    var map = status.map;
    state.adventure.seeks += 1;
    state.adventure.seekReadyAt = now + SEEK_COOLDOWN_SECONDS * 1000;
    var effects = getEffects(state);
    var rng = makeRng(hashString("seek:" + map.id + ":" + state.adventure.seeks + ":" + now));
    var stones = addStones(state, Math.max(1, Math.round(SEEK_STONES[map.id] * (0.65 + rng() * 0.9))));
    var qi = 0;
    var herbs = 0;
    var newTreasures = [];
    var bonusRoll = rng();
    if (bonusRoll < 0.10) {
      var unowned = COMMON_TREASURE_IDS.filter(function (id) { return state.treasures.owned.indexOf(id) < 0; });
      if (unowned.length) {
        var granted = grantTreasure(state, unowned[Math.floor(rng() * unowned.length)]);
        if (granted.ok && granted.newly) newTreasures.push(granted.treasure);
      } else {
        herbs = 1 + Math.floor((map.index || 0) / 2);
        state.herbs = Math.min(MAX_NUMBER, state.herbs + herbs);
      }
    } else if (bonusRoll < 0.32) {
      herbs = 1 + Math.floor((map.index || 0) / 2) + (rng() < 0.4 ? 1 : 0);
      state.herbs = Math.min(MAX_NUMBER, state.herbs + herbs);
    } else if (bonusRoll < 0.50) {
      qi = addQiAmount(state, Math.max(1, Math.round(effects.qiPerSec * 60 * (1 + (map.index || 0) * 0.5))));
    }
    var fortune = rollFortune(state, map.id, "seek",
      hashString("fortune:seek:" + map.id + ":" + state.adventure.seeks + ":" + now), now);
    var tasksReady = advanceTasks(state, "seek", 1);
    return {
      ok: true, mode: "seek", map: map, mapId: map.id, mapName: map.name, mapSubtitle: map.subtitle,
      stones: stones, qi: qi, herbs: herbs, newTreasures: newTreasures, fortune: fortune,
      tasksReady: tasksReady, cooldownUntil: state.adventure.seekReadyAt, cooldownSeconds: SEEK_COOLDOWN_SECONDS
    };
  }

  /* ---------- 角色属性、词条与战斗 ---------- */
  function getCombatStats(state) {
    var trait = getTrait(state);
    var bonus = trait && trait.bonus ? trait.bonus : {};
    var attrs = {
      physique: state.attrs.physique + (bonus.physique || 0),
      spirit: state.attrs.spirit + (bonus.spirit || 0),
      sense: state.attrs.sense + (bonus.sense || 0),
      agility: state.attrs.agility + (bonus.agility || 0)
    };
    var treasure = getTreasureBonuses(state);
    var atkPct = (bonus.atkPct || 0) + treasure.atkPct;
    var hpPct = (bonus.hpPct || 0) + treasure.hpPct;
    return {
      attrs: attrs,
      maxHp: Math.round((90 + attrs.physique * 14 + state.realm * 22) * (1 + hpPct)),
      attack: Math.round((12 + attrs.spirit * 3 + state.realm * 7) * (1 + atkPct)),
      defense: Math.round(3 + attrs.physique * 0.8 + state.realm * 1.5 + treasure.defenseFlat),
      critChance: clamp(0.05 + attrs.sense * 0.006 + (bonus.critAdd || 0) + treasure.critAdd, 0, 0.5),
      critMult: 1.5 + (bonus.critDamageAdd || 0) + treasure.critDmgAdd,
      dodge: clamp(attrs.agility * 0.005 + (bonus.dodgeAdd || 0) + treasure.dodgeAdd, 0, 0.35),
      spellPct: treasure.spellPct,
      regenPct: treasure.regenPct,
      atkPct: atkPct,
      hpPct: hpPct,
      treasure: treasure,
      traitId: trait ? trait.id : null
    };
  }

  function confirmOrigin(state, traitId, allocations, now) {
    now = nowMs(now);
    if (!state.traits || state.traits.chosen) return { ok: false, reason: "chosen", trait: getTrait(state) };
    if (typeof traitId !== "string" || state.traits.offered.indexOf(traitId) < 0 || !TRAIT_BY_ID[traitId]) {
      return { ok: false, reason: "trait" };
    }
    var add = { physique: 0, spirit: 0, sense: 0, agility: 0 };
    var total = 0;
    if (allocations !== undefined && allocations !== null) {
      if (typeof allocations !== "object" || Array.isArray(allocations)) return { ok: false, reason: "allocation" };
      for (var i = 0; i < ATTR_KEYS.length; i++) {
        var key = ATTR_KEYS[i];
        if (allocations[key] === undefined) continue;
        var value = allocations[key];
        if (typeof value !== "number" || !isFinite(value) || Math.floor(value) !== value || value < 0) {
          return { ok: false, reason: "allocation" };
        }
        add[key] = value;
        total += value;
      }
    }
    if (total > state.attrs.free) return { ok: false, reason: "points" };
    ATTR_KEYS.forEach(function (key) { state.attrs[key] += add[key]; });
    state.attrs.free -= total;
    state.traits.id = traitId;
    state.traits.chosen = true;
    var trait = TRAIT_BY_ID[traitId];
    addJournal(state, "origin", "择缘 · " + trait.name, trait.flavor, now, "初入山门");
    return { ok: true, trait: trait, allocated: add, remaining: state.attrs.free };
  }

  function allocateAttr(state, attr, count) {
    if (!ATTRS[attr]) return { ok: false, reason: "attr" };
    if (!state.traits || !state.traits.chosen) return { ok: false, reason: "origin" };
    count = count === undefined ? 1 : count;
    if (typeof count !== "number" || !isFinite(count) || Math.floor(count) !== count || count < 1) {
      return { ok: false, reason: "count" };
    }
    if (state.attrs.free < count) return { ok: false, reason: "points" };
    state.attrs[attr] += count;
    state.attrs.free -= count;
    return { ok: true, attr: attr, value: state.attrs[attr], remaining: state.attrs.free };
  }

  // v1.4 历练地图：只需修为达到地图开启境界即可前往，没有前后卷、三战或守关者门槛。
  function getMapStatus(state, mapId) {
    var map = MAP_BY_ID[mapId];
    if (!map) return null;
    var unlocked = state.realm >= map.unlockStage;
    var lockedReason = unlocked ? null : "realm";
    var gifted = !!(state.adventure.gifted && state.adventure.gifted[map.id]);
    return {
      map: map,
      unlocked: unlocked,
      lockedReason: lockedReason,
      gifted: gifted,
      canHunt: unlocked,
      canTrain: unlocked,
      canSeek: unlocked,
      monsterCount: map.monsters.length,
      monsterLevelRange: map.monsterLevelRange
    };
  }

  function getSectStatus(state, tierId) {
    var tier = SECT_BY_ID[tierId];
    if (!tier) return null;
    var total = tier.opponents.length;
    var progress = clamp(int(state.sect.progress[tierId], 0, 0, total), 0, total);
    var prev = tier.requires ? SECT_BY_ID[tier.requires] : null;
    var prevComplete = !prev || state.sect.progress[prev.id] >= prev.opponents.length;
    var unlocked = state.realm >= tier.unlockStage;
    var lockedReason = !unlocked ? "realm" : (!prevComplete ? "previous" : null);
    var completed = progress >= total;
    return {
      tier: tier,
      progress: progress,
      total: total,
      unlocked: unlocked,
      prevComplete: prevComplete,
      lockedReason: lockedReason,
      completed: completed,
      canChallenge: !lockedReason && !completed,
      currentOpponent: completed ? null : tier.opponents[progress]
    };
  }

  function enemyView(encounter) {
    return {
      name: encounter.name,
      title: encounter.title,
      level: encounter.level || 0,
      hp: encounter.hp,
      attack: encounter.attack,
      defense: encounter.defense,
      dodge: encounter.dodge || 0
    };
  }

  // 地图随机遇怪池：本图全部妖兽（四种），每次探索等概率随机一种。
  // 妖兽等级在 [地图等级, 地图等级 + 2] 内，由地图本身决定，不随玩家等级缩放。
  function getWildPool(map) {
    return map && Array.isArray(map.monsters) ? map.monsters : [];
  }

  function getSectEncounter(state, tierId) {
    var status = getSectStatus(state, tierId);
    if (!status) return { ok: false, reason: "unknown" };
    if (status.completed) return { ok: false, reason: "done", status: status };
    if (status.lockedReason) {
      return { ok: false, reason: status.lockedReason, unlockStage: status.tier.unlockStage, status: status };
    }
    var opponent = status.currentOpponent;
    return {
      ok: true,
      mode: "sect",
      tier: status.tier,
      index: status.progress,
      total: status.total,
      encounter: opponent,
      enemy: enemyView(opponent),
      player: getCombatStats(state),
      arts: getEquippedArts(state),
      status: status
    };
  }

  // 回合制斗法。随机数由传入 seed 决定；第四参数为已运转的术法（可省略）。
  function resolveBattle(player, enemy, seed, arts) {
    var rng = makeRng(seed);
    var equipped = Array.isArray(arts) ? arts.filter(function (art) { return art && art.effect; }) : [];
    var php = player.maxHp;
    var ehp = enemy.hp;
    var rounds = [];
    var round = 0;
    var maxRounds = 60;
    var spellPct = player.spellPct || 0;
    var regenPct = player.regenPct || 0;
    var guardActive = false;
    var guardReduction = 0;
    var weakenTurns = 0;
    var weakenReduction = 0;
    function pushLine(actor, kind, damage, text) {
      rounds.push({ round: round, actor: actor, kind: kind, damage: damage, text: text, playerHp: php, enemyHp: ehp });
    }
    while (php > 0 && ehp > 0 && round < maxRounds) {
      round++;
      var strikeArt = null;
      var pierceArts = [];
      for (var ai = 0; ai < equipped.length; ai++) {
        var art = equipped[ai];
        var effect = art.effect;
        if (!effect || (round % effect.every) !== 0) continue;
        if (effect.kind === "strike") {
          if (!strikeArt || effect.mult > strikeArt.effect.mult) strikeArt = art;
        } else if (effect.kind === "pierce") {
          pierceArts.push(art);
        } else if (effect.kind === "guard") {
          guardActive = true;
          guardReduction = Math.max(guardReduction, effect.reduction || 0);
          pushLine("player", "art", 0, "你运转「" + art.name + "」，一层灵甲覆在身上。");
        } else if (effect.kind === "weaken") {
          weakenTurns = Math.max(weakenTurns, effect.turns || 1);
          weakenReduction = Math.max(weakenReduction, effect.reduction || 0);
          pushLine("player", "art", 0, "你运转「" + art.name + "」，幻相重重，对手的攻势为之一缓。");
        } else if (effect.kind === "heal") {
          var healAmount = Math.min(player.maxHp - php, Math.round(player.maxHp * (effect.pct || 0) * (1 + spellPct)));
          if (healAmount > 0) {
            php += healAmount;
            pushLine("player", "heal", healAmount, "你运转「" + art.name + "」，回复 " + healAmount + " 点气血。");
          }
        }
      }
      var pCrit = rng() < player.critChance;
      var pDodged = rng() < (enemy.dodge || 0);
      if (pDodged) {
        pushLine("player", "dodge", 0, strikeArt
          ? "「" + enemy.name + "」侧身避开，「" + strikeArt.name + "」的剑光落空。"
          : "「" + enemy.name + "」侧身避开，你的这一击落空。");
      } else {
        var baseDamage = Math.max(1, player.attack - enemy.defense);
        var damage;
        if (strikeArt) {
          var mult = 1 + ((strikeArt.effect.mult || 1) - 1) * (1 + spellPct);
          damage = Math.max(1, Math.round(baseDamage * mult));
          if (pCrit) damage = Math.max(1, Math.round(damage * player.critMult));
          ehp = Math.max(0, ehp - damage);
          pushLine("player", pCrit ? "crit" : "art", damage,
            (pCrit ? "会心一击！" : "") + "你催动「" + strikeArt.name + "」，对「" + enemy.name + "」造成 " + damage + " 点伤害。");
        } else {
          damage = pCrit ? Math.round(baseDamage * player.critMult) : baseDamage;
          ehp = Math.max(0, ehp - damage);
          pushLine("player", pCrit ? "crit" : "hit", damage,
            (pCrit ? "会心一击！" : "") + "你出手，对「" + enemy.name + "」造成 " + damage + " 点伤害。");
        }
      }
      for (var pi = 0; pi < pierceArts.length && ehp > 0; pi++) {
        var pierceArt = pierceArts[pi];
        var pierceDamage = Math.max(1, Math.round(player.attack * (pierceArt.effect.mult || 0.5) * (1 + spellPct)));
        ehp = Math.max(0, ehp - pierceDamage);
        pushLine("player", "art", pierceDamage, "你并指引雷，「" + pierceArt.name + "」追加 " + pierceDamage + " 点真实伤害。");
      }
      if (ehp <= 0) break;
      var eDodged = rng() < player.dodge;
      if (eDodged) {
        pushLine("enemy", "dodge", 0, "你足下一点，避开了「" + enemy.name + "」的反击。");
      } else {
        var enemyDamage = Math.max(1, enemy.attack - player.defense);
        var reductions = "";
        if (guardActive) {
          enemyDamage = Math.max(1, Math.round(enemyDamage * (1 - guardReduction)));
          guardActive = false;
          reductions += "（玄龟灵甲卸去几分力道）";
        }
        if (weakenTurns > 0) {
          enemyDamage = Math.max(1, Math.round(enemyDamage * (1 - weakenReduction)));
          weakenTurns -= 1;
          reductions += "（幻相扰敌，威势减弱）";
        }
        php = Math.max(0, php - enemyDamage);
        pushLine("enemy", "hit", enemyDamage, "「" + enemy.name + "」反击，对你造成 " + enemyDamage + " 点伤害。" + reductions);
      }
      if (php <= 0) break;
      if (regenPct > 0) {
        var regen = Math.min(player.maxHp - php, Math.max(1, Math.round(player.maxHp * regenPct)));
        if (regen > 0) {
          php += regen;
          pushLine("player", "heal", regen, "灵蕴流转，你回复 " + regen + " 点气血。");
        }
      }
    }
    var win = ehp <= 0 && php > 0;
    return {
      win: win,
      timedOut: round >= maxRounds && ehp > 0 && php > 0,
      rounds: rounds,
      roundCount: round,
      playerHp: php,
      playerMaxHp: player.maxHp,
      enemyHp: ehp,
      enemyMaxHp: enemy.hp
    };
  }

  function applyBattleReward(state, reward) {
    var applied = { qi: 0, herbs: 0, attrPoints: 0, stones: 0 };
    if (!reward) return applied;
    if (reward.qi > 0) {
      applied.qi = reward.qi;
      state.qi = Math.min(MAX_NUMBER, state.qi + applied.qi);
      state.totalQi = Math.min(MAX_NUMBER, state.totalQi + applied.qi);
    }
    if (reward.herbs > 0) {
      applied.herbs = reward.herbs;
      state.herbs = Math.min(MAX_NUMBER, state.herbs + applied.herbs);
    }
    if (reward.attrPoints > 0) {
      applied.attrPoints = grantAttrPoints(state, reward.attrPoints);
    }
    if (reward.stones > 0) {
      applied.stones = addStones(state, reward.stones);
    }
    return applied;
  }

  // 普通除祟胜利后的随机宝物掉落；连续 4 次未掉，第 5 次必得一件尚未拥有的凡品宝物。
  function maybeDropCommonTreasure(state, seed) {
    if (!state.treasures || !Array.isArray(state.treasures.owned)) return null;
    var unowned = COMMON_TREASURE_IDS.filter(function (id) { return state.treasures.owned.indexOf(id) < 0; });
    if (!unowned.length) {
      state.treasures.dropPity = 0;
      return null;
    }
    var rng = makeRng(seed);
    var guaranteed = state.treasures.dropPity >= 4;
    if (!guaranteed && rng() >= 0.22) {
      state.treasures.dropPity += 1;
      return null;
    }
    var granted = grantTreasure(state, unowned[Math.floor(rng() * unowned.length)]);
    state.treasures.dropPity = 0;
    return granted;
  }

  // 随机遇怪：从所选地图的妖兽池中随机一种；地图等级决定妖兽等级范围，而非副本进度。
  function exploreAdventure(state, mapId, now) {
    now = nowMs(now);
    sync(state, now);
    var status = getMapStatus(state, mapId);
    if (!status) return { ok: false, reason: "unknown" };
    if (status.lockedReason) {
      return { ok: false, reason: status.lockedReason, unlockStage: status.map.unlockStage };
    }
    var map = status.map;
    state.adventure.explorations += 1;
    var pool = getWildPool(map);
    var rollRng = makeRng(hashString("explore:" + map.id + ":" + state.adventure.explorations + ":" + now));
    var encounter = pool[Math.floor(rollRng() * pool.length)];
    return {
      ok: true, mode: "adventure", map: map, mapId: map.id, mapName: map.name, mapLevel: map.level,
      monsterLevelRange: map.monsterLevelRange, gifted: status.gifted,
      encounter: encounter, enemy: enemyView(encounter),
      player: getCombatStats(state), arts: getEquippedArts(state),
      explorations: state.adventure.explorations
    };
  }

  function fleeAdventure(state, mapId, now) {
    now = nowMs(now);
    var map = MAP_BY_ID[mapId];
    if (!map) return { ok: false, reason: "unknown" };
    sync(state, now);
    state.adventure.flees += 1;
    return { ok: true, map: map, mapId: map.id, mapName: map.name, flees: state.adventure.flees };
  }

  function fightAdventureEncounter(state, mapId, encounterName, now) {
    now = nowMs(now);
    sync(state, now);
    var status = getMapStatus(state, mapId);
    if (!status) return { ok: false, reason: "unknown" };
    if (status.lockedReason) {
      return { ok: false, reason: status.lockedReason, unlockStage: status.map.unlockStage };
    }
    var map = status.map;
    var allowed = getWildPool(map);
    var encounter = null;
    for (var i = 0; i < allowed.length; i++) {
      if (allowed[i].name === encounterName) { encounter = allowed[i]; break; }
    }
    if (!encounter) return { ok: false, reason: "encounter" };
    var firstHunt = !status.gifted;
    var player = getCombatStats(state);
    var arts = getEquippedArts(state);
    var combat = resolveBattle(player, encounter, hashString("adventure:" + map.id + ":" + encounter.name), arts);
    state.adventure.attempts += 1;
    var result = Object.assign({
      ok: true, mode: "adventure",
      map: map, mapId: map.id, mapName: map.name, mapLevel: map.level,
      target: encounter, player: player, enemy: enemyView(encounter), arts: arts,
      firstHunt: false, gift: null, huntLoot: null, fortune: null,
      tasksReady: [], newArts: [], newTreasures: [],
      endingText: encounter.victory
    }, combat);
    if (combat.win) {
      state.adventure.wins += 1;
      var loot = HUNT_LOOT[map.id] || { stones: 0, qi: 0 };
      result.huntLoot = {
        stones: addStones(state, loot.stones || 0),
        qi: addQiAmount(state, loot.qi || 0)
      };
      // 每张地图第一次狩猎获胜即领「初猎馈赠」（属性点、灵气、灵草、灵石、术法与宝物）。
      // 这不是副本通关：没有进度条、没有三战、没有守关者，之后仍可无限随机遇怪。
      if (firstHunt) {
        state.adventure.gifted[map.id] = true;
        result.firstHunt = true;
        result.gift = applyBattleReward(state, map.reward);
        result.endingText = encounter.victory + " " + map.giftText;
        result.newArts = syncLearnedArts(state, now, true);
        var treasureId = TREASURE_BY_MAP[map.id];
        if (treasureId) {
          var granted = grantTreasure(state, treasureId);
          if (granted.newly) result.newTreasures.push(granted.treasure);
        }
        addJournal(state, "adventure", "初猎 · " + map.name, map.giftText, now, "山外初猎");
      }
      result.fortune = rollFortune(state, map.id, "hunt",
        hashString("fortune:hunt:" + map.id + ":" + encounter.name + ":" + state.adventure.attempts), now);
      if (result.fortune && result.fortune.newTreasures && result.fortune.newTreasures.length) {
        result.fortune.newTreasures.forEach(function (item) { result.newTreasures.push(item); });
      }
      var dropped = maybeDropCommonTreasure(state, hashString("drop:" + map.id + ":" + encounter.name + ":" + state.adventure.attempts));
      if (dropped && dropped.newly) result.newTreasures.push(dropped.treasure);
      result.tasksReady = advanceTasks(state, "hunt", 1);
    }
    result.lost = !combat.win;
    result.playerHp = combat.playerHp;
    result.enemyHp = combat.enemyHp;
    return result;
  }

  // 自动化/测试用便捷入口：随机探寻一次并立刻迎战，不处理逃跑。
  function challengeAdventure(state, mapId, now) {
    var explored = exploreAdventure(state, mapId, now);
    if (!explored.ok) return explored;
    var fought = fightAdventureEncounter(state, mapId, explored.encounter.name, now);
    if (fought.ok) {
      fought.explored = { mapId: explored.mapId, enemyName: explored.encounter.name, enemyLevel: explored.encounter.level };
    }
    return fought;
  }

  function challengeSect(state, tierId, now) {
    now = nowMs(now);
    sync(state, now);
    var status = getSectStatus(state, tierId);
    if (!status) return { ok: false, reason: "unknown" };
    if (status.completed) return { ok: false, reason: "done" };
    if (status.lockedReason) {
      return { ok: false, reason: status.lockedReason, unlockStage: status.tier.unlockStage, requires: status.tier.requires };
    }
    var tier = status.tier;
    var index = status.progress;
    var opponent = tier.opponents[index];
    var player = getCombatStats(state);
    var arts = getEquippedArts(state);
    var combat = resolveBattle(player, opponent, hashString("sect:" + tier.id + ":" + index), arts);
    state.sect.attempts += 1;
    var result = Object.assign({
      ok: true,
      mode: "sect",
      tier: tier,
      tierId: tier.id,
      tierName: tier.name,
      index: index,
      total: tier.opponents.length,
      target: opponent,
      player: player,
      enemy: enemyView(opponent),
      arts: arts,
      tierComplete: false,
      reward: null,
      newTreasures: [],
      contributionEarned: 0,
      titleContribution: 0,
      tasksReady: [],
      endingText: opponent.victory,
      progress: state.sect.progress[tier.id]
    }, combat);
    if (combat.win) {
      state.sect.wins += 1;
      result.contributionEarned = grantContribution(state, SECT_BATTLE_CONTRIBUTION);
      state.sect.progress[tier.id] = index + 1;
      result.progress = index + 1;
      if (index === tier.opponents.length - 1) {
        state.sect.clears += 1;
        result.tierComplete = true;
        result.reward = applyBattleReward(state, tier.reward);
        result.titleContribution = grantContribution(state, SECT_TITLE_CONTRIBUTION[tier.index] || 0);
        result.endingText = tier.outro;
        result.newTitle = tier.title;
        var treasureId = TREASURE_BY_SECT[tier.id];
        if (treasureId) {
          var granted = grantTreasure(state, treasureId);
          if (granted.newly) result.newTreasures.push(granted.treasure);
        }
        addJournal(state, "sect", "夺魁 · " + tier.title, tier.outro, now, "宗门大比");
      }
      result.tasksReady = advanceTasks(state, "spar", 1);
    }
    result.lost = !combat.win;
    result.playerHp = combat.playerHp;
    result.enemyHp = combat.enemyHp;
    return result;
  }

  function dismissGuide(state) {
    state.flags.guideDismissed = true;
  }

  function getStats(state) {
    return {
      day: Math.floor(Math.max(0, (state.lastTick - state.createdAt) / 86400000)) + 1,
      taps: state.taps,
      breakthroughs: state.breakthroughs,
      trips: state.travel.trips,
      pillsTaken: state.pills.qi + state.pills.insight,
      harvests: state.garden.harvests,
      herbs: state.herbs,
      mapsGifted: MAPS.filter(function (map) { return state.adventure.gifted[map.id] === true; }).length,
      sectClears: state.sect.clears,
      adventureWins: state.adventure.wins,
      sectWins: state.sect.wins,
      attrFree: state.attrs.free,
      explorations: state.adventure.explorations,
      flees: state.adventure.flees,
      trainings: state.adventure.trainings,
      seeks: state.adventure.seeks,
      fortunes: state.adventure.fortunes,
      artsLearned: state.arts.learned.length,
      treasuresOwned: state.treasures.owned.length,
      equippedArts: state.arts.equipped.length,
      stones: state.stones,
      formationLevel: state.formation.level,
      formationBonus: getFormationBonus(state),
      cultivationSpeed: getCultivationSpeed(state),
      contribution: state.sect.contribution,
      earnedContribution: state.sect.earnedContribution,
      sectRank: getSectRank(state).name,
      sectRankShort: getSectRank(state).short,
      tasksCompleted: state.sect.tasksCompleted
    };
  }

  var Game = {
    createState: createState,
    load: normalize,
    normalize: normalize,
    addJournal: addJournal,
    getRealm: getRealm,
    getNextRealm: getNextRealm,
    getRequirement: getRequirement,
    getUpgradeCost: getUpgradeCost,
    getUpgradeInfo: getUpgradeInfo,
    getTechniqueSpeedBonus: getTechniqueSpeedBonus,
    getCultivationSpeed: getCultivationSpeed,
    getCultivationBreakdown: getCultivationBreakdown,
    getFormationStatus: getFormationStatus,
    buildFormation: buildFormation,
    getFormationBonus: getFormationBonus,
    getTreasureBonuses: getTreasureBonuses,
    getGardenStats: getGardenStats,
    getPillCost: getPillCost,
    getEffects: getEffects,
    getBreakPill: getBreakPill,
    getBreakthroughStatus: getBreakthroughStatus,
    getTravelState: getTravelState,
    getStats: getStats,
    getPlayerTitle: getPlayerTitle,
    rollTraitOffers: rollTraitOffers,
    getTrait: getTrait,
    getCombatStats: getCombatStats,
    confirmOrigin: confirmOrigin,
    allocateAttr: allocateAttr,
    attrPointsForBreakthrough: attrPointsForBreakthrough,
    attrPointsByRealm: attrPointsByRealm,
    getMapStatus: getMapStatus,
    getAdventureStatus: getMapStatus,
    getSectStatus: getSectStatus,
    getMapPool: getWildPool,
    getWildPool: getWildPool,
    trainAtLocation: trainAtLocation,
    seekAtLocation: seekAtLocation,
    applyFortune: applyFortune,
    rollFortune: rollFortune,
    getSectRank: getSectRank,
    acceptTask: acceptTask,
    claimTask: claimTask,
    advanceTasks: advanceTasks,
    exchangeTreasure: exchangeTreasure,
    getForgeInfo: getForgeInfo,
    forgeArtifact: forgeArtifact,
    grantContribution: grantContribution,
    exploreAdventure: exploreAdventure,
    fightAdventureEncounter: fightAdventureEncounter,
    fleeAdventure: fleeAdventure,
    getSectEncounter: getSectEncounter,
    resolveBattle: resolveBattle,
    syncLearnedArts: syncLearnedArts,
    getEquippedArts: getEquippedArts,
    toggleArt: toggleArt,
    grantTreasure: grantTreasure,
    toggleTreasure: toggleTreasure,
    challengeAdventure: challengeAdventure,
    challengeSect: challengeSect,
    sync: sync,
    tap: tap,
    buyUpgrade: buyUpgrade,
    buyGardenUpgrade: buyGardenUpgrade,
    harvestGarden: harvestGarden,
    plantGarden: plantGarden,
    tendGarden: tendGarden,
    craftPill: craftPill,
    craftBreakPill: craftBreakPill,
    breakthrough: breakthrough,
    startTravel: startTravel,
    claimTravel: claimTravel,
    stopCultivation: stopCultivation,
    resumeCultivation: resumeCultivation,
    dismissGuide: dismissGuide
  };

  // 成功做了一件「修炼外的事」后自动停功。失败的尝试（材料不足、冷却中等）不会停功。
  [
    "startTravel", "claimTravel",
    "exploreAdventure", "trainAtLocation", "seekAtLocation", "fleeAdventure",
    "fightAdventureEncounter", "challengeAdventure", "challengeSect",
    "acceptTask", "claimTask", "exchangeTreasure",
    "plantGarden", "harvestGarden", "tendGarden", "buyGardenUpgrade",
    "craftPill", "craftBreakPill", "buildFormation", "forgeArtifact"
  ].forEach(function (name) {
    var original = Game[name];
    if (typeof original !== "function") return;
    Game[name] = function (state) {
      var result = original.apply(null, arguments);
      if (result && result.ok && state && state.cultivating !== undefined) {
        state.cultivating = false;
      }
      return result;
    };
  });

  return {
    VERSION: VERSION,
    REALMS: REALMS,
    UPGRADES: UPGRADES,
    UPGRADE_KEYS: UPGRADE_KEYS,
    FORMATION_TIERS: FORMATION_TIERS,
    FORMATION_MAX_LEVEL: FORMATION_MAX_LEVEL,
    FORMATION_BONUS_PER_TIER: FORMATION_BONUS_PER_TIER,
    CULTIVATION_SPEED_BASE: CULTIVATION_SPEED_BASE,
    TRAIN_COOLDOWN_SECONDS: TRAIN_COOLDOWN_SECONDS,
    SEEK_COOLDOWN_SECONDS: SEEK_COOLDOWN_SECONDS,
    TRAIN_WORTH_SECONDS: TRAIN_WORTH_SECONDS,
    TRAIN_QI_SECONDS: TRAIN_QI_SECONDS,
    OFFLINE_BASE_CAP_SECONDS: OFFLINE_BASE_CAP_SECONDS,
    OFFLINE_BASE_EFFICIENCY: OFFLINE_BASE_EFFICIENCY,
    PILL_RECIPES: PILL_RECIPES,
    PILL_KEYS: PILL_KEYS,
    PILL_QI_BONUS: PILL_QI_BONUS,
    PILL_INSIGHT_BONUS: PILL_INSIGHT_BONUS,
    BREAKTHROUGH_UNLOCK_STAGE: BREAKTHROUGH_UNLOCK_STAGE,
    BREAK_PILL_ORDER: BREAK_PILL_ORDER,
    BREAK_PILLS: BREAK_PILLS,
    TRAVELS: TRAVELS,
    TRAITS: TRAITS,
    TRAIT_BY_ID: TRAIT_BY_ID,
    ATTRS: ATTRS,
    ATTR_KEYS: ATTR_KEYS,
    INITIAL_ATTR_POINTS: INITIAL_ATTR_POINTS,
    ADVENTURES: ADVENTURES,
    ADVENTURE_BY_ID: ADVENTURE_BY_ID,
    MAPS: MAPS,
    MAP_BY_ID: MAP_BY_ID,
    SECT_TIERS: SECT_TIERS,
    SECT_BY_ID: SECT_BY_ID,
    ARTS: ARTS,
    ART_BY_ID: ART_BY_ID,
    ART_SLOTS: ART_SLOTS,
    ART_BY_MAP: ART_BY_MAP,
    ART_BY_CHAPTER: ART_BY_CHAPTER,
    TREASURES: TREASURES,
    TREASURE_BY_ID: TREASURE_BY_ID,
    TREASURE_SLOT_KEYS: TREASURE_SLOT_KEYS,
    TREASURE_SLOTS: TREASURE_SLOTS,
    TREASURE_SLOT_LABELS: TREASURE_SLOT_LABELS,
    TREASURE_BY_MAP: TREASURE_BY_MAP,
    TREASURE_BY_CHAPTER: TREASURE_BY_CHAPTER,
    TREASURE_BY_SECT: TREASURE_BY_SECT,
    COMMON_TREASURE_IDS: COMMON_TREASURE_IDS,
    TREASURE_BY_CONTRIBUTION: TREASURE_BY_CONTRIBUTION,
    FORGE_RECIPES: FORGE_RECIPES,
    FORGE_BY_ID: FORGE_BY_ID,
    HUNT_LOOT: HUNT_LOOT,
    SEEK_STONES: SEEK_STONES,
    FORTUNE_CHANCE: FORTUNE_CHANCE,
    FORTUNES: FORTUNES,
    SECT_RANKS: SECT_RANKS,
    SECT_TASKS: SECT_TASKS,
    SECT_BATTLE_CONTRIBUTION: SECT_BATTLE_CONTRIBUTION,
    SECT_TITLE_CONTRIBUTION: SECT_TITLE_CONTRIBUTION,
    PLOT_COUNT: PLOT_COUNT,
    GARDEN_MAX_LEVEL: GARDEN_MAX_LEVEL,
    OFFLINE_MIN_SECONDS: OFFLINE_MIN_SECONDS,
    JOURNAL_LIMIT: JOURNAL_LIMIT,
    Game: Game
  };
});
