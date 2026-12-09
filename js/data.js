/**
 * 青柚校园墙（CampusWall）结构化数据与本地持久化模块
 * - 内置高质感 Apple 风格矢量配图（零外部图片依赖，永不裂图）
 * - 支持 7 种校园墙结构化帖子形态：动态 / 表白 / 匿名树洞 / 失物招领 / 闲置集市 / 拼车搭子 / 校园投票
 * - 内置私信会话、互动通知、校园实时速报、热搜词条与随机匿名花名生成器
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'campus_wall_lg_v2';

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
    { id: 'confess', label: '表白墙', color: 'pink' },
    { id: 'secret', label: '树洞', color: 'purple' },
    { id: 'lost', label: '失物', color: 'orange' },
    { id: 'market', label: '闲置', color: 'green' },
    { id: 'carpool', label: '拼车搭子', color: 'indigo' },
    { id: 'poll', label: '投票', color: 'blue' },
    { id: 'study', label: '互助', color: 'blue' },
  ];

  const CAMPUS_PULSE = [
    { id: 'p1', tag: '图书馆', text: '逸夫馆剩余空座 312 个（68%）', tone: 'blue', actionCat: 'study' },
    { id: 'p2', tag: '失物急寻', text: '二食堂拾获 AirPods Pro 2 待认领', tone: 'orange', actionPostId: 'post_lost_1' },
    { id: 'p3', tag: '热议投票', text: '二食堂三楼新窗口最想吃什么？', tone: 'pink', actionPostId: 'post_poll_1' },
    { id: 'p4', tag: '周末拼车', text: '周五 17:30 虹桥高铁站剩 2 座', tone: 'indigo', actionPostId: 'post_car_1' },
  ];

  const HOT_SEARCHES = [
    'AirPods', 'iPad Air', '高铁拼车', '二食堂', '西操晚霞', '408 考研', '羽毛球搭子', '三教表白'
  ];

  const ANON_NAMES = [
    '三教晚风', '南门橘猫', '银杏拾光', '逸夫四楼窗', '西操慢跑者', '北门烤冷面', '星夜自习生', '青柚气泡水'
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
        college: '计算机学院 · 大三',
        verified: true,
        avatarBg: '#007AFF',
        avatarText: '林',
        defaultAnon: false,
        anonAlias: '三教晚风 #409',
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
          author: '匿名小柚子 #207',
          college: '已校内认证',
          avatarBg: '#FF2D55',
          avatarText: '匿',
          isAnonymous: true,
          createdAt: now - 14 * 60 * 1000,
          content: '捞一下今天下午 18:40 在西操场跑道内圈穿灰白卫衣、背黑色帆布包的男生！你顺手帮我捡了掉在草坪上的校园卡，还笑着说“晚霞很配你的蓝色耳机”。当时太紧张只说了谢谢，如果你刷到这条，我可以请你喝南门那家手打柠檬茶吗？',
          tags: ['西操场', '捞人', '心动瞬间'],
          media: [MEDIA_MAP.sunset],
          meta: {
            target: '西操场 · 灰白卫衣男生',
            mood: '心跳加速',
          },
          likes: 128,
          liked: false,
          bookmarked: true,
          comments: [
            { id: 'c1', author: '西操慢跑者 #812', isAnonymous: true, time: '8 分钟前', text: '助力上墙！刚才也在西操跑圈，今天的晚霞确实绝美。', likes: 19 },
            { id: 'c2', author: '陈砚 · 经管学院', isAnonymous: false, time: '4 分钟前', text: '特征有点像我室友！！已经把截图甩寝室群里了哈哈哈', likes: 34 },
          ],
        },
        {
          id: 'post_poll_1',
          type: 'poll',
          authorId: 'u_other_2',
          author: '校园生活委员会',
          college: '官方认证服务号',
          avatarBg: '#007AFF',
          avatarText: '委',
          isAnonymous: false,
          createdAt: now - 42 * 60 * 1000,
          content: '【期末民意征集】二食堂三楼下个月准备焕新 2 个特色档口，大家最希望引入哪一类？投票结果将在本周五汇总提交后勤处，欢迎在评论区补充具体想吃的菜品！',
          tags: ['二食堂', '校园投票', '干饭指南'],
          media: [],
          meta: {
            endsIn: '剩 2 天 14 小时',
            votedOptionId: null,
            options: [
              { id: 'opt1', label: '现炒自选轻食 & 低卡健康餐', votes: 186 },
              { id: 'opt2', label: '地道潮汕牛肉粿条 / 砂锅粥', votes: 243 },
              { id: 'opt3', label: '深夜延营业（22:30）烤串与面档', votes: 319 },
              { id: 'opt4', label: '平价现磨精品咖啡与贝果吧', votes: 124 },
            ],
          },
          likes: 94,
          liked: true,
          bookmarked: false,
          comments: [
            { id: 'c3', author: '许知微 · 建筑学院', isAnonymous: false, time: '26 分钟前', text: '强烈支持深夜延营业！画完图十点出工作室真的只能吃泡面了。', likes: 41 },
          ],
        },
        {
          id: 'post_lost_1',
          type: 'lost',
          authorId: 'u_other_3',
          author: '周屿白',
          college: '电子信息学院 · 大二',
          avatarBg: '#FF9500',
          avatarText: '周',
          isAnonymous: false,
          createdAt: now - 68 * 60 * 1000,
          content: '刚才在二食堂二楼靠窗餐桌捡到一只 AirPods Pro 2 充电盒（里面有两只耳机，电量还剩 60%），盒盖内侧贴了一张很可爱的小橘猫贴纸。已经交到二食堂一楼服务台阿姨处保管，失主可私信我核对蓝牙名称后去领取！',
          tags: ['失物招领', 'AirPods', '二食堂'],
          media: [MEDIA_MAP.earbuds],
          meta: {
            lostKind: 'found', // 'lost' 寻物 | 'found' 招领
            location: '二食堂二楼靠窗区',
            area: '食堂',
            itemName: 'AirPods Pro 2 耳机',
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
          college: '设计学院 · 大四',
          avatarBg: '#34C759',
          avatarText: '沈',
          isAnonymous: false,
          createdAt: now - 115 * 60 * 1000,
          content: '毕业清仓出主力学习套装：iPad Air 5（M1 芯片 / 256G / 星光色）带二代 Apple Pencil + 类纸膜 + 磁吸保护壳。平时一直在宿舍记笔记，无磕碰无拆修，电池健康 96%，支持校内当面验机！',
          tags: ['毕业清仓', '数码闲置', '校内自提'],
          media: [MEDIA_MAP.ipad],
          meta: {
            price: 3299,
            originalPrice: 5499,
            condition: '95 新',
            category: '数码',
            campus: '东区宿舍楼下自提',
            sold: false,
          },
          likes: 53,
          liked: false,
          bookmarked: true,
          comments: [
            { id: 'c5', author: '宋嘉树 · 软件工程', isAnonymous: false, time: '1 小时前', text: '请问可以单出 Apple Pencil 吗？还是优先打包？', likes: 3 },
          ],
        },
        {
          id: 'post_car_1',
          type: 'carpool',
          authorId: 'u_other_5',
          author: '顾明朗',
          college: '机械工程 · 研一',
          avatarBg: '#5856D6',
          avatarText: '顾',
          isAnonymous: false,
          createdAt: now - 160 * 60 * 1000,
          content: '本周五（12 月 11 日）下午 17:30 从学校南门出发去虹桥高铁站，已约好商务车，人均 AA 约 ¥26。目前已有 2 位同学，再拼 2 人（大件行李可放后备箱），上车后拉小群同步车牌号！',
          tags: ['周末拼车', '虹桥高铁站', 'AA出行'],
          media: [],
          meta: {
            carpoolKind: '拼车出行',
            from: '学校南门',
            to: '虹桥高铁站',
            departTime: '周五 17:30',
            cost: '约 ¥26/人',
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
          author: '逸夫四楼窗 #904',
          college: '匿名树洞',
          avatarBg: '#AF52DE',
          avatarText: '洞',
          isAnonymous: true,
          createdAt: now - 230 * 60 * 1000,
          content: '保研差了 0.04 分滑档了，一个人在逸夫馆四楼靠窗坐到闭馆，听着外面银杏叶沙沙响突然没那么难过了。想对同样在经历低谷的陌生同学说一句：慢一点没关系，我们的路还很长，一起加油吧。',
          tags: ['深夜树洞', '互道晚安', '加油'],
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
            { id: 'c6', author: '星夜自习生 #117', isAnonymous: true, time: '2 小时前', text: '隔空抱抱你！我去年也经历过完全一样的时刻，后来考研去了更喜欢的实验室，一切都会是最好的安排。', likes: 62 },
          ],
        },
        {
          id: 'post_market_2',
          type: 'market',
          authorId: 'u_other_7',
          author: '程知行',
          college: '计算机学院 · 研一',
          avatarBg: '#34C759',
          avatarText: '程',
          isAnonymous: false,
          createdAt: now - 310 * 60 * 1000,
          content: '上岸出计算机 408 考研全套王道复习书 + 手写核心错题本 + 历年复试机试高频模板打印稿。笔记非常工整，买书免费送全套电子整理版，图书馆门口直接面交。',
          tags: ['考研资料', '408', '教材二手'],
          media: [MEDIA_MAP.coffee],
          meta: {
            price: 68,
            originalPrice: 220,
            condition: '9 成新',
            category: '教材',
            campus: '图书馆正门自提',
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
          college: '外语学院 · 大四',
          avatarBg: '#34C759',
          avatarText: '江',
          isAnonymous: false,
          createdAt: now - 420 * 60 * 1000,
          content: '出捷安特轻便通勤单车一辆，变速丝滑、刹车灵敏，刚换过防刺外胎。赠送加粗密码锁 + 前置金属车篮，西区教学楼上下课神器！',
          tags: ['校园单车', '毕业转让'],
          media: [MEDIA_MAP.bike],
          meta: {
            price: 360,
            originalPrice: 899,
            condition: '88 新',
            category: '代步',
            campus: '西区 6 号宿舍楼',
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
          college: '物理学院 · 大一',
          avatarBg: '#FF9500',
          avatarText: '陆',
          isAnonymous: false,
          createdAt: now - 490 * 60 * 1000,
          content: '急寻校园卡！今天上午第三节在第三教学楼 204 阶梯教室忘拿了，卡套是透明带一只小企鹅挂件，姓名陆*河。里面还有刚充的饭费，捡到的同学请联系我，必请奶茶感谢！',
          tags: ['急寻校园卡', '三教'],
          media: [],
          meta: {
            lostKind: 'lost',
            location: '第三教学楼 204',
            area: '教学楼',
            itemName: '校园一卡通（企鹅卡套）',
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
          college: '体育与健康 · 大三',
          avatarBg: '#5856D6',
          avatarText: '唐',
          isAnonymous: false,
          createdAt: now - 540 * 60 * 1000,
          content: '今晚 19:30 综合体育馆 3 号场地约羽毛球双打！已经订好两小时场子，自带胜利比赛球，水平不限（能拉高远球就行），球费场地费 AA 约 ¥15，欢迎萌新和搭子来出汗！',
          tags: ['羽毛球搭子', '体育馆', '运动打卡'],
          media: [],
          meta: {
            carpoolKind: '运动搭子',
            from: '综合体育馆',
            to: '3 号羽毛球场',
            departTime: '今晚 19:30',
            cost: 'AA ¥15/人',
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
          author: '南门萌宠观察团',
          college: '学生社团认证',
          avatarBg: '#007AFF',
          avatarText: '萌',
          isAnonymous: false,
          createdAt: now - 620 * 60 * 1000,
          content: '【学习与校园小贴士】期末周逸夫馆 24 小时自习室将于下周一正式开放，需在校园服务小程序提前 1 天预约。顺便播报：南门胖橘已完成冬季绝育与疫苗复查，大家投喂时请勿喂含盐火腿肠哦～',
          tags: ['期末自习', '图书馆攻略', '校园萌宠'],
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
          peerCollege: '设计学院 · 大四',
          avatarBg: '#34C759',
          avatarText: '沈',
          unread: 1,
          contextBadge: '闲置 · iPad Air 5 套装 ¥3299',
          messages: [
            { id: 'm1', from: 'peer', text: '同学你好呀，iPad Air 5 还在的，今晚或者明天中午都可以东区当面看机！', time: '14:22' },
          ],
        },
        {
          id: 'chat_2',
          peerName: '周屿白',
          peerCollege: '电子信息学院 · 大二',
          avatarBg: '#FF9500',
          avatarText: '周',
          unread: 0,
          contextBadge: '失物招领 · AirPods Pro 2',
          messages: [
            { id: 'm2', from: 'me', text: '学长太感谢了！我室友好像丢的就是这个，我先让他核对一下贴纸。', time: '13:08' },
            { id: 'm3', from: 'peer', text: '没问题，东西我已经稳妥放在二食堂一楼服务台了，随时找我确认～', time: '13:11' },
          ],
        },
        {
          id: 'chat_3',
          peerName: '校园墙小助手',
          peerCollege: '官方服务',
          avatarBg: '#007AFF',
          avatarText: '柚',
          unread: 1,
          contextBadge: '校园卡认证 · 实名与匿名双身份已开启',
          messages: [
            { id: 'm4', from: 'peer', text: '欢迎来到青柚校园墙（Liquid Glass 版）！你可以随时在「我的」切换深浅主题、WebGL2 液态折射档位与默认匿名身份。', time: '09:00' },
          ],
        },
      ],
      notifications: [
        { id: 'n1', icon: 'heart', color: 'pink', text: '陈砚 赞了你收藏的表白墙动态', time: '5 分钟前', unread: true },
        { id: 'n2', icon: 'comment', color: 'blue', text: '许知微 回复了「二食堂三楼新窗口」投票讨论', time: '26 分钟前', unread: true },
        { id: 'n3', icon: 'sparkle', color: 'green', text: '你的校园身份认证已通过（计算机学院 · 大三）', time: '今天 08:30', unread: false },
      ],
    };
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
      return parsed;
    } catch {
      return createEmptyAppData();
    }
  }

  function saveState(state, options = {}) {
    if (options.showcase) return; // 官网演示绝不污染真实应用本地存储
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // 忽略隐私模式或配额异常
    }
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
    loadState,
    saveState,
    resetState,
    formatRelativeTime,
  };
})(window);
