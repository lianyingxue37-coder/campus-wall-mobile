/**
 * 纸飞机校园墙 · 主应用 · 楼中楼回复和 @提及（数据库见 supabase/v2_13_threads_migration.sql）。
 * - 点评论下的「回复」：输入框上方出现「回复 某某 ×」，发出去的评论带上 reply_to；服务端把回复的回复挂在同一层楼下。
 * - 在评论框里打 @：弹出好友和本帖参与者（实名的），选中插入「@昵称 」并记下 uid；发送时只带正文里还留着的 @，最多 5 个。
 * - 数据库还没装这套时（ui.threadsReady 不是 true），「回复」照旧把「回复 @名字：」填进输入框，不弹 @ 列表。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const MAX_MENTIONS = 5;
const mentionState = { postId: '', picks: new Map(), options: [], active: 0, token: null };

// 换帖子或发出去以后清空
function resetCommentExtras() {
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

function startReply(commentId) {
  const post = appState.posts.find((p) => p.id === ui.detailPostId);
  const target = post?.comments.find((c) => c.id === commentId);
  if (!target) return;
  const input = $('#commentInput');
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
    if (!uid || !name || uid === me?.id || found.has(uid) || isUserBlocked(uid)) return;
    found.set(uid, name);
  };
  if (!post.isAnonymous) add(post.authorId, post.author);
  (post.comments || []).forEach((c) => { if (!c.isAnonymous) add(c.authorId, c.author); });
  getAcceptedFriendIds().forEach((uid) => add(uid, resolveUserProfile(uid).nickname));
  return [...found].map(([uid, name]) => ({ uid, name }));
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
          <span class="mention-at" aria-hidden="true">@</span>${esc(o.name)}
        </button>`).join('')
    : '<p class="mention-empty">没有找到这个同学。能 @ 的是你的好友和这条帖子里实名发言的人</p>';
  if (opts.length) input.setAttribute('aria-activedescendant', `mentionOpt${mentionState.active}`);
  else input.removeAttribute('aria-activedescendant');
}

// 光标前面是「@xxx」就弹列表
function updateMentionPicker() {
  const input = $('#commentInput');
  const post = appState.posts.find((p) => p.id === ui.detailPostId);
  if (!input || !post || ui.threadsReady !== true) return closeMentionPicker();
  const before = input.value.slice(0, input.selectionStart ?? input.value.length);
  const m = before.match(/(^|\s)@([^\s@]{0,16})$/);
  if (!m) return closeMentionPicker();
  const query = m[2].toLowerCase();
  mentionState.token = { start: before.length - m[2].length - 1, end: before.length };
  mentionState.options = mentionCandidates(post).filter((o) => o.name.toLowerCase().includes(query)).slice(0, 6);
  mentionState.active = 0;
  paintMentionPicker();
}

function pickMention(index) {
  const option = mentionState.options[index];
  const input = $('#commentInput');
  const token = mentionState.token;
  if (!option || !input || !token) return;
  const insert = `@${option.name} `;
  input.value = input.value.slice(0, token.start) + insert + input.value.slice(token.end);
  const caret = token.start + insert.length;
  input.setSelectionRange(caret, caret);
  mentionState.picks.set(option.name, option.uid);
  closeMentionPicker();
  input.focus({ preventScroll: true });
}

document.addEventListener('input', (e) => {
  if (e.target?.id === 'commentInput') updateMentionPicker();
});

document.addEventListener('keydown', (e) => {
  if (e.target?.id !== 'commentInput' || !mentionState.token) return;
  const n = mentionState.options.length;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeMentionPicker();
  } else if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    mentionState.active = (mentionState.active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    paintMentionPicker();
  } else if (n && (e.key === 'Enter' || e.key === 'Tab')) {
    e.preventDefault();
    pickMention(mentionState.active);
  }
}, true);

document.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-mention-pick]');
  if (pick) {
    pickMention(Number(pick.dataset.mentionPick));
    return;
  }
  if (e.target.closest('#cancelReplyBtn')) {
    ui.replyTarget = null;
    paintReplyChip();
    $('#commentInput')?.focus({ preventScroll: true });
    return;
  }
  if (mentionState.token && !e.target.closest('#mentionPicker, #commentInput')) closeMentionPicker();
});
