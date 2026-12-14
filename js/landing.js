/**
 * 纸飞机校园墙（子华 × 三彩 × 一初 × 四初）官网交互：
 * - 等比例无交互轻量动画演示舞台（零 iframe，首屏瞬开）
 * - 支持左侧章节切换与下方 8 大功能卡片一键跳转专属动画演示
 * - 下载中心、滚动渐显、主题切换
 */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const viewport = $('#demoViewport');
  const stage = $('#demoStage');
  const caption = $('#demoCaption');
  const chapterList = $('#chapterList');
  const THEME_KEY = 'campus_wall_site_theme';

  let siteTheme = localStorage.getItem(THEME_KEY) ||
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  // ─── 390×844 等比例自适应缩放（保证桌面与手机端严丝合缝） ─────
  function syncDemoScale() {
    if (!viewport || !stage) return;
    const rect = viewport.getBoundingClientRect();
    if (!rect.width) return;
    const scale = rect.width / 390;
    stage.style.setProperty('--demo-scale', scale.toFixed(4));
  }
  if (viewport && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncDemoScale).observe(viewport);
  }
  window.addEventListener('resize', syncDemoScale, { passive: true });

  // ─── 底部通用迷你液态玻璃 Dock ───────────────────────────────
  function renderDock(activeTab) {
    const items = [
      { id: 'feed', icon: '✈️', label: '广场' },
      { id: 'hub', icon: '🛍️', label: '集市' },
      { id: 'plus', plus: true },
      { id: 'ai', icon: '🐋', label: '大肥鱼' },
      { id: 'me', icon: '🔔', label: '通知' },
    ];
    return `
      <div class="dm-dock">
        ${items
          .map((it) =>
            it.plus
              ? `<div class="dm-dock-item"><span class="dm-dock-plus">＋</span></div>`
              : `<div class="dm-dock-item ${activeTab === it.id ? 'active' : ''}"><span>${it.icon}</span><span>${it.label}</span></div>`
          )
          .join('')}
      </div>
    `;
  }

  function renderHeader(title, pillHtml) {
    return `
      <div class="dm-safe-top"></div>
      <div class="dm-topbar">
        <div class="dm-top-left">
          <img class="dm-mini-avatar" src="icons/icon-192.png" alt="" />
          <span class="dm-top-title">${title}</span>
        </div>
        <span class="dm-top-pill">${pillHtml}</span>
      </div>
    `;
  }

  const FOUR_EMBLEMS = `
    <span class="dm-emblem-row">
      <img src="icons/school-zihua.png" alt="" />
      <img src="icons/school-sancai.png" alt="" />
      <img src="icons/school-yichu.png" alt="" />
      <img src="icons/school-sichu.png" alt="" />
    </span>
    <span>四校联校</span>
  `;

  // ─── 9 套专属轻量动画场景 ────────────────────────────────────
  const SCENES = {
    feed: {
      name: '四校联校广场',
      caption: '一键切换子华 / 三彩 / 一初 / 四校动态流',
      duration: 5000,
      themeClass: '',
      render: () => `
        ${renderHeader('纸飞机', FOUR_EMBLEMS)}
        <div class="dm-body">
          <div class="dm-school-chips" id="dmSchoolChips">
            <span class="dm-chip active" data-sc="all">全部四校</span>
            <span class="dm-chip" data-sc="zihua"><img src="icons/school-zihua.png" alt="" />子华</span>
            <span class="dm-chip" data-sc="sancai"><img src="icons/school-sancai.png" alt="" />三彩</span>
            <span class="dm-chip" data-sc="yichu"><img src="icons/school-yichu.png" alt="" />一初</span>
            <span class="dm-chip" data-sc="sichu"><img src="icons/school-sichu.png" alt="" />四初</span>
          </div>
          <div class="dm-feed-track" id="dmFeedTrack">
            <article class="dm-card">
              <div class="dm-card-head">
                <div class="dm-author">
                  <span class="dm-av"><img src="icons/icon-192.png" alt="" /></span>
                  <div class="dm-name-wrap">
                    <span class="dm-name-row">纸飞机官方 <span class="dm-official-seal">❄️🌸 樱雪の恋花</span></span>
                    <span class="dm-meta">刚刚 · 官方公告</span>
                  </div>
                </div>
                <span class="dm-badge blue">置顶</span>
              </div>
              <p class="dm-text">欢迎巩义一初、四初新同学加入！现在支持四校专属校徽认证、热榜分校筛选与跨校互动啦 ✈️</p>
              <div class="dm-actions">
                <span class="dm-act-pill" id="dmFeedLike">❤️ <b id="dmFeedLikeNum">128</b></span>
                <span>💬 36</span>
                <span>↗ 分享卡片</span>
              </div>
            </article>
            <article class="dm-card">
              <div class="dm-card-head">
                <div class="dm-author">
                  <span class="dm-av" style="background:linear-gradient(135deg,#0ea5e9,#2563eb)">林</span>
                  <div class="dm-name-wrap">
                    <span class="dm-name-row">林同学 <span class="dm-school-tag"><img src="icons/school-zihua.png" alt="" />子华中学</span></span>
                    <span class="dm-meta">5 分钟前 · 日常</span>
                  </div>
                </div>
              </div>
              <p class="dm-text">晚自习下课操场边的晚霞绝了，三彩和一初那边今天也能看到同款粉紫色天空吗？</p>
              <div class="dm-actions">
                <span class="dm-act-pill">❤️ 42</span>
                <span>💬 11</span>
                <span>⭐ 收藏</span>
              </div>
            </article>
            <article class="dm-card">
              <div class="dm-card-head">
                <div class="dm-author">
                  <span class="dm-av" style="background:linear-gradient(135deg,#10b981,#059669)">夏</span>
                  <div class="dm-name-wrap">
                    <span class="dm-name-row">夏末 <span class="dm-school-tag"><img src="icons/school-yichu.png" alt="" />第一初中</span></span>
                    <span class="dm-meta">12 分钟前 · 课业互助</span>
                  </div>
                </div>
              </div>
              <p class="dm-text">整理了一份九年级物理电学实验易错点，四校同学有需要的评论区扣 1 发你！</p>
              <div class="dm-actions">
                <span class="dm-act-pill">❤️ 67</span>
                <span>💬 29</span>
                <span>↗ 转发</span>
              </div>
            </article>
          </div>
        </div>
        <div class="dm-finger" id="dmFinger" style="left:118px;top:124px"></div>
        ${renderDock('feed')}
      `,
      animate: (root, schedule) => {
        const finger = $('#dmFinger', root);
        const chips = $$('.dm-chip', root);
        const track = $('#dmFeedTrack', root);
        const likeBtn = $('#dmFeedLike', root);
        const likeNum = $('#dmFeedLikeNum', root);

        schedule(450, () => {
          finger.classList.add('show');
          finger.style.left = '128px';
          finger.style.top = '122px';
        });
        schedule(1050, () => {
          finger.classList.add('tap');
          chips.forEach((c) => c.classList.toggle('active', c.dataset.sc === 'zihua'));
        });
        schedule(1400, () => {
          finger.classList.remove('tap');
          finger.style.left = '66px';
          finger.style.top = '322px';
        });
        schedule(2100, () => {
          finger.classList.add('tap');
          likeBtn.classList.add('lit-pink');
          likeNum.textContent = '129';
        });
        schedule(2500, () => {
          finger.classList.remove('tap', 'show');
          track.style.transform = 'translateY(-150px)';
        });
        schedule(3900, () => {
          track.style.transform = 'translateY(0)';
          chips.forEach((c) => c.classList.toggle('active', c.dataset.sc === 'all'));
        });
      },
    },

    confess: {
      name: '表白墙',
      caption: '表白墙 · 捞人特征卡与心动瞬间',
      duration: 4600,
      themeClass: '',
      render: () => `
        ${renderHeader('表白墙', '💘 心动频道')}
        <div class="dm-body">
          <article class="dm-card dm-confess-card">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#ff2d55,#fb7185)">匿</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">心动纸条 <span class="dm-school-tag"><img src="icons/school-zihua.png" alt="" />子华中学</span></span>
                  <span class="dm-meta">3 分钟前 · 实名/匿名可选</span>
                </div>
              </div>
              <span class="dm-badge pink">💘 捞人</span>
            </div>
            <div class="dm-feature-tags">
              <span>📍 子华校门东侧</span>
              <span>🧥 浅灰卫衣</span>
              <span>🎒 蓝色书包</span>
            </div>
            <p class="dm-text">今天放学在路口帮我扶起倒掉的自行车，还没来得及认真说谢谢你就骑远啦，想请你喝杯柠檬水～</p>
            <div class="dm-actions">
              <span class="dm-act-pill" id="dmHeartPill">💗 心动 <b id="dmHeartNum">52</b></span>
              <span>💬 14 条助攻</span>
              <span>✈️ 传纸条</span>
            </div>
          </article>
          <article class="dm-card" id="dmConfessReply" style="opacity:0;transform:translateY(16px)">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#6366f1,#8b5cf6)">助</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">热心同学 <span class="dm-school-tag"><img src="icons/school-sancai.png" alt="" />三彩实验</span></span>
                  <span class="dm-meta">刚刚 · 评论助攻</span>
                </div>
              </div>
            </div>
            <p class="dm-text">我知道他！已经把这条表白分享卡片转给他本人啦，祝双向奔赴 🎉</p>
          </article>
          <div class="dm-float-pop" id="dmHeartPop">💗 心动 +1</div>
        </div>
        <div class="dm-finger" id="dmFinger" style="left:86px;top:352px"></div>
        ${renderDock('feed')}
      `,
      animate: (root, schedule) => {
        const finger = $('#dmFinger', root);
        const pill = $('#dmHeartPill', root);
        const num = $('#dmHeartNum', root);
        const pop = $('#dmHeartPop', root);
        const reply = $('#dmConfessReply', root);

        schedule(550, () => finger.classList.add('show'));
        schedule(1200, () => {
          finger.classList.add('tap');
          pill.classList.add('lit-pink');
          num.textContent = '53';
          pop.classList.add('show');
        });
        schedule(1650, () => finger.classList.remove('tap', 'show'));
        schedule(2200, () => {
          reply.style.opacity = '1';
          reply.style.transform = 'none';
        });
      },
    },

    secret: {
      name: '匿名树洞',
      caption: '匿名树洞 · 送出一次温暖的「隔空抱抱」',
      duration: 4600,
      themeClass: 'dm-theme-secret',
      render: () => `
        ${renderHeader('匿名树洞', '🌙 晚安电台')}
        <div class="dm-body">
          <article class="dm-card">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#6366f1,#a855f7)">🌙</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">匿名同学 #042</span>
                  <span class="dm-meta">22:18 · 四校星夜树洞</span>
                </div>
              </div>
              <span class="dm-badge purple">已隐藏身份</span>
            </div>
            <p class="dm-text">这次月考数学最后一道大题差一步没算出来，有点小难过。不过吹着晚风回宿舍的路上突然觉得，下次一定能拿下它。</p>
            <div class="dm-actions">
              <span class="dm-act-pill" id="dmHugBtn" style="background:rgba(255,255,255,0.12);color:#e2e8f0">🫂 隔空抱抱 <b id="dmHugNum">18</b></span>
              <span style="color:rgba(226,232,240,0.7)">💬 9 句鼓励</span>
            </div>
          </article>
          <article class="dm-card" id="dmHugReply" style="opacity:0;transform:translateY(14px)">
            <p class="dm-text">✨ 匿名同学 #109：四初同届路过给你抱抱！大题只差一步说明思路全对啦，下次肯定满分！</p>
          </article>
          <div class="dm-float-pop warm" id="dmHugPop" style="top:248px">🫂 隔空抱抱 +1</div>
        </div>
        <div class="dm-finger" id="dmFinger" style="left:108px;top:314px"></div>
        ${renderDock('feed')}
      `,
      animate: (root, schedule) => {
        const finger = $('#dmFinger', root);
        const hugBtn = $('#dmHugBtn', root);
        const hugNum = $('#dmHugNum', root);
        const hugPop = $('#dmHugPop', root);
        const reply = $('#dmHugReply', root);

        schedule(550, () => finger.classList.add('show'));
        schedule(1200, () => {
          finger.classList.add('tap');
          hugBtn.classList.add('lit-warm');
          hugNum.textContent = '19';
          hugPop.classList.add('show');
        });
        schedule(1650, () => finger.classList.remove('tap', 'show'));
        schedule(2250, () => {
          reply.style.opacity = '1';
          reply.style.transform = 'none';
        });
      },
    },

    lost: {
      name: '失物招领',
      caption: '失物招领 · 寻物/招领一键标记「已找回」',
      duration: 4600,
      themeClass: '',
      render: () => `
        ${renderHeader('失物招领', '🔍 四校互助')}
        <div class="dm-body">
          <div class="dm-school-chips">
            <span class="dm-chip active">全部</span>
            <span class="dm-chip">🟠 寻物启事</span>
            <span class="dm-chip">🟢 失物招领</span>
          </div>
          <article class="dm-card" id="dmLostCard">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#f59e0b,#ea580c)">陈</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">陈同学 <span class="dm-school-tag"><img src="icons/school-yichu.png" alt="" />第一初中</span></span>
                  <span class="dm-meta">20 分钟前 · 一初操场看台</span>
                </div>
              </div>
              <span class="dm-badge amber" id="dmLostStatus">招领中</span>
            </div>
            <p class="dm-text">在钟楼下方篮球场旁捡到一张蓝色校园卡和一串小熊钥匙扣，已暂存门卫室，失主快私信来认领！</p>
            <div class="dm-actions">
              <span class="dm-act-pill" id="dmLostAction">✓ 标记已找回</span>
              <span>📩 私信认领</span>
            </div>
          </article>
          <article class="dm-card">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#3b82f6,#1d4ed8)">周</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">周同学 <span class="dm-school-tag"><img src="icons/school-sichu.png" alt="" />第四初中</span></span>
                  <span class="dm-meta">1 小时前 · 教学楼三楼</span>
                </div>
              </div>
              <span class="dm-badge blue">寻物</span>
            </div>
            <p class="dm-text">求问有同学看到一只透明磨砂保温杯吗，杯身贴了白色小猫贴纸，感谢大家！</p>
          </article>
        </div>
        <div class="dm-toast-banner" id="dmLostToast">✅ 状态已更新为「已找回」，感谢热心同学！</div>
        <div class="dm-finger" id="dmFinger" style="left:98px;top:336px"></div>
        ${renderDock('hub')}
      `,
      animate: (root, schedule) => {
        const finger = $('#dmFinger', root);
        const status = $('#dmLostStatus', root);
        const action = $('#dmLostAction', root);
        const toast = $('#dmLostToast', root);

        schedule(650, () => finger.classList.add('show'));
        schedule(1350, () => {
          finger.classList.add('tap');
          status.className = 'dm-badge green';
          status.textContent = '✓ 已找回';
          action.classList.add('lit-green');
          action.textContent = '🎉 已物归原主';
          toast.classList.add('show');
        });
        schedule(1800, () => finger.classList.remove('tap', 'show'));
        schedule(3800, () => toast.classList.remove('show'));
      },
    },

    market: {
      name: '闲置集市',
      caption: '闲置集市 · 双列瀑布流带商品卡片直达私信',
      duration: 4600,
      themeClass: '',
      render: () => `
        ${renderHeader('闲置集市', '🛍️ 四校同城')}
        <div class="dm-body">
          <div class="dm-market-grid" id="dmMarketGrid">
            <div class="dm-item-card">
              <div class="dm-item-cover" style="background:linear-gradient(135deg,#e0f2fe,#dbeafe)">📚</div>
              <div class="dm-item-info">
                <div class="dm-item-title">九年级手写错题本全套</div>
                <span class="dm-meta">子华 · 95 新</span>
                <div class="dm-item-foot">
                  <span class="dm-price">¥15</span>
                  <span class="dm-ask-chip" id="dmMarketAsk">问问</span>
                </div>
              </div>
            </div>
            <div class="dm-item-card">
              <div class="dm-item-cover" style="background:linear-gradient(135deg,#fef3c7,#ffedd5)">🧮</div>
              <div class="dm-item-info">
                <div class="dm-item-title">卡西欧科学计算器</div>
                <span class="dm-meta">三彩 · 盒说全</span>
                <div class="dm-item-foot">
                  <span class="dm-price">¥45</span>
                  <span class="dm-ask-chip">问问</span>
                </div>
              </div>
            </div>
            <div class="dm-item-card">
              <div class="dm-item-cover" style="background:linear-gradient(135deg,#dcfce7,#d1fae5)">🏸</div>
              <div class="dm-item-info">
                <div class="dm-item-title">碳素羽毛球拍一对</div>
                <span class="dm-meta">一初 · 送拍包</span>
                <div class="dm-item-foot">
                  <span class="dm-price">¥38</span>
                  <span class="dm-ask-chip">问问</span>
                </div>
              </div>
            </div>
            <div class="dm-item-card sold">
              <div class="dm-item-cover" style="background:linear-gradient(135deg,#f1f5f9,#e2e8f0)">💡</div>
              <div class="dm-item-info">
                <div class="dm-item-title">宿舍护眼折叠台灯</div>
                <span class="dm-meta">四初 · 已置灰</span>
                <div class="dm-item-foot">
                  <span class="dm-price" style="color:#64748b">已出</span>
                  <span class="dm-ask-chip" style="opacity:0.5">结束</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="dm-toast-banner" id="dmMarketToast">🛍️ 已携带「错题本全套 ¥15」卡片打开 1V1 私信</div>
        <div class="dm-finger" id="dmFinger" style="left:156px;top:270px"></div>
        ${renderDock('hub')}
      `,
      animate: (root, schedule) => {
        const finger = $('#dmFinger', root);
        const grid = $('#dmMarketGrid', root);
        const ask = $('#dmMarketAsk', root);
        const toast = $('#dmMarketToast', root);

        schedule(550, () => finger.classList.add('show'));
        schedule(1200, () => {
          finger.classList.add('tap');
          ask.style.background = 'var(--hig-blue)';
          ask.style.color = '#fff';
          toast.classList.add('show');
        });
        schedule(1650, () => finger.classList.remove('tap', 'show'));
        schedule(2500, () => {
          grid.style.transform = 'translateY(-48px)';
        });
        schedule(3800, () => {
          grid.style.transform = 'translateY(0)';
          toast.classList.remove('show');
        });
      },
    },

    carpool: {
      name: '拼车搭子',
      caption: '拼车搭子 · 实时余座点阵，上车自动建私信',
      duration: 4600,
      themeClass: '',
      render: () => `
        ${renderHeader('拼车搭子', '🚗 放学拼车')}
        <div class="dm-body">
          <article class="dm-card">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#0284c7,#38bdf8)">赵</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">赵同学 <span class="dm-school-tag"><img src="icons/school-sancai.png" alt="" />三彩实验</span></span>
                  <span class="dm-meta">周五 17:40 出发 · 均摊约 ¥6</span>
                </div>
              </div>
              <span class="dm-badge blue" id="dmCarBadge">余 1 座</span>
            </div>
            <div class="dm-route-box">
              <span>三彩东门</span>
              <span style="color:var(--hig-blue)">───✈───▶</span>
              <span>巩义市区</span>
            </div>
            <div class="dm-seats">
              <span class="dm-seat-dot filled">✓</span>
              <span class="dm-seat-dot filled">✓</span>
              <span class="dm-seat-dot filled">✓</span>
              <span class="dm-seat-dot" id="dmSeat4">+</span>
              <span class="dm-meta" id="dmSeatText" style="margin-left:auto">当前 3 / 4 座</span>
            </div>
            <div class="dm-actions">
              <span class="dm-act-pill" id="dmJoinBtn" style="background:rgba(0,122,255,0.14);color:var(--hig-blue)">🚗 我要上车</span>
              <span>💬 自动建私信</span>
            </div>
          </article>
          <article class="dm-card">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#10b981,#14b8a6)">许</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">许同学 <span class="dm-school-tag"><img src="icons/school-sichu.png" alt="" />第四初中</span></span>
                  <span class="dm-meta">周六 09:00 · 图书馆学习搭子</span>
                </div>
              </div>
              <span class="dm-badge green">余 2 座</span>
            </div>
            <p class="dm-text">周六上午去市图书馆写作业，顺路可一起打车拼一下～</p>
          </article>
        </div>
        <div class="dm-toast-banner" id="dmCarToast">🚗 占座成功！已自动建立同行私信会话</div>
        <div class="dm-finger" id="dmFinger" style="left:92px;top:338px"></div>
        ${renderDock('hub')}
      `,
      animate: (root, schedule) => {
        const finger = $('#dmFinger', root);
        const seat4 = $('#dmSeat4', root);
        const seatText = $('#dmSeatText', root);
        const badge = $('#dmCarBadge', root);
        const joinBtn = $('#dmJoinBtn', root);
        const toast = $('#dmCarToast', root);

        schedule(600, () => finger.classList.add('show'));
        schedule(1300, () => {
          finger.classList.add('tap');
          seat4.classList.add('filled');
          seat4.textContent = '✓';
          seatText.textContent = '已满 4 / 4 座';
          badge.className = 'dm-badge green';
          badge.textContent = '已成行';
          joinBtn.classList.add('lit-blue');
          joinBtn.textContent = '✓ 已上车';
          toast.classList.add('show');
        });
        schedule(1750, () => finger.classList.remove('tap', 'show'));
        schedule(3900, () => toast.classList.remove('show'));
      },
    },

    poll: {
      name: '校园投票',
      caption: '校园投票 · 点选即展开弹性进度条',
      duration: 4600,
      themeClass: '',
      render: () => `
        ${renderHeader('校园投票', '📊 实时统计')}
        <div class="dm-body">
          <article class="dm-card" id="dmPollCard">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av"><img src="icons/icon-192.png" alt="" /></span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">四校联谊企划 <span class="dm-official-seal">官方投票</span></span>
                  <span class="dm-meta">已有 <b id="dmPollCount">218</b> 名四校同学参与</span>
                </div>
              </div>
              <span class="dm-badge blue">进行中</span>
            </div>
            <p class="dm-text" style="font-weight:700;font-size:15px">周五放学四校线上主题活动，你最想参加哪一个？</p>
            <div class="dm-poll-list">
              <div class="dm-poll-opt" id="dmPollOpt1">
                <span class="dm-poll-fill" data-w="58%"></span>
                <span>🎵 校园点歌台 · 晚风歌单</span>
                <span class="dm-poll-pct tabular-nums">58%</span>
              </div>
              <div class="dm-poll-opt" id="dmPollOpt2">
                <span class="dm-poll-fill" data-w="27%"></span>
                <span>📸 四校摄影大赛 · 校园一角</span>
                <span class="dm-poll-pct tabular-nums">27%</span>
              </div>
              <div class="dm-poll-opt" id="dmPollOpt3">
                <span class="dm-poll-fill" data-w="15%"></span>
                <span>🎮 断链小游戏 · 四校积分榜</span>
                <span class="dm-poll-pct tabular-nums">15%</span>
              </div>
            </div>
          </article>
        </div>
        <div class="dm-finger" id="dmFinger" style="left:168px;top:276px"></div>
        ${renderDock('feed')}
      `,
      animate: (root, schedule) => {
        const finger = $('#dmFinger', root);
        const card = $('#dmPollCard', root);
        const opt1 = $('#dmPollOpt1', root);
        const count = $('#dmPollCount', root);
        const fills = $$('.dm-poll-fill', root);

        schedule(550, () => finger.classList.add('show'));
        schedule(1250, () => {
          finger.classList.add('tap');
          opt1.classList.add('chosen');
          card.classList.add('dm-voted');
          count.textContent = '219';
          fills.forEach((f) => {
            f.style.width = f.dataset.w;
          });
        });
        schedule(1700, () => finger.classList.remove('tap', 'show'));
      },
    },

    ai: {
      name: '蓝色大肥鱼（大模型）',
      caption: '蓝色大肥鱼 · DeepSeek 大模型文字陪伴与答疑',
      duration: 5000,
      themeClass: 'dm-theme-ai',
      render: () => `
        ${renderHeader('蓝色大肥鱼', 'DeepSeek 大模型')}
        <div class="dm-body">
          <div class="dm-ai-hero">
            <img src="icons/blue-fat-fish.png?v=2.7.1" alt="蓝色大肥鱼" />
            <div>
              <div style="font-size:14.5px;font-weight:800">蓝色大肥鱼 · 智能陪伴</div>
              <div class="dm-meta">非普通聊天机器人 · 会话 1/3 · 额度充足</div>
            </div>
          </div>
          <div class="dm-chat-stack">
            <div class="dm-bubble user" id="dmAiUser" style="opacity:0;transform:translateY(10px)">
              明天初三数学二次函数压轴题总丢分，帮我总结 3 个必考套路！
            </div>
            <div class="dm-bubble ai" id="dmAiReply" style="opacity:0;transform:translateY(10px)">
              <strong style="color:#0284c7">🐋 蓝色大肥鱼：</strong>
              <span id="dmAiStream">正在思考…</span><span class="dm-ai-caret"></span>
            </div>
          </div>
          <div class="dm-ai-composer">
            <span>问点学习、树洞或校园日常…</span>
            <span class="dm-plane-btn">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4Z"/></svg>
            </span>
          </div>
        </div>
        ${renderDock('ai')}
      `,
      animate: (root, schedule) => {
        const userMsg = $('#dmAiUser', root);
        const aiReply = $('#dmAiReply', root);
        const stream = $('#dmAiStream', root);
        const fullText =
          '别慌！考前盯紧这 3 招：① 先画草图定顶点与对称轴；② 面积最值用「铅垂高 × 水平宽 ÷ 2」；③ 存在性问题分坐标设点列方程，稳拿步骤分！';

        schedule(350, () => {
          userMsg.style.transition = 'opacity 0.35s ease, transform 0.4s var(--lg-spring)';
          userMsg.style.opacity = '1';
          userMsg.style.transform = 'none';
        });
        schedule(950, () => {
          aiReply.style.transition = 'opacity 0.35s ease, transform 0.4s var(--lg-spring)';
          aiReply.style.opacity = '1';
          aiReply.style.transform = 'none';
        });
        // 轻量逐段流式打字动画（仅 16 帧更新，低开销零卡顿）
        const steps = 16;
        for (let k = 1; k <= steps; k++) {
          schedule(1350 + k * 145, () => {
            const len = Math.round((fullText.length * k) / steps);
            stream.textContent = fullText.slice(0, len);
          });
        }
      },
    },

    social: {
      name: 'X 风格交互与好友圈',
      caption: 'X 风格通知流 · 后台消息横幅与深空暗黑材质',
      duration: 4800,
      themeClass: 'dm-theme-dark-preview',
      render: () => `
        ${renderHeader('通知与好友', '🔔 X 风格互动')}
        <div class="dm-body">
          <article class="dm-card" id="dmNoti1">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#0ea5e9,#2563eb)">✓</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">专属称号已点亮 <span class="dm-badge blue">大肥鱼蓝标</span></span>
                  <span class="dm-meta">刚刚 · 点击直达个人名片</span>
                </div>
              </div>
            </div>
            <p class="dm-text">你的「大肥鱼 Plus」蓝标称号已自动佩戴在昵称右侧，可在个人中心随时切换展示。</p>
          </article>
          <article class="dm-card" id="dmNoti2">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#ec4899,#f43f5e)">苏</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">苏同学 · 申请加你好友</span>
                  <span class="dm-meta">2 分钟前 · 三彩实验</span>
                </div>
              </div>
              <span class="dm-act-pill" id="dmAcceptFriend" style="background:rgba(56,189,248,0.18);color:#38bdf8">同意</span>
            </div>
            <p class="dm-text">同是三彩初三的！加个好友周末一起去操场打球呀 🏀</p>
          </article>
          <article class="dm-card">
            <div class="dm-card-head">
              <div class="dm-author">
                <span class="dm-av" style="background:linear-gradient(135deg,#8b5cf6,#6366f1)">💬</span>
                <div class="dm-name-wrap">
                  <span class="dm-name-row">通知点击直达原帖</span>
                  <span class="dm-meta">边缘右滑返回 · 震动微音效可自定义</span>
                </div>
              </div>
            </div>
          </article>
        </div>
        <div class="dm-toast-banner" id="dmPushBanner">✈️ 新私信 · 苏同学：太好了，周六见！</div>
        <div class="dm-finger" id="dmFinger" style="left:318px;top:292px"></div>
        ${renderDock('me')}
      `,
      animate: (root, schedule) => {
        const finger = $('#dmFinger', root);
        const acceptBtn = $('#dmAcceptFriend', root);
        const pushBanner = $('#dmPushBanner', root);

        schedule(650, () => finger.classList.add('show'));
        schedule(1350, () => {
          finger.classList.add('tap');
          acceptBtn.classList.add('lit-green');
          acceptBtn.textContent = '✓ 已成好友';
        });
        schedule(1800, () => finger.classList.remove('tap', 'show'));
        schedule(2250, () => pushBanner.classList.add('show'));
        schedule(4200, () => pushBanner.classList.remove('show'));
      },
    },
  };

  // ─── 左侧章节列表（覆盖核心场景，自动轮播） ──────────────────
  const CHAPTERS = [
    { key: 'feed', title: '四校联校广场 · 分校筛选', duration: 5000 },
    { key: 'confess', title: '表白墙 · 捞人特征卡与心动', duration: 4600 },
    { key: 'poll', title: '校园投票 · 弹性进度展开', duration: 4600 },
    { key: 'market', title: '闲置集市 · 双列瀑布流', duration: 4600 },
    { key: 'carpool', title: '拼车搭子 · 实时余座建群', duration: 4600 },
    { key: 'ai', title: '蓝色大肥鱼 · DeepSeek 大模型', duration: 5000 },
    { key: 'social', title: 'X 风格通知 · 好友私信与深空', duration: 4800 },
  ];

  let chapterIdx = 0;
  let activeSceneKey = CHAPTERS[0].key;
  let timers = [];
  let paused = false;
  let lockedFeatureKey = null;

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function schedule(ms, fn) {
    timers.push(setTimeout(fn, ms));
  }

  function renderChapters() {
    chapterList.innerHTML = CHAPTERS.map(
      (c, i) => `
      <li class="chapter-item ${!lockedFeatureKey && i === chapterIdx ? 'active' : ''}" data-chapter="${i}" style="--chapter-ms:${c.duration}ms">
        <span class="chapter-idx">${i + 1}</span>
        <span>${c.title}</span>
        <span class="chapter-progress"></span>
      </li>`
    ).join('');
  }

  function mountScene(sceneKey, customCaption) {
    const scene = SCENES[sceneKey] || SCENES.feed;
    activeSceneKey = sceneKey;
    if (!stage) return;

    stage.className = `demo-stage-390 ${scene.themeClass || ''}`.trim();
    const screenEl = viewport && viewport.closest('.device-screen');
    if (screenEl) {
      const isDarkScene =
        scene.themeClass === 'dm-theme-secret' || scene.themeClass === 'dm-theme-dark-preview';
      screenEl.classList.toggle('is-dark-scene', isDarkScene);
    }
    stage.innerHTML = scene.render();
    syncDemoScale();

    if (caption) {
      caption.textContent = customCaption || scene.caption;
    }

    if (typeof scene.animate === 'function') {
      scene.animate(stage, schedule);
    }
  }

  function playChapter(i) {
    clearTimers();
    lockedFeatureKey = null;
    chapterIdx = (i + CHAPTERS.length) % CHAPTERS.length;
    const ch = CHAPTERS[chapterIdx];
    renderChapters();
    mountScene(ch.key);

    if (!paused) {
      schedule(ch.duration, () => playChapter(chapterIdx + 1));
    }
  }

  // 点击下方功能卡片 → 切入专属演示并循环播放该场景，点击「继续」恢复全章节轮播
  function playDedicatedFeature(sceneKey, label) {
    const scene = SCENES[sceneKey];
    if (!scene) return;
    clearTimers();
    lockedFeatureKey = sceneKey;
    paused = true;
    document.body.classList.add('demo-paused');
    $('#demoToggleIcon').textContent = '▶';
    $('#demoToggleText').textContent = '轮播';

    const matchIdx = CHAPTERS.findIndex((c) => c.key === sceneKey);
    if (matchIdx >= 0) chapterIdx = matchIdx;
    renderChapters();

    const cap = `专属演示 · ${label || scene.name}（点「轮播」恢复自动切换）`;
    mountScene(sceneKey, cap);
    // 专属演示循环重放，方便反复观看动效细节
    schedule(scene.duration + 500, () => {
      if (lockedFeatureKey === sceneKey) {
        playDedicatedFeature(sceneKey, label);
      }
    });
  }

  function setPaused(next) {
    paused = next;
    document.body.classList.toggle('demo-paused', paused);
    $('#demoToggleIcon').textContent = paused ? '▶' : '❚❚';
    $('#demoToggleText').textContent = paused ? '继续' : '暂停';
    if (paused) {
      clearTimers();
      lockedFeatureKey = null;
      caption.textContent = '演示已暂停 · 点击「继续」或任意章节切换';
    } else {
      lockedFeatureKey = null;
      playChapter((chapterIdx + 1) % CHAPTERS.length);
    }
  }

  chapterList.addEventListener('click', (e) => {
    const item = e.target.closest('[data-chapter]');
    if (!item) return;
    paused = false;
    lockedFeatureKey = null;
    document.body.classList.remove('demo-paused');
    $('#demoToggleIcon').textContent = '❚❚';
    $('#demoToggleText').textContent = '暂停';
    playChapter(Number(item.dataset.chapter));
  });

  $('#demoToggleBtn').addEventListener('click', () => {
    if (lockedFeatureKey) {
      // 从专属卡片演示一键恢复自动轮播
      paused = false;
      lockedFeatureKey = null;
      document.body.classList.remove('demo-paused');
      $('#demoToggleIcon').textContent = '❚❚';
      $('#demoToggleText').textContent = '暂停';
      playChapter(chapterIdx + 1);
      return;
    }
    setPaused(!paused);
  });

  // 所有功能卡片一键平滑跳转至对应专属动画演示
  $$('[data-demo-jump]').forEach((card) => {
    card.addEventListener('click', () => {
      const kind = card.dataset.demoJump;
      const titleEl = card.querySelector('h3');
      const label = titleEl ? titleEl.textContent.trim() : '';
      const demoEl = document.querySelector('#demo');
      if (demoEl) demoEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      playDedicatedFeature(kind, label);
    });
  });

  // ─── 网站主题（直接通过 CSS 变量 0ms 同步迷你手机外观） ─────
  function applySiteTheme() {
    document.body.classList.toggle('theme-dark', siteTheme === 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', siteTheme === 'dark' ? '#000000' : '#f5f5f7');
    const btn = $('#siteThemeBtn');
    btn.innerHTML = siteTheme === 'dark'
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  }
  $('#siteThemeBtn').addEventListener('click', () => {
    siteTheme = siteTheme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, siteTheme);
    applySiteTheme();
  });

  // ─── 下载中心分段 ──────────────────────────────────────────
  function selectDl(key) {
    $$('#dlTabs .lg-tab').forEach((b) => b.classList.toggle('active', b.dataset.dl === key));
    $$('[data-dl-panel]').forEach((p) => p.classList.toggle('active', p.dataset.dlPanel === key));
    window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#dlTabs'));
  }
  $('#dlTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dl]');
    if (b) selectDl(b.dataset.dl);
  });
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) selectDl('ios');
  else if (/Android/i.test(ua)) selectDl('android');

  // ─── 复制网址 & 轻提示 ─────────────────────────────────────
  const toast = document.createElement('div');
  toast.className = 'site-toast lg-surface lg-surface-strong';
  document.body.appendChild(toast);
  let toastTimer = 0;
  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2000);
  }
  function copy(text, okMsg) {
    const done = () => showToast(okMsg);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => showToast(text));
    } else {
      showToast(text);
    }
  }
  const siteUrl = location.href.split('#')[0].replace(/index\.html$/, '');
  const appUrl = new URL('app.html', siteUrl).href;
  $('#appUrlText').textContent = appUrl;
  $('#copyLinkBtn').addEventListener('click', () => copy(siteUrl, '已复制网址，发到 iPhone 用 Safari 打开'));
  $('#copyAppUrlBtn').addEventListener('click', () => copy(appUrl, '已复制应用网址'));
  $('#copyDevPhoneBtn')?.addEventListener('click', () => copy('18530993088', '已复制开发者电话：18530993088'));
  $('#copyDevQqBtn')?.addEventListener('click', () => copy('1139631444', '已复制官方 QQ 群号：1139631444'));

  // ─── 读取最新 Release 版本号 ───────────────────────────────
  fetch('https://api.github.com/repos/lianyingxue37-coder/campus-wall-mobile/releases/latest')
    .then((r) => (r.ok ? r.json() : null))
    .then((rel) => {
      if (!rel) return;
      const apk = (rel.assets || []).find((a) => /\.apk$/i.test(a.name));
      if (apk) {
        const tag = /^v?\d+\.\d+\.\d+$/.test(rel.tag_name || '') ? `v${rel.tag_name.replace(/^v/, '')}` : '';
        $('#apkDownloadBtn').href = apk.browser_download_url;
        $('#apkMeta').textContent = `${tag || rel.tag_name} · ${(apk.size / 1048576).toFixed(2)} MB · 固定签名，覆盖升级保留数据`;
        if (tag && $('#heroVersion')) $('#heroVersion').textContent = tag;
      }
    })
    .catch(() => {});

  // ─── 滚动渐显 & 导航高亮 ───────────────────────────────────
  const io = new IntersectionObserver(
    (entries) => entries.forEach((en) => en.isIntersecting && en.target.classList.add('in')),
    { threshold: 0.12 }
  );
  $$('.reveal').forEach((el) => io.observe(el));

  const navIo = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        $$('#navTabs .lg-tab').forEach((t) => t.classList.toggle('active', t.dataset.nav === en.target.id));
        window.LiquidGlass && window.LiquidGlass.syncTabGroup($('#navTabs'));
      });
    },
    { threshold: 0.45 }
  );
  ['demo', 'features', 'download', 'contact'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) navIo.observe(el);
  });

  // 演示机状态栏时钟
  function tick() {
    const d = new Date();
    $('#deviceClock').textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  tick();
  setInterval(tick, 30000);

  // 初始化官网液态玻璃、主题与轻量演示舞台（无需等待 iframe，0 延迟立即可看）
  if (window.LiquidGlass) window.LiquidGlass.init({ host: document.body, tier: 'lite' });
  applySiteTheme();
  syncDemoScale();
  playChapter(0);
})();
