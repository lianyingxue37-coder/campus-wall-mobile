/**
 * 纸飞机校园墙 · 主应用 · 楼中楼回复和 @提及（数据库见 supabase/v2_13_threads_migration.sql）。
 * - 点评论下的「回复」：输入框上方出现「回复 某某 ×」，发出去的评论带上 reply_to；服务端把回复的回复挂在同一层楼下。
 * - 在评论框里打 @：弹出好友和本帖参与者（实名的），选中插入「@昵称 」并记下 uid；发送时只带正文里还留着的 @，最多 5 个。
 * - 数据库还没装这套时（ui.threadsReady 不是 true），「回复」照旧把「回复 @名字：」填进输入框，不弹 @ 列表。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const MAX_MENTIONS = 5;
const FISH_MENTION_RE =
  /(^|[^a-z0-9_@＠])[@＠](?:蓝色)?大肥鱼(?:\s*·\s*AI)?(?=$|[\s，。？！：；、,?!:;…（）]|请|帮|怎么|怎样|如何|为什么|能否|能不能|可以|这道题)/iu;
const mentionState = { postId: '', picks: new Map(), options: [], active: 0, token: null };

// 换帖子或发出去以后清空
function resetCommentExtras() {
  if (ui.replyTarget?.isAi) cancelCommentReply();
  ui.replyTarget = null;
  mentionState.postId = ui.detailPostId || '';
  mentionState.picks.clear();
  closeMentionPicker();
  paintReplyChip();
}

function paintReplyChip() {
  const chip = $('#replyChip');
  const input = $('#commentInput');
  if (!chip || !input) return;
  const target = ui.replyTarget?.postId === ui.detailPostId ? ui.replyTarget : null;
  chip.hidden = !target;
  if (target) {
    chip.querySelector('[data-reply-name]').textContent = target.author;
    input.placeholder = `回复 ${target.author}…`;
  } else if (input.placeholder.startsWith('回复 ')) {
    input.placeholder = COMMENT_PLACEHOLDER;
  }
}

// 当前账号是否拥有「评论区 @蓝色大肥鱼」订阅 / 体验卡资格且余额充足
function canUseFishMentions() {
  if (ui.fishStatus?.mentions !== true) return false;
  if (ui.fishStatus?.subscriberOnly === true) return ui.fishStatus?.canUse === true;
  return true;
}

function promptFishSubRequired() {
  fx('warn');
  const hasEnt = ui.fishStatus?.hasEntitlement === true;
  notifyToast(
    hasEnt
      ? '当前套餐/体验卡剩余额度不足，补充额度后即可在评论区 @蓝色大肥鱼'
      : '评论区 @蓝色大肥鱼 为订阅与体验卡专属（扣个人额度），开通 Plus 或领体验卡即可召唤',
    'orange'
  );
  if (typeof openAiSubSheet === 'function') openAiSubSheet();
}

// UI 与数据库 open_post / opted_out 对齐。未知或尚未启用服务时仍可正常 @ 同学。
function canMentionFish(post) {
  if (!post || ui.fishStatus?.mentions !== true || ui.commentAnon || isUserBlocked(CAMPUS_FISH_AI_UID)) return false;
  if (post.isAnonymous || post.type === 'secret' || (post.meta?.visibility ?? 'public') !== 'public') return false;
  if (String(post.meta?.aiReplies ?? true) !== 'true') return false;
  const text = String(post.content || '').normalize('NFKC').replace(/[\s@·\u200b-\u200f\u2060\ufeff]/gu, '');
  return !/(不要|不让|不用|不需要|无需|拒绝|别让|禁止|别用)(让)?(AI|(蓝色)?大肥鱼)|(AI|(蓝色)?大肥鱼)(请)?(别|不要|不用)(回答|回|参与)/iu.test(text);
}

function syncFishReplyActions() {
  const post = appState.posts.find((p) => p.id === ui.detailPostId);
  const enabled = canMentionFish(post);
  document.querySelectorAll('#detailSheetBody [data-fish-reply]').forEach((el) => { el.hidden = !enabled; });
  if (!enabled && ui.replyTarget?.isAi) cancelCommentReply();
}

function cancelCommentReply() {
  const input = $('#commentInput');
  const prefix = ui.replyTarget?.autoFishPrefix;
  if (prefix && input?.value.startsWith(prefix)) input.value = input.value.slice(prefix.length);
  ui.replyTarget = null;
  paintReplyChip();
}

function startReply(commentId) {
  const post = appState.posts.find((p) => p.id === ui.detailPostId);
  const target = post?.comments.find((c) => c.id === commentId);
  if (!target) return;
  const input = $('#commentInput');
  if (ui.replyTarget?.isAi) cancelCommentReply();
  if (target.isAi) {
    if (!canMentionFish(post) || !input) return;
    if (!canUseFishMentions()) {
      promptFishSubRequired();
      return;
    }
    // 楼中楼的 reply_to 本身不唤醒模型。只在明确点「@ 追问」时补上可删除的点名。
    const prefix = /^[@＠](蓝色)?大肥鱼(?:\s|$)/u.test(input.value) ? '' : '@蓝色大肥鱼 ';
    input.value = prefix + input.value;
    ui.replyTarget = { postId: post.id, id: target.id, parentId: target.parentId || target.id,
      author: target.author, isAi: true, autoFishPrefix: prefix };
    paintReplyChip();
    input.focus({ preventScroll: true });
    return;
  }
  if (ui.threadsReady !== true) {
    // 旧数据库：回复写在正文里
    if (input) {
      input.value = `回复 @${target.author}：`;
      input.focus();
    }
    return;
  }
  ui.replyTarget = { postId: post.id, id: target.id, parentId: target.parentId || target.id, author: target.author };
  paintReplyChip();
  input?.focus({ preventScroll: true });
}

// 发评论时用：回复谁、@ 了谁。超过 5 个返回 error
function commentThreadFields(text) {
  if (ui.threadsReady !== true) return { replyTo: '', parentId: '', mentionUids: [] };
  const target = ui.replyTarget?.postId === ui.detailPostId ? ui.replyTarget : null;
  const uids = [];
  for (const [name, uid] of mentionState.picks) {
    if (uid === CAMPUS_FISH_AI_UID) continue;
    if (text.includes(`@${name}`) && !uids.includes(uid)) uids.push(uid);
  }
  if (uids.length > MAX_MENTIONS) return { error: `一条评论最多 @ ${MAX_MENTIONS} 个人，现在有 ${uids.length} 个，删掉几个再发` };
  return { replyTo: target?.id || '', parentId: target?.parentId || '', mentionUids: uids };
}

// 能 @ 的人：本帖实名参与者（发帖人、评论的人）和我的好友，不含自己和拉黑的人
function mentionCandidates(post) {
  const me = getActiveUser();
  const found = new Map();
  const add = (uid, name) => {
    if (!uid || !name || uid === CAMPUS_FISH_AI_UID || uid === me?.id || found.has(uid) || isUserBlocked(uid)) return;
    found.set(uid, name);
  };
  if (!post.isAnonymous) add(post.authorId, post.author);
  (post.comments || []).forEach((c) => { if (!c.isAnonymous && !c.isAi) add(c.authorId, c.author); });
  getAcceptedFriendIds().forEach((uid) => add(uid, resolveUserProfile(uid).nickname));
  if (canMentionFish(post)) found.set(CAMPUS_FISH_AI_UID, '蓝色大肥鱼');
  return [...found].map(([uid, name]) => ({ uid, name, isAi: uid === CAMPUS_FISH_AI_UID }));
}

// 正文里的 @昵称 标亮（只标真的 @ 到了的人）
function renderCommentText(c) {
  let html = esc(c.text);
  for (const uid of c.mentionUids || []) {
    const name = resolveUserProfile(uid).nickname;
    if (!name) continue;
    const tag = esc(`@${name}`);
    html = html.split(tag).join(`<span class="comment-mention">${tag}</span>`);
  }
  return html;
}

function closeMentionPicker() {
  const box = $('#mentionPicker');
  mentionState.token = null;
  mentionState.options = [];
  if (box) box.hidden = true;
  const input = $('#commentInput');
  input?.setAttribute('aria-expanded', 'false');
  input?.removeAttribute('aria-activedescendant');
}

function paintMentionPicker() {
  const box = $('#mentionPicker');
  const input = $('#commentInput');
  if (!box || !input) return;
  const opts = mentionState.options;
  box.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  box.innerHTML = opts.length
    ? opts.map((o, i) => `
        <button type="button" role="option" id="mentionOpt${i}" class="mention-option${i === mentionState.active ? ' is-active' : ''}"
          aria-selected="${i === mentionState.active}" data-mention-pick="${i}">
          <span class="mention-at" aria-hidden="true">@</span>${esc(o.name)}${
            o.isAi
              ? canUseFishMentions()
                ? ' <span class="ai-comment-pill">AI 助答</span>'
                : ' <span class="ai-comment-pill locked">🔒 订阅/体验卡专属</span>'
              : ''
          }
        </button>`).join('')
    : '<p class="mention-empty">没有找到这个同学。能 @ 的是你的好友和这条帖子里实名发言的人</p>';
  if (opts[mentionState.active]) input.setAttribute('aria-activedescendant', `mentionOpt${mentionState.active}`);
  else input.removeAttribute('aria-activedescendant');
}

// 光标前面是「@xxx」就弹列表
function updateMentionPicker() {
  const input = $('#commentInput');
  const post = appState.posts.find((p) => p.id === ui.detailPostId);
  if (!input || !post || ui.threadsReady !== true) return closeMentionPicker();
  const before = input.value.slice(0, input.selectionStart ?? input.value.length);
  const m = before.match(/(^|[\s，。！？、：；,!?;:])[@＠]([^\s@＠]{0,16})$/u);
  if (!m) return closeMentionPicker();
  const query = m[2].toLowerCase();
  mentionState.token = { start: before.length - m[2].length - 1, end: before.length };
  const choices = mentionCandidates(post).filter((o) => o.name.toLowerCase().includes(query));
  const fish = choices.find((o) => o.isAi);
  mentionState.options = fish ? [...choices.filter((o) => !o.isAi).slice(0, 5), fish] : choices.slice(0, 6);
  // 只有机器人可选时，单独的 @ 不默认指向它，避免误点名。
  mentionState.active = !query && mentionState.options[0]?.isAi ? -1 : 0;
  paintMentionPicker();
}

function pickMention(index) {
  const option = mentionState.options[index];
  const input = $('#commentInput');
  const token = mentionState.token;
  if (!option || !input || !token) return;
  if (option.isAi && !canMentionFish(appState.posts.find((p) => p.id === ui.detailPostId))) return closeMentionPicker();
  if (option.isAi && !canUseFishMentions()) {
    closeMentionPicker();
    promptFishSubRequired();
    return;
  }
  // 真人昵称恰好与机器人重名时，插入不会命中服务端点名规则的区分后缀。
  const suffix = !option.isAi && /^(蓝色)?大肥鱼(?:\s*·\s*AI)?$/iu.test(option.name) ? '·同学' : '';
  const insert = `@${option.name}${suffix} `;
  input.value = input.value.slice(0, token.start) + insert + input.value.slice(token.end);
  const caret = token.start + insert.length;
  input.setSelectionRange(caret, caret);
  if (!option.isAi) mentionState.picks.set(option.name + suffix, option.uid);
  closeMentionPicker();
  input.focus({ preventScroll: true });
}

document.addEventListener('input', (e) => {
  if (e.target?.id === 'commentInput') updateMentionPicker();
});

document.addEventListener('keydown', (e) => {
  if (e.target?.id !== 'commentInput' || !mentionState.token || e.isComposing || e.keyCode === 229) return;
  const n = mentionState.options.length;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeMentionPicker();
  } else if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    const down = e.key === 'ArrowDown';
    mentionState.active = mentionState.active < 0 ? (down ? 0 : n - 1) : (mentionState.active + (down ? 1 : n - 1)) % n;
    paintMentionPicker();
  } else if (n && (e.key === 'Enter' || e.key === 'Tab')) {
    e.preventDefault();
    if (mentionState.active < 0) closeMentionPicker();
    else pickMention(mentionState.active);
  }
}, true);

document.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-mention-pick]');
  if (pick) {
    pickMention(Number(pick.dataset.mentionPick));
    return;
  }
  if (e.target.closest('#cancelReplyBtn')) {
    cancelCommentReply();
    $('#commentInput')?.focus({ preventScroll: true });
    return;
  }
  if (mentionState.token && !e.target.closest('#mentionPicker, #commentInput')) closeMentionPicker();
});
