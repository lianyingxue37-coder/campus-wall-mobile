/**
 * 纸飞机校园墙（子华 × 三彩）结构化数据与本地持久化模块
 * - 内置高质感 Apple 风格矢量配图（零外部图片依赖，永不裂图）
 * - 支持 7 种校园墙结构化帖子形态：动态 / 表白 / 匿名树洞 / 失物招领 / 闲置集市 / 拼车搭子 / 校园投票
 * - 内置私信会话、互动通知、校园实时速报、热搜词条与随机匿名花名生成器
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'campus_wall_lg_v2';
  const OUTBOX_KEY_PREFIX = 'campus_wall_message_outbox_v1_';

  // 内置精美矢量校园插画/实景卡片（Data URI SVG，高清自适应）
  function makeSvgCard(theme, title, subtitle, badge) {
    const palettes = {
      sunset: ['#ff9a76', '#ff6b8b', '#5e5ce6'],
      library: ['#4facfe', '#3a7bd5', '#1e3c72'],
      ipad: ['#e5e5ea', '#c7c7cc', '#636366'],
      bike: ['#34c759', '#30b0c7', '#1f6f5b'],
      cat: ['#ffb347', '#ff8c42', '#9b4d1b'],
      night: ['#1c1c2e', '#34345c', '#5856d6'],
      earbuds: ['#f5f5f7', '#d2d2d7', '#8e8e93'],
      coffee: ['#c89b7b', '#8d5b4c', '#4a2c2a'],
    };
    const p = palettes[theme] || palettes.sunset;
    const isLight = theme === 'ipad' || theme === 'earbuds';
    const textCol = isLight ? '#1c1c1e' : '#ffffff';
    const subCol = isLight ? 'rgba(28,28,30,0.62)' : 'rgba(255,255,255,0.78)';
    const pillBg = isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.22)';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 380">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${p[0]}"/>
          <stop offset="55%" stop-color="${p[1]}"/>
          <stop offset="100%" stop-color="${p[2]}"/>
        </linearGradient>
        <radialGradient id="r1" cx="78%" cy="22%" r="55%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.42"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="640" height="380" rx="20" fill="url(#g)"/>
      <rect width="640" height="380" rx="20" fill="url(#r1)"/>
      <circle cx="530" cy="86" r="110" fill="rgba(255,255,255,0.12)"/>
      <circle cx="110" cy="310" r="140" fill="rgba(255,255,255,0.09)"/>
      <rect x="32" y="28" width="${Math.max(110, badge.length * 16 + 34)}" height="36" rx="18" fill="${pillBg}"/>
      <text x="49" y="51" font-family="-apple-system,PingFang SC,sans-serif" font-size="16" font-weight="600" fill="${textCol}">${badge}</text>
      <text x="34" y="294" font-family="-apple-system,PingFang SC,sans-serif" font-size="34" font-weight="700" letter-spacing="-0.8" fill="${textCol}">${title}</text>
      <text x="34" y="334" font-family="-apple-system,PingFang SC,sans-serif" font-size="19" font-weight="500" fill="${subCol}">${subtitle}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  }

  const MEDIA_PRESETS = [
    { id: 'sunset', label: '西操晚霞', url: makeSvgCard('sunset', '西操场 · 18:42 粉紫晚霞', '刚下高数课抬头就撞见了浪漫', '实拍 · 校园风景') },
    { id: 'library', label: '图书馆夜读', url: makeSvgCard('library', '逸夫图书馆 · 四楼落地窗', '期末周战友们今晚继续冲刺', '实拍 · 学习打卡') },
    { id: 'ipad', label: 'iPad Air 出售', url: makeSvgCard('ipad', 'iPad Air 5 + Apple Pencil', '256G 星光色 · 电池健康 96%', '闲置 · 数码实拍') },
    { id: 'bike', label: '捷安特单车', url: makeSvgCard('bike', '捷安特轻便通勤单车', '车况极佳 · 附带密码锁与车篮', '闲置 · 校园代步') },
    { id: 'earbuds', label: 'AirPods 招领', url: makeSvgCard('earbuds', 'AirPods Pro 2（白色充电盒）', '壳内刻有小猫咪贴纸 · 现存二食堂服务台', '失物招领 · 实物') },
    { id: 'cat', label: '南门橘猫', url: makeSvgCard('cat', '南门学霸橘 · 胖橘三号', '今天在法学院门口蹭了三顿猫条', '校园萌宠 · 实拍') },
    { id: 'coffee', label: '考研资料', url: makeSvgCard('coffee', '计算机 408 全套笔记与真题', '含重点标注 + 历年复试机试整理', '闲置 · 教材资料') },
    { id: 'night', label: '深夜树洞', url: makeSvgCard('night', '凌晨 00:30 · 银杏大道', '愿每个独行的夜晚都有微光回应', '匿名树洞 · 心情') },
  ];

  const MEDIA_MAP = Object.fromEntries(MEDIA_PRESETS.map((m) => [m.id, m.url]));

  const CATEGORIES = [
    { id: 'all', label: '全部', color: 'blue' },
    { id: 'hot', label: '本周热榜', color: 'red' }, // 不是帖子类型：选中后首页换成热榜（js/app/feed.js）
    { id: 'confess', label: '表白墙', color: 'pink' },
    { id: 'secret', label: '树洞', color: 'purple' },
    { id: 'lost', label: '失物', color: 'orange' },
    { id: 'market', label: '闲置', color: 'green' },
    { id: 'carpool', label: '拼车搭子', color: 'indigo' },
    { id: 'poll', label: '投票', color: 'blue' },
    { id: 'study', label: '互助', color: 'blue' },
  ];

  const CAMPUS_PULSE = [
    { id: 'p1', tag: '四校联校', text: '子华×三彩×一初×四初联校上线，发帖自动亮校徽', tone: 'blue', actionCat: 'study' },
    { id: 'p2', tag: '失物急寻', text: '食堂靠窗区拾获蓝牙耳机待认领', tone: 'orange', actionPostId: 'post_lost_1' },
    { id: 'p3', tag: '热议投票', text: '周五放学联校运动最想约哪一项？', tone: 'pink', actionPostId: 'post_poll_1' },
    { id: 'p4', tag: '放学拼车', text: '周五 17:30 校门口回市区剩 2 座', tone: 'indigo', actionPostId: 'post_car_1' },
  ];

  const HOT_SEARCHES = [
    '子华中学', '三彩实验', '第一初中', '第四初中', '操场晚霞', '校门口', '羽毛球搭子', '中考笔记', '校园卡', '纸飞机'
  ];

  const ANON_NAMES = [
    '纸飞机折痕', '操场晚风', '银杏拾光', '教学楼四楼窗', '放学慢跑者', '校门口橘猫', '课间星光', '白纸飞机'
  ];

  function pickAnonAlias() {
    const base = ANON_NAMES[Math.floor(Math.random() * ANON_NAMES.length)];
    const code = Math.floor(100 + Math.random() * 899);
    return `${base} #${code}`;
  }

  /**
   * 真实应用默认空态（app.html / PWA / Android APK / iOS IPA 专用）
   * 绝不预置任何假帖子、假集市、假私信或假通知，所有数据来自真实云端与真实用户行为。
   */
  function createEmptyAppData() {
    return {
      user: {
        id: null,
        name: '',
        college: '',
        verified: false,
        avatarBg: '#007AFF',
        avatarText: '校',
        defaultAnon: false,
        anonAlias: pickAnonAlias(),
      },
      preferences: {
        theme: 'light',
        glassTier: null,
        frameMode: 'device',
      },
      posts: [],
      chats: [],
      notifications: [],
      reportedIds: [],
    };
  }

  /**
   * 官网演示机（index.html -> app.html?showcase=1）专属演示样本数据
   */
  function createShowcaseDemoData() {
    const now = Date.now();
    return {
      user: {
        id: 'u_me',
        name: '林栖',
        college: '子华中学 · 八年级',
        verified: true,
        avatarBg: '#007AFF',
        avatarText: '林',
        defaultAnon: false,
        anonAlias: '纸飞机折痕 #409',
      },
      preferences: {
        theme: 'light',      // 'light' | 'dark'
        glassTier: null,     // null=自动（移动端默认 lite 轻量档，桌面端预览默认 flagship WebGL2）
        frameMode: 'device', // 'device' | 'fluid'
      },
      posts: [
        {
          id: 'post_confess_1',
          type: 'confess',
          authorId: 'u_other_1',
          author: '匿名纸飞机 #207',
          college: '子华中学 · 匿名',
          avatarBg: '#FF2D55',
          avatarText: '匿',
          isAnonymous: true,
          createdAt: now - 14 * 60 * 1000,
          content: '捞一下今天放学在操场跑道内圈穿灰白卫衣、背黑色书包的男生！你顺手帮我捡了掉在草坪上的校园卡，还笑着说“今天的晚霞很配你的蓝色耳机”。当时太紧张只说了谢谢，如果你刷到这条纸飞机，明天校门口请你喝柠檬茶呀！',
          tags: ['子华中学', '操场晚霞', '心动瞬间'],
          media: [MEDIA_MAP.sunset],
          meta: {
            target: '操场 · 灰白卫衣同学',
            mood: '心跳加速',
          },
          likes: 128,
          liked: false,
          bookmarked: true,
          comments: [
            { id: 'c1', author: '操场晚风 #812', isAnonymous: true, time: '8 分钟前', text: '助力上墙！刚才也在操场跑圈，今天的晚霞确实绝美。', likes: 19 },
            { id: 'c2', author: '陈砚 · 子华八年级', isAnonymous: false, time: '4 分钟前', text: '特征有点像我同桌！！已经把截图发给他看了哈哈哈', likes: 34 },
          ],
        },
        {
          id: 'post_poll_1',
          type: 'poll',
          authorId: 'u_other_2',
          author: '纸飞机小助手',
          college: '四校联校服务',
          avatarBg: '#007AFF',
          avatarText: '纸',
          isAnonymous: false,
          createdAt: now - 42 * 60 * 1000,
          content: '【四校周末话题投票】这周六下午子华、三彩、一初和四初的同学一起约活动，大家最想参加哪一个？投完票可以直接在评论区留年级组队！',
          tags: ['四校联校', '校园投票', '周末约伴'],
          media: [],
          meta: {
            endsIn: '剩 2 天 14 小时',
            votedOptionId: null,
            options: [
              { id: 'opt1', label: '篮球 3V3 友谊赛', votes: 186 },
              { id: 'opt2', label: '羽毛球双打交流局', votes: 243 },
              { id: 'opt3', label: '纸飞机内置《断链》1V1 格斗赛', votes: 319 },
              { id: 'opt4', label: '考前错题互助 & 奶茶学习局', votes: 124 },
            ],
          },
          likes: 94,
          liked: true,
          bookmarked: false,
          comments: [
            { id: 'c3', author: '许知微 · 三彩九年级', isAnonymous: false, time: '26 分钟前', text: '支持《断链》格斗赛！三彩这边已经有好几个同学练起来了哈哈。', likes: 41 },
          ],
        },
        {
          id: 'post_lost_1',
          type: 'lost',
          authorId: 'u_other_3',
          author: '周屿白',
          college: '三彩实验 · 八年级',
          avatarBg: '#FF9500',
          avatarText: '周',
          isAnonymous: false,
          createdAt: now - 68 * 60 * 1000,
          content: '刚才在食堂靠窗餐桌捡到一只蓝牙耳机充电盒（盒盖内侧贴了一张很可爱的小橘猫贴纸）。已经交到门卫室值班老师处保管，失主可私信我核对蓝牙名称后去领取！',
          tags: ['三彩实验', '失物招领', '食堂'],
          media: [MEDIA_MAP.earbuds],
          meta: {
            lostKind: 'found', // 'lost' 寻物 | 'found' 招领
            location: '食堂靠窗餐桌区',
            area: '食堂',
            itemName: '蓝牙耳机（橘猫贴纸）',
            resolved: false,
          },
          likes: 76,
          liked: false,
          bookmarked: false,
          comments: [
            { id: 'c4', author: '好人一生平安 #511', isAnonymous: true, time: '35 分钟前', text: '帮顶！希望失主快点看到～', likes: 8 },
          ],
        },
        {
          id: 'post_market_1',
          type: 'market',
          authorId: 'u_other_4',
          author: '沈清禾',
          college: '三彩实验 · 九年级',
          avatarBg: '#34C759',
          avatarText: '沈',
          isAnonymous: false,
          createdAt: now - 115 * 60 * 1000,
          content: '出闲置学习平板一台（256G / 星光色）带手写笔 + 护眼类纸膜 + 保护壳。平时在家上网课和整理错题用，成色很新无磕碰，支持放学后校门口当面验机！',
          tags: ['三彩实验', '数码闲置', '校门口面交'],
          media: [MEDIA_MAP.ipad],
          meta: {
            price: 1899,
            originalPrice: 3299,
            condition: '95 新',
            category: '数码',
            campus: '三彩校门口当面验货',
            sold: false,
          },
          likes: 53,
          liked: false,
          bookmarked: true,
          comments: [
            { id: 'c5', author: '宋嘉树 · 子华八年级', isAnonymous: false, time: '1 小时前', text: '请问可以单出手写笔吗？还是优先打包？', likes: 3 },
          ],
        },
        {
          id: 'post_car_1',
          type: 'carpool',
          authorId: 'u_other_5',
          author: '顾明朗',
          college: '子华中学 · 九年级',
          avatarBg: '#5856D6',
          avatarText: '顾',
          isAnonymous: false,
          createdAt: now - 160 * 60 * 1000,
          content: '本周五放学 17:30 从子华校门口顺路拼车回市区万达方向，家长已约好车，目前有 2 位同学，再拼 2 人（顺路可经停三彩路口），需要的同学点上车私聊！',
          tags: ['子华中学', '放学拼车', '顺路搭子'],
          media: [],
          meta: {
            carpoolKind: '拼车出行',
            from: '子华校门口',
            to: '市区方向（经停三彩）',
            departTime: '周五 17:30',
            cost: 'AA ¥6/人',
            totalSeats: 4,
            takenSeats: 2,
            joined: false,
          },
          likes: 29,
          liked: false,
          bookmarked: false,
          comments: [],
        },
        {
          id: 'post_secret_1',
          type: 'secret',
          authorId: 'u_other_6',
          author: '教学楼四楼窗 #904',
          college: '匿名树洞',
          avatarBg: '#AF52DE',
          avatarText: '洞',
          isAnonymous: true,
          createdAt: now - 230 * 60 * 1000,
          content: '这次月考数学差 3 分没进前十，放学一个人在教室坐到天黑，看着窗外银杏叶沙沙响突然没那么难过了。想对同样在努力的陌生同学说一句：慢一点没关系，下次一起冲回来吧。',
          tags: ['深夜树洞', '期中加油', '纸飞机'],
          media: [MEDIA_MAP.night],
          meta: {
            mood: '自我治愈',
            hugs: 84,
            hugged: false,
          },
          likes: 215,
          liked: true,
          bookmarked: false,
          comments: [
            { id: 'c6', author: '课间星光 #117', isAnonymous: true, time: '2 小时前', text: '隔空抱抱你！我上次月考也掉了一大截，整理完错题本之后直接涨了 18 分，加油！', likes: 62 },
          ],
        },
        {
          id: 'post_market_2',
          type: 'market',
          authorId: 'u_other_7',
          author: '程知行',
          college: '子华中学 · 校友',
          avatarBg: '#34C759',
          avatarText: '程',
          isAnonymous: false,
          createdAt: now - 310 * 60 * 1000,
          content: '出中考全科手写核心错题本 + 数学压轴题专项归纳 + 英语高频作文模板打印稿。笔记非常工整，适合八九年级冲刺复习，放学校门口直接自提。',
          tags: ['子华中学', '中考资料', '学霸笔记'],
          media: [MEDIA_MAP.coffee],
          meta: {
            price: 35,
            originalPrice: 120,
            condition: '9 成新',
            category: '教材',
            campus: '子华校门口自提',
            sold: false,
          },
          likes: 41,
          liked: false,
          bookmarked: false,
          comments: [],
        },
        {
          id: 'post_market_3',
          type: 'market',
          authorId: 'u_other_8',
          author: '江晚宁',
          college: '三彩实验 · 八年级',
          avatarBg: '#34C759',
          avatarText: '江',
          isAnonymous: false,
          createdAt: now - 420 * 60 * 1000,
          content: '出轻便通勤自行车一辆，变速丝滑、刹车灵敏，刚换过防刺外胎。赠送密码锁 + 前置金属车篮，每天骑车上下学超省力！',
          tags: ['三彩实验', '代步单车', '闲置转让'],
          media: [MEDIA_MAP.bike],
          meta: {
            price: 280,
            originalPrice: 799,
            condition: '88 新',
            category: '代步',
            campus: '三彩校门口面交',
            sold: false,
          },
          likes: 37,
          liked: false,
          bookmarked: false,
          comments: [],
        },
        {
          id: 'post_lost_2',
          type: 'lost',
          authorId: 'u_other_9',
          author: '陆星河',
          college: '子华中学 · 七年级',
          avatarBg: '#FF9500',
          avatarText: '陆',
          isAnonymous: false,
          createdAt: now - 490 * 60 * 1000,
          content: '急寻校园卡！今天上午大课间在教学楼二楼走廊忘拿了，卡套是透明带一只小企鹅挂件，姓名陆*河。捡到的同学请联系我，必请奶茶感谢！',
          tags: ['子华中学', '急寻校园卡'],
          media: [],
          meta: {
            lostKind: 'lost',
            location: '教学楼二楼走廊',
            area: '教学楼',
            itemName: '校园卡（企鹅卡套）',
            resolved: false,
          },
          likes: 22,
          liked: false,
          bookmarked: false,
          comments: [],
        },
        {
          id: 'post_car_2',
          type: 'carpool',
          authorId: 'u_other_10',
          author: '唐子谦',
          college: '三彩实验 · 八年级',
          avatarBg: '#5856D6',
          avatarText: '唐',
          isAnonymous: false,
          createdAt: now - 540 * 60 * 1000,
          content: '周六下午 15:00 体育馆 3 号场地约羽毛球双打！已经订好两小时场子，自带比赛球，子华和三彩的同学都欢迎来出汗，场地费 AA 约 ¥12！',
          tags: ['三彩实验', '羽毛球搭子', '周末运动'],
          media: [],
          meta: {
            carpoolKind: '运动搭子',
            from: '体育馆',
            to: '3 号羽毛球场',
            departTime: '周六 15:00',
            cost: 'AA ¥12/人',
            totalSeats: 4,
            takenSeats: 3,
            joined: false,
          },
          likes: 31,
          liked: false,
          bookmarked: false,
          comments: [],
        },
        {
          id: 'post_study_1',
          type: 'study',
          authorId: 'u_other_11',
          author: '校园萌宠观察团',
          college: '子华 × 三彩 兴趣角',
          avatarBg: '#007AFF',
          avatarText: '萌',
          isAnonymous: false,
          createdAt: now - 620 * 60 * 1000,
          content: '【校园小贴士】校门口那只胖橘猫已经打过疫苗啦，大家放学路过投喂时请不要喂含盐火腿肠哦～另外考前互助频道已开启，欢迎把好用的错题整理发到纸飞机！',
          tags: ['校园萌宠', '学习互助', '纸飞机'],
          media: [MEDIA_MAP.cat],
          meta: {
            helpType: '校园指南',
          },
          likes: 164,
          liked: false,
          bookmarked: false,
          comments: [],
        },
      ],
      chats: [
        {
          id: 'chat_1',
          peerName: '沈清禾',
          peerCollege: '三彩实验 · 九年级',
          avatarBg: '#34C759',
          avatarText: '沈',
          unread: 1,
          contextBadge: '闲置 · 学习平板套装 ¥1899',
          messages: [
            { id: 'm1', from: 'peer', text: '同学你好呀，平板还在的，放学后可以在校门口当面验机！', time: '14:22' },
          ],
        },
        {
          id: 'chat_2',
          peerName: '周屿白',
          peerCollege: '三彩实验 · 八年级',
          avatarBg: '#FF9500',
          avatarText: '周',
          unread: 0,
          contextBadge: '失物招领 · 蓝牙耳机',
          messages: [
            { id: 'm2', from: 'me', text: '太感谢了！我同桌好像丢的就是这个，我先让他核对一下贴纸。', time: '13:08' },
            { id: 'm3', from: 'peer', text: '没问题，东西我已经稳妥放在门卫室老师那儿了，随时找我确认～', time: '13:11' },
          ],
        },
        {
          id: 'chat_3',
          peerName: '纸飞机小助手',
          peerCollege: '子华 × 三彩 官方服务',
          avatarBg: '#007AFF',
          avatarText: '纸',
          unread: 1,
          contextBadge: '子华 × 三彩 联校校园墙',
          messages: [
            { id: 'm4', from: 'peer', text: '欢迎来到纸飞机校园墙（子华 × 三彩专属社区）！你可以随时在「我的」设置学校校徽身份与默认匿名花名。', time: '09:00' },
          ],
        },
      ],
      notifications: [
        { id: 'n1', icon: 'heart', color: 'pink', text: '陈砚 赞了你收藏的表白墙动态', time: '5 分钟前', unread: true },
        { id: 'n2', icon: 'comment', color: 'blue', text: '许知微 回复了「双校周末活动」投票讨论', time: '26 分钟前', unread: true },
        { id: 'n3', icon: 'sparkle', color: 'green', text: '你的双校身份已就绪（子华中学 · 八年级）', time: '今天 08:30', unread: false },
      ],
    };
  }

  function publicFeedCache(posts) {
    return posts
      .filter((post) => !post.isAnonymous && post.meta?.visibility !== 'friends')
      .map((post) => ({
        ...post,
        liked: false,
        media: (post.media || []).filter((url) => typeof url === 'string' && !url.includes('/campus-private-media/')),
        meta: { ...post.meta, votedOptionId: null, joined: false, hugged: false },
        comments: (post.comments || []).map((comment) => comment.isAnonymous
          ? { ...comment, authorId: '', author: '匿名同学', liked: false }
          : { ...comment, liked: false }),
      }));
  }

  function loadState(options = {}) {
    if (options.showcase) {
      return createShowcaseDemoData();
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyAppData();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.posts)) return createEmptyAppData();
      if (parsed.cacheFormat !== 2) {
        parsed.posts = publicFeedCache(parsed.posts);
        parsed.chats = [];
        parsed.blockedUsers = [];
        saveState(parsed);
      }
      return parsed;
    } catch {
      return createEmptyAppData();
    }
  }

  function saveState(state, options = {}) {
    if (options.showcase) return; // 官网演示绝不污染真实应用本地存储
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        ...state,
        cacheFormat: 2,
        // hotOnly 是只为热榜临时补进来的旧帖（js/app/feed.js）；pagedIn、extra 是往前翻、搜索、足迹补进来的
        // （js/app/discovery.js）。下次打开会重新取，都不存
        posts: publicFeedCache(state.posts.filter((post) => !post.hotOnly && !post.pagedIn && !post.extra)),
        chats: [],
        blockedUsers: [],
      }));
    } catch {
      // 忽略隐私模式或配额异常
    }
  }

  function loadMessageOutbox(uid) {
    if (!uid) return [];
    try {
      const entries = JSON.parse(localStorage.getItem(OUTBOX_KEY_PREFIX + uid) || '[]');
      return Array.isArray(entries) ? entries.filter((entry) =>
        typeof entry?.id === 'string' && typeof entry.peerId === 'string' && typeof entry.text === 'string'
        && ['pending', 'failed'].includes(entry.delivery)) : [];
    } catch {
      return [];
    }
  }

  function saveMessageOutbox(uid, entries) {
    try {
      if (entries.length) localStorage.setItem(OUTBOX_KEY_PREFIX + uid, JSON.stringify(entries));
      else localStorage.removeItem(OUTBOX_KEY_PREFIX + uid);
    } catch {
      // The live chat still keeps the message available for retry.
    }
  }

  function rememberPendingMessage(uid, peerId, message) {
    if (!uid || !peerId || message.from !== 'me' || message.msgType !== 'text') return;
    const entries = loadMessageOutbox(uid);
    const entry = {
      id: message.id, peerId, text: message.text, time: message.time, delivery: message.delivery,
    };
    const index = entries.findIndex((item) => item.id === message.id);
    if (index >= 0) entries[index] = entry;
    else if (entry.delivery === 'pending') entries.push(entry);
    else return;
    saveMessageOutbox(uid, entries);
  }

  function acknowledgeSentMessages(uid, ids) {
    if (!uid || !ids.size) return;
    const entries = loadMessageOutbox(uid);
    const remaining = entries.filter((entry) => !ids.has(entry.id));
    if (remaining.length !== entries.length) saveMessageOutbox(uid, remaining);
  }

  function resetState(options = {}) {
    if (options.showcase) return createShowcaseDemoData();
    const fresh = createEmptyAppData();
    saveState(fresh);
    return fresh;
  }

  function formatRelativeTime(ts) {
    const diff = Math.max(0, Date.now() - ts);
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return '刚刚';
    if (mins < 60) return `${mins} 分钟前`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} 小时前`;
    const days = Math.floor(hours / 24);
    return `${days} 天前`;
  }

  global.CampusData = {
    CATEGORIES,
    CAMPUS_PULSE,
    HOT_SEARCHES,
    MEDIA_PRESETS,
    MEDIA_MAP,
    pickAnonAlias,
    publicFeedCache,
    loadState,
    saveState,
    loadMessageOutbox,
    rememberPendingMessage,
    acknowledgeSentMessages,
    resetState,
    formatRelativeTime,
  };
})(window);
