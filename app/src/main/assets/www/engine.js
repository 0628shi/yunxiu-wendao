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

  var VERSION = 2;
  var PLOT_COUNT = 3;
  var GARDEN_MAX_LEVEL = 12;
  var OFFLINE_MIN_SECONDS = 90;
  var TURTLE_MAX_LEVEL = 15;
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
      baseCost: 12, costGrowth: 1.58, unlockStage: 0, maxLevel: 0,
      flavor: "一呼一吸，引气归元。",
      effectLabel: "每次吐纳所得灵气"
    },
    array: {
      key: "array", order: 2, indexLabel: "贰", name: "聚灵阵",
      baseCost: 20, costGrowth: 1.66, unlockStage: 0, maxLevel: 0,
      flavor: "引山间地脉，令灵气自行周天。",
      effectLabel: "灵气自行汇聚"
    },
    marrow: {
      key: "marrow", order: 3, indexLabel: "叁", name: "洗髓经",
      baseCost: 72, costGrowth: 1.82, unlockStage: 1, maxLevel: 0,
      flavor: "涤荡经脉，令所悟更明。",
      effectLabel: "修为获取"
    },
    turtle: {
      key: "turtle", order: 4, indexLabel: "肆", name: "龟息术",
      baseCost: 160, costGrowth: 1.86, unlockStage: 2, maxLevel: TURTLE_MAX_LEVEL,
      flavor: "闭目藏息，虽离山亦可行功。",
      effectLabel: "闭关所得"
    }
  };
  var UPGRADE_KEYS = ["breathing", "array", "marrow", "turtle"];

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
  var ADVENTURES = [
    {
      id: "qinglan", volume: "卷一", title: "青岚狐影", subtitle: "青岚山外 · 三战",
      unlockStage: 1, requires: null, reward: { qi: 120, herbs: 3, attrPoints: 1 },
      intro: "青岚村近来夜夜失谷。你循着松针上的赤色狐毛入山，却发现这场「狐祟」背后，藏着一场说不出口的饥荒。",
      clearTitle: "狐影散尽",
      outro: "白面狐妖伏在松根下，化作一位白发老妪。她偷灵谷，只为喂养山火中失去双亲的三只小狐。你收起剑，将新收的青元草分了一半给她。次日清晨，庐前多了一篮沾露的野果，狐影再未惊扰村庄。",
      encounters: [
        {
          name: "赤尾小狐", title: "偷食灵谷的小妖", hp: 64, attack: 19, defense: 2, dodge: 0.02,
          story: "暮色里，青岚村口传来一阵窸窣。一只赤尾小狐叼着半袋灵谷，回头望了你一眼，尾巴上的毛炸成一团火。",
          victory: "赤尾小狐丢下谷袋，一溜烟钻进了松林。谷袋上还沾着几缕白毛，指向山腰。"
        },
        {
          name: "守谷山魈", title: "被狐妖差遣的山魈", hp: 92, attack: 25, defense: 4, dodge: 0.03,
          story: "山腰乱石后，一只青面山魈拦住去路。它爪尖还挂着半截赤色狐毛，闷声道：「谷子留下，人走。」",
          victory: "山魈见拦不住你，挠了挠头，朝山腰的破庙努了努嘴：「白婆婆……她不是坏妖。」"
        },
        {
          name: "白面狐妖", title: "青丘遗裔 · 白婆婆", hp: 116, attack: 28, defense: 5, dodge: 0.04,
          story: "破庙里点着一盏豆灯。白发老妪护在三只小狐身前，周身浮起一层淡青妖气：「灵谷是我拿的。要罚，便罚我。」",
          victory: "最后一缕妖气散去。老妪将小狐护在身后，却再无力抬手。"
        }
      ]
    },
    {
      id: "heishui", volume: "卷二", title: "黑水瘟祟", subtitle: "黑水镇 · 三战",
      unlockStage: 4, requires: "qinglan", reward: { qi: 900, herbs: 5, attrPoints: 1 },
      intro: "黑水镇的井一夜之间变得漆黑，镇民上吐下泻。你顺着一缕若有若无的腥风，走进了镇外的芦苇荡。",
      clearTitle: "黑水复清",
      outro: "玄水蟒倒下后，泉眼深处浮出一枚被妖气浸黑的镇水石。你以灵气洗去污浊，井水渐渐回清。镇民捧来新蒸的米糕，你只收了一束晒干的青元草。",
      encounters: [
        {
          name: "毒沼蟾", title: "井边跃出的碧绿蟾蜍", hp: 185, attack: 43, defense: 8, dodge: 0.02,
          story: "芦苇深处水声一响，一只磨盘大的碧蟾跃上井台，喉囊鼓动，喷出一团腥绿毒雾。",
          victory: "毒雾被你的掌风逼散，毒沼蟾翻着肚皮滑回泥里，井沿留下一道湿滑的黏液。"
        },
        {
          name: "黑水蜈蚣", title: "潜伏井脉的百足妖", hp: 230, attack: 48, defense: 10, dodge: 0.03,
          story: "你掀开枯井石板，一条通体漆黑、百足如钩的蜈蚣从井壁游出，复眼里映着冷光。",
          victory: "蜈蚣蜷缩着沉入井底暗渠，井水泛起一圈圈黑沫，腥气却淡了几分。"
        },
        {
          name: "玄水蟒", title: "盘踞泉眼的黑水之主", hp: 220, attack: 48, defense: 12, dodge: 0.04,
          story: "泉眼深处，一条玄色巨蟒缓缓抬起三角头颅。它七寸处嵌着一枚镇水石，妖气正沿着石纹源源不断地渗出。",
          victory: "玄水蟒重重砸进浅滩，激起的水花洗去了井口的黑泥。镇水石从它身上滚落，发出沉闷的一声响。"
        }
      ]
    },
    {
      id: "jianzhong", volume: "卷三", title: "落霞剑冢", subtitle: "古战场 · 三战",
      unlockStage: 7, requires: "heishui", reward: { qi: 7000, herbs: 8, attrPoints: 1 },
      intro: "落霞古渡外有一片无碑的荒丘，传闻每逢雨夜便有金铁交鸣。你踏入剑冢时，百柄断剑同时轻颤，仿佛在等一个持剑的人。",
      clearTitle: "万剑归土",
      outro: "断剑残念在最后一击中崩成漫天星火。你听见一声很轻的叹息，像是一位剑客终于放下了握了千年的剑。荒丘上起了风，百柄断剑齐齐倒伏，剑冢自此安宁。剑柄上缠着一缕金线，被你收入袖中。",
      encounters: [
        {
          name: "铁甲残魂", title: "不肯卸甲的旧卒", hp: 330, attack: 68, defense: 17, dodge: 0.02,
          story: "荒丘裂开一道缝隙，一具披着锈甲的残魂拄刀起身。它的下颌早已化作尘土，却仍固执地念着：「列阵……迎敌……」",
          victory: "锈甲哗然散落，残魂朝你行了一个军礼，化作一捧带着铁锈味的黄土。"
        },
        {
          name: "无面剑客", title: "忘了姓名的剑修", hp: 355, attack: 70, defense: 18, dodge: 0.03,
          story: "一把没有主人的剑从土中自行出鞘。剑身映出你的脸，却照不见持剑人的面容。它横剑当胸，剑意凛冽如霜。",
          victory: "长剑断成两截，剑意却未立刻散去。它在风中停留片刻，像在认真打量你最后一眼。"
        },
        {
          name: "断剑残念", title: "剑冢之主", hp: 360, attack: 64, defense: 20, dodge: 0.03,
          story: "百柄断剑同时鸣响。一道模糊的青衫身影立于冢心，手中握着半截没有剑尖的铁剑：「后来者，可识得此剑？」",
          victory: "半截铁剑从中间缓缓裂开，青衫身影随风淡去，只留一缕金线落在你的掌心。"
        }
      ]
    },
    {
      id: "yunmeng", volume: "卷四", title: "云梦蜃楼", subtitle: "云梦泽 · 三战",
      unlockStage: 10, requires: "jianzhong", reward: { qi: 90000, herbs: 12, attrPoints: 1 },
      intro: "云梦泽上凭空浮起一座朱楼。往来的舟子说，那楼里有故人，有未竟的愿，也有再回不去的故乡。你知道，那是蜃妖吐出的梦。",
      clearTitle: "一梦醒来",
      outro: "梦貘化作一团柔软的白雾，临散前问你：「梦里的故人，可曾回头看你？」你没有回答。朱楼像被晨风吹散的纸灰，露出泽心真实的月亮。一尾银鲤跃出水面，吐给你一枚带着水光的灵珠。",
      encounters: [
        {
          name: "雾中水鬼", title: "引路的小舟灯影", hp: 470, attack: 94, defense: 23, dodge: 0.02,
          story: "一叶小舟从雾里摇来，船头挂着一盏青灯。撑篙人的斗笠压得很低，声音却像从水底传来：「客人，楼就在前头，上船么？」",
          victory: "青灯晃了晃，撑篙人连同小舟一起散入水雾。前方的朱楼反而更清晰了几分。"
        },
        {
          name: "纸伞画妖", title: "朱楼门前撑伞的仕女", hp: 460, attack: 96, defense: 25, dodge: 0.03,
          story: "朱楼阶前，一位撑伞仕女盈盈下拜。伞面上画着并蒂莲花，雨珠顺着花瓣滚落，却没有一滴真的沾湿她的裙角。",
          victory: "纸伞破开一道口子，仕女的身影如墨入水般晕开。伞骨落地，成了一地的干枯芦秆。"
        },
        {
          name: "梦貘", title: "蜃楼主人的真身", hp: 520, attack: 88, defense: 28, dodge: 0.04,
          story: "朱楼最高处，一只似象非象、似狐非狐的异兽卧在月光里。它每呼吸一次，楼中便多出一段故人的笑声。",
          victory: "梦貘的白雾散尽。朱楼从檐角开始化作流萤，一段段飘向泽心真实的月亮。"
        }
      ]
    },
    {
      id: "guixu", volume: "卷五", title: "归墟潮妖", subtitle: "归墟海眼 · 三战",
      unlockStage: 13, requires: "yunmeng", reward: { qi: 1200000, herbs: 18, attrPoints: 1 },
      intro: "归墟海眼夜夜潮鸣，沿海渔村连月不敢出船。你立在海崖上，看见黑潮里有一双幽蓝的眼睛，正望着岸上的灯火。",
      clearTitle: "潮退灯明",
      outro: "覆海蛟沉入海眼，黑潮随之退去。它临沉前望了一眼岸上的灯火，那目光竟与被困海中的夜归人无异。你以最后一道灵气为它封住海眼裂隙，渔村沉寂数月的灯火重新亮起。潮声仍在，只是不再令人惊惧。",
      encounters: [
        {
          name: "巡海夜叉", title: "黑潮领路的先锋", hp: 580, attack: 118, defense: 29, dodge: 0.02,
          story: "黑潮拍上礁石，一名蓝面獠牙的夜叉提着三股叉跃到岸上。它身后，潮水里浮起无数磷火般的眼睛。",
          victory: "三股叉断在海沙里，夜叉发出一声不甘的低吼，被退去的黑潮卷回深海。"
        },
        {
          name: "黑潮巨鳌", title: "背负沉船的巨兽", hp: 575, attack: 122, defense: 32, dodge: 0.02,
          story: "海面隆起一座黑色小山，一头巨鳌缓缓探出背甲。龟甲缝里卡着半截腐朽的桅杆，随着它的呼吸一起一伏。",
          victory: "巨鳌发出一声悠长的低鸣，转身游向远海。它背上那半截桅杆，竟像是对你轻轻颔首。"
        },
        {
          name: "覆海蛟", title: "海眼之主", hp: 640, attack: 111, defense: 36, dodge: 0.04,
          story: "海眼中央浪涛倒卷，一条覆着青黑鳞片的巨蛟腾空而起。它望着岸上零星亮起的渔火，眼中怒意里竟藏着一丝悲凉。",
          victory: "覆海蛟坠回海眼，黑潮像退潮般迅速平息。那道裂隙却在海底缓缓张开，你抬手补上了最后一道灵光。"
        }
      ]
    },
    {
      id: "tianmen", volume: "卷六", title: "天门问心", subtitle: "心魔幻境 · 三战",
      unlockStage: 16, requires: "guixu", reward: { qi: 12000000, herbs: 25, attrPoints: 1 },
      intro: "元婴圆满之日，你在庐中闭目，却见一道天门横在识海。门内走出三个与你一模一样的人，分别捧着贪念、惧念与不甘。此战无剑，唯有问心。",
      clearTitle: "心门自开",
      outro: "心魔消散时，天门无人自开。门后没有仙乐，也没有长生秘法，只有一条再寻常不过的山路，路边开着今年的第一朵野花。你忽然明白：所谓化神，不过是终于肯与自己同行。回到庐中，炉上的茶还温着。",
      encounters: [
        {
          name: "贪念化身", title: "想要更多的那一个你", hp: 690, attack: 142, defense: 35, dodge: 0.02,
          story: "第一个「你」从门里走出，怀里抱着数不清的灵石与丹药，笑着问：「只守着一座小庐，你甘心么？」",
          victory: "灵石丹药如沙般从「你」的指缝漏尽。他低头看了看空空的双手，苦笑着退入门后的雾里。"
        },
        {
          name: "惧念化身", title: "害怕失去的那一个你", hp: 700, attack: 148, defense: 40, dodge: 0.03,
          story: "第二个「你」不停回头张望，手里紧攥着一截烧焦的松枝：「若有一日修为尽失、故人不在，你该如何？」",
          victory: "「你」手中的松枝落在地上，竟抽出一线极细的新绿。惧念退后一步，将松枝轻轻递还给你。"
        },
        {
          name: "无名道人", title: "你的心魔", hp: 760, attack: 134, defense: 44, dodge: 0.04,
          story: "最后走出的人没有捧任何东西，只是平静地看着你，像看着一面镜子：「你修的，究竟是谁的道？」",
          victory: "「无名道人」抬手与你对了一掌，身形如烟散去。镜面碎裂，门后露出一条再寻常不过的山路。"
        }
      ]
    }
  ];
  var ADVENTURE_BY_ID = {};
  ADVENTURES.forEach(function (chapter, index) { chapter.index = index; ADVENTURE_BY_ID[chapter.id] = chapter; });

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

  function createState(now) {
    now = nowMs(now);
    var state = {
      version: VERSION,
      createdAt: now,
      lastTick: now,
      realm: 0,
      qi: 0,
      cultivation: 0,
      totalQi: 0,
      totalCultivation: 0,
      taps: 0,
      breakthroughs: 0,
      upgrades: { breathing: 0, array: 0, marrow: 0, turtle: 0 },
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
        progress: { qinglan: 0, heishui: 0, jianzhong: 0, yunmeng: 0, guixu: 0, tianmen: 0 },
        attempts: 0, wins: 0, clears: 0
      },
      sect: {
        progress: { waimen: 0, neimen: 0, zhenzhuan: 0, shouxi: 0, zhanglao: 0 },
        attempts: 0, wins: 0, clears: 0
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
    ADVENTURES.forEach(function (chapter) {
      state.adventure.progress[chapter.id] = int(adventureProgress[chapter.id], 0, 0, chapter.encounters.length);
    });
    state.adventure.attempts = int(adventureRaw.attempts, 0, 0, MAX_NUMBER);
    state.adventure.wins = int(adventureRaw.wins, 0, 0, MAX_NUMBER);
    state.adventure.clears = int(adventureRaw.clears, 0, 0, ADVENTURES.length);

    var sectRaw = raw.sect && typeof raw.sect === "object" ? raw.sect : {};
    var sectProgress = sectRaw.progress && typeof sectRaw.progress === "object" ? sectRaw.progress : {};
    SECT_TIERS.forEach(function (tier) {
      state.sect.progress[tier.id] = int(sectProgress[tier.id], 0, 0, tier.opponents.length);
    });
    state.sect.attempts = int(sectRaw.attempts, 0, 0, MAX_NUMBER);
    state.sect.wins = int(sectRaw.wins, 0, 0, MAX_NUMBER);
    state.sect.clears = int(sectRaw.clears, 0, 0, SECT_TIERS.length);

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
    var yieldPerPlot = 2 + Math.floor(level / 3) + yieldBonus;
    var nextLevel = level + 1;
    var maxed = level >= GARDEN_MAX_LEVEL;
    return {
      level: level,
      maxLevel: GARDEN_MAX_LEVEL,
      growSeconds: growSeconds,
      growMs: growSeconds * 1000,
      yieldPerPlot: yieldPerPlot,
      nextGrowSeconds: maxed ? growSeconds : Math.max(45, Math.round(120 * Math.pow(0.92, nextLevel))),
      nextYieldPerPlot: maxed ? yieldPerPlot : 2 + Math.floor(nextLevel / 3) + yieldBonus,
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
    var up = state.upgrades;
    var qiPillMult = 1 + PILL_QI_BONUS * state.pills.qi;
    var insightPillMult = 1 + PILL_INSIGHT_BONUS * state.pills.insight;
    var marrowMult = 1 + 0.02 * up.marrow;
    var realmQiMult = Math.pow(1.26, realm);
    var tapQiBase = 1 + 0.65 * up.breathing;
    var arrayBase = 0.15 + 0.26 * up.array;
    var tapQi = tapQiBase * realmQiMult * qiPillMult;
    var qiPerSec = arrayBase * realmQiMult * qiPillMult;
    var insightBase = (0.07 + 0.02 * realm) * Math.pow(1.115, realm);
    var trait = getTrait(state);
    var cultPct = trait && trait.bonus && trait.bonus.cultPct ? trait.bonus.cultPct : 0;
    var cultivationPerSec = (insightBase + qiPerSec * 0.055) * marrowMult * insightPillMult * (1 + cultPct);
    var tapCultivation = 0.42 * Math.sqrt(tapQi) * marrowMult * insightPillMult * (1 + cultPct);
    var turtle = up.turtle;
    var offlineCapSeconds = (4 + turtle) * 3600;
    var offlineEfficiency = Math.min(0.95, 0.50 + 0.03 * turtle);
    return {
      tapQi: tapQi,
      qiPerSec: qiPerSec,
      tapCultivation: tapCultivation,
      cultivationPerSec: cultivationPerSec,
      realmQiMult: realmQiMult,
      qiPillMult: qiPillMult,
      insightPillMult: insightPillMult,
      marrowMult: marrowMult,
      cultPct: cultPct,
      offlineCapSeconds: offlineCapSeconds,
      offlineEfficiency: offlineEfficiency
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
    var offline = dt >= OFFLINE_MIN_SECONDS;
    var effects = getEffects(state);
    var capSeconds = effects.offlineCapSeconds;
    var efficiency = offline ? effects.offlineEfficiency : 1;
    var appliedSeconds = offline ? Math.min(dt, capSeconds) : dt;
    var qiGain = effects.qiPerSec * appliedSeconds * efficiency;
    var req = getRequirement(state);
    var remainingCultivation = isFinite(req) ? Math.max(0, req - state.cultivation) : Infinity;
    var cultivationGain = Math.min(remainingCultivation, effects.cultivationPerSec * appliedSeconds * efficiency);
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
      capped: cultivationGain < effects.tapCultivation,
      offline: time.offline
    };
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
    return { ok: true, key: key, cost: info.cost, level: state.upgrades[key], name: def.name };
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
    return {
      attrs: attrs,
      maxHp: Math.round((90 + attrs.physique * 14 + state.realm * 22) * (1 + (bonus.hpPct || 0))),
      attack: Math.round((12 + attrs.spirit * 3 + state.realm * 7) * (1 + (bonus.atkPct || 0))),
      defense: Math.round(3 + attrs.physique * 0.8 + state.realm * 1.5),
      critChance: clamp(0.05 + attrs.sense * 0.006 + (bonus.critAdd || 0), 0, 0.5),
      critMult: 1.5 + (bonus.critDamageAdd || 0),
      dodge: clamp(attrs.agility * 0.005 + (bonus.dodgeAdd || 0), 0, 0.35),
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

  function getAdventureStatus(state, chapterId) {
    var chapter = ADVENTURE_BY_ID[chapterId];
    if (!chapter) return null;
    var total = chapter.encounters.length;
    var progress = clamp(int(state.adventure.progress[chapterId], 0, 0, total), 0, total);
    var prev = chapter.requires ? ADVENTURE_BY_ID[chapter.requires] : null;
    var prevComplete = !prev || state.adventure.progress[prev.id] >= prev.encounters.length;
    var unlocked = state.realm >= chapter.unlockStage;
    var lockedReason = !unlocked ? "realm" : (!prevComplete ? "previous" : null);
    var completed = progress >= total;
    return {
      chapter: chapter,
      progress: progress,
      total: total,
      unlocked: unlocked,
      prevComplete: prevComplete,
      lockedReason: lockedReason,
      completed: completed,
      canChallenge: !lockedReason && !completed,
      currentEncounter: completed ? null : chapter.encounters[progress]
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
      hp: encounter.hp,
      attack: encounter.attack,
      defense: encounter.defense,
      dodge: encounter.dodge || 0
    };
  }

  function getAdventureEncounter(state, chapterId) {
    var status = getAdventureStatus(state, chapterId);
    if (!status) return { ok: false, reason: "unknown" };
    if (status.completed) return { ok: false, reason: "done", status: status };
    if (status.lockedReason) {
      return { ok: false, reason: status.lockedReason, unlockStage: status.chapter.unlockStage, status: status };
    }
    var encounter = status.currentEncounter;
    return {
      ok: true,
      mode: "adventure",
      chapter: status.chapter,
      index: status.progress,
      total: status.total,
      encounter: encounter,
      enemy: enemyView(encounter),
      player: getCombatStats(state),
      status: status
    };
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
      status: status
    };
  }

  // 回合制斗法。随机数由传入 seed 决定，因此同一场战斗在属性不变时结果可复现。
  function resolveBattle(player, enemy, seed) {
    var rng = makeRng(seed);
    var php = player.maxHp;
    var ehp = enemy.hp;
    var rounds = [];
    var round = 0;
    var maxRounds = 60;
    while (php > 0 && ehp > 0 && round < maxRounds) {
      round++;
      var pCrit = rng() < player.critChance;
      var pDodged = rng() < (enemy.dodge || 0);
      if (pDodged) {
        rounds.push({
          round: round, actor: "player", kind: "dodge", damage: 0,
          text: "「" + enemy.name + "」侧身避开，你的这一击落空。",
          playerHp: php, enemyHp: ehp
        });
      } else {
        var baseDamage = Math.max(1, player.attack - enemy.defense);
        var damage = pCrit ? Math.round(baseDamage * player.critMult) : baseDamage;
        ehp = Math.max(0, ehp - damage);
        rounds.push({
          round: round, actor: "player", kind: pCrit ? "crit" : "hit", damage: damage,
          text: (pCrit ? "会心一击！" : "") + "你出手，对「" + enemy.name + "」造成 " + damage + " 点伤害。",
          playerHp: php, enemyHp: ehp
        });
      }
      if (ehp <= 0) break;
      var eDodged = rng() < player.dodge;
      if (eDodged) {
        rounds.push({
          round: round, actor: "enemy", kind: "dodge", damage: 0,
          text: "你足下一点，避开了「" + enemy.name + "」的反击。",
          playerHp: php, enemyHp: ehp
        });
      } else {
        var enemyDamage = Math.max(1, enemy.attack - player.defense);
        php = Math.max(0, php - enemyDamage);
        rounds.push({
          round: round, actor: "enemy", kind: "hit", damage: enemyDamage,
          text: "「" + enemy.name + "」反击，对你造成 " + enemyDamage + " 点伤害。",
          playerHp: php, enemyHp: ehp
        });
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
    var applied = { qi: 0, herbs: 0, attrPoints: 0 };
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
    return applied;
  }

  function challengeAdventure(state, chapterId, now) {
    now = nowMs(now);
    sync(state, now);
    var status = getAdventureStatus(state, chapterId);
    if (!status) return { ok: false, reason: "unknown" };
    if (status.completed) return { ok: false, reason: "done" };
    if (status.lockedReason) {
      return { ok: false, reason: status.lockedReason, unlockStage: status.chapter.unlockStage, requires: status.chapter.requires };
    }
    var chapter = status.chapter;
    var index = status.progress;
    var encounter = chapter.encounters[index];
    var player = getCombatStats(state);
    var combat = resolveBattle(player, encounter, hashString("adventure:" + chapter.id + ":" + index));
    state.adventure.attempts += 1;
    var result = Object.assign({
      ok: true,
      mode: "adventure",
      chapter: chapter,
      chapterId: chapter.id,
      chapterName: chapter.title,
      index: index,
      total: chapter.encounters.length,
      target: encounter,
      player: player,
      enemy: enemyView(encounter),
      chapterComplete: false,
      reward: null,
      endingText: encounter.victory,
      progress: state.adventure.progress[chapter.id]
    }, combat);
    if (combat.win) {
      state.adventure.wins += 1;
      state.adventure.progress[chapter.id] = index + 1;
      result.progress = index + 1;
      if (index === chapter.encounters.length - 1) {
        state.adventure.clears += 1;
        result.chapterComplete = true;
        result.reward = applyBattleReward(state, chapter.reward);
        result.endingText = chapter.outro;
        addJournal(state, "adventure", "了结 · " + chapter.title, chapter.outro, now, "山外除祟");
      }
    }
    result.lost = !combat.win;
    result.playerHp = combat.playerHp;
    result.enemyHp = combat.enemyHp;
    return result;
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
    var combat = resolveBattle(player, opponent, hashString("sect:" + tier.id + ":" + index));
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
      tierComplete: false,
      reward: null,
      endingText: opponent.victory,
      progress: state.sect.progress[tier.id]
    }, combat);
    if (combat.win) {
      state.sect.wins += 1;
      state.sect.progress[tier.id] = index + 1;
      result.progress = index + 1;
      if (index === tier.opponents.length - 1) {
        state.sect.clears += 1;
        result.tierComplete = true;
        result.reward = applyBattleReward(state, tier.reward);
        result.endingText = tier.outro;
        result.newTitle = tier.title;
        addJournal(state, "sect", "夺魁 · " + tier.title, tier.outro, now, "宗门大比");
      }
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
      adventureClears: state.adventure.clears,
      sectClears: state.sect.clears,
      adventureWins: state.adventure.wins,
      sectWins: state.sect.wins,
      attrFree: state.attrs.free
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
    getAdventureStatus: getAdventureStatus,
    getSectStatus: getSectStatus,
    getAdventureEncounter: getAdventureEncounter,
    getSectEncounter: getSectEncounter,
    resolveBattle: resolveBattle,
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
    dismissGuide: dismissGuide
  };

  return {
    VERSION: VERSION,
    REALMS: REALMS,
    UPGRADES: UPGRADES,
    UPGRADE_KEYS: UPGRADE_KEYS,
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
    SECT_TIERS: SECT_TIERS,
    SECT_BY_ID: SECT_BY_ID,
    PLOT_COUNT: PLOT_COUNT,
    GARDEN_MAX_LEVEL: GARDEN_MAX_LEVEL,
    OFFLINE_MIN_SECONDS: OFFLINE_MIN_SECONDS,
    TURTLE_MAX_LEVEL: TURTLE_MAX_LEVEL,
    JOURNAL_LIMIT: JOURNAL_LIMIT,
    Game: Game
  };
});
