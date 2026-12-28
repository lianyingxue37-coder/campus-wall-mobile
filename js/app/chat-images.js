/**
 * 纸飞机校园墙 · 主应用 · 私信发图。
 * 选图 → 压缩到长边 1600 → 传到私有桶 chat/<我的 uid>/<消息编号>.jpg → 发一条 msg_type='image' 的私信，内容就是这个路径。
 * 只有这条私信的发送者和接收者能看（数据库按消息判断，见 supabase/v2_13_media_migration.sql），显示时临时签名。
 * 原图只放在内存里（chatImageDrafts），不写进本地存储：关掉应用前没传上的图要重新选；传上了只差发消息的，重试照样能发。
 * 加载顺序与文件之间如何共享变量见 core.js 顶部说明。
 */
'use strict';

const CHAT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const chatImageDrafts = new Map(); // 消息编号 → { blob, dataUrl }
const chatImageUrls = new Map(); // 路径 → 签名地址；'' 表示签不出来（被删了或没权限）
const chatImageSigning = new Set();

function isChatImagePath(path) {
  return typeof path === 'string' && /^chat\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(path);
}

function chatImagePreview(message) {
  return message?.msgType === 'image' ? '[图片]' : message?.text || '';
}

// 能不能重试：原图还在内存里，或者已经传上去了（只差发消息）
function chatImageRetryable(message) {
  return chatImageDrafts.has(message.id) || isChatImagePath(message.text);
}

// 气泡里的图。固定成方形缩略图，加载前后高度不变，聊天记录不会跳
function renderChatImage(message) {
  const src = chatImageDrafts.get(message.id)?.dataUrl || chatImageUrls.get(message.text) || '';
  const key = esc(message.text || message.id);
  if (src) {
    return `<button type="button" class="bubble-image" data-chat-img="${key}" data-zoom-img="${esc(src)}" aria-label="查看大图">
        <img src="${esc(src)}" alt="私信图片" loading="lazy" />
      </button>`;
  }
  let note = '图片加载中…';
  let retryable = false;
  if (message.from === 'me' && message.delivery && !chatImageRetryable(message)) note = '这张图没发出去，请重新选择';
  else if (!isChatImagePath(message.text) || chatImageUrls.get(message.text) === '') {
    note = '图片已失效或网络波动';
    retryable = isChatImagePath(message.text);
  }
  const iconSvg = '<svg class="bubble-img-empty-ico" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-4.5-4.5L7 20"/></svg>';
  if (retryable) {
    return `<button type="button" class="bubble-image is-empty is-retryable" data-chat-img="${key}" data-retry-chat-img="${key}" aria-label="${note}，点击重新加载">${iconSvg}<span>${note}</span><small>点击重试</small></button>`;
  }
  return `<div class="bubble-image is-empty" data-chat-img="${key}" role="img" aria-label="${note}">${iconSvg}<span>${note}</span></div>`;
}

// 进度写在时间那一行，「发送中 42%」
function chatImageProgress(message) {
  if (message.msgType !== 'image' || message.delivery !== 'pending' || isChatImagePath(message.text)) return '';
  return `<span class="tabular-nums" data-img-progress="${esc(message.id)}"></span>`;
}

// 给这个会话里还没地址的图签名，签好后原地换上，不重画整段聊天
async function loadChatImages(chat) {
  if (!Cloud?.signPrivatePaths) return;
  const paths = [...new Set(chat.messages
    .filter((m) => m.msgType === 'image' && isChatImagePath(m.text) && !chatImageDrafts.has(m.id))
    .map((m) => m.text))]
    .filter((p) => !chatImageUrls.has(p) && !chatImageSigning.has(p));
  if (!paths.length) return;
  paths.forEach((p) => chatImageSigning.add(p));
  const uid = getActiveUser()?.id;
  let signed = new Map();
  try {
    signed = await Cloud.signPrivatePaths(paths);
  } catch {
    // 网络不好：保持「加载中」，下次打开或收到新消息时再签
    paths.forEach((p) => chatImageSigning.delete(p));
    return;
  }
  paths.forEach((p) => chatImageSigning.delete(p));
  if (getActiveUser()?.id !== uid) return;
  for (const path of paths) chatImageUrls.set(path, signed.get(path) || '');
  const body = $('#chatSheetBody');
  if (!body || body.dataset.chatId !== chat.id) return;
  for (const m of chat.messages) {
    if (m.msgType !== 'image' || !paths.includes(m.text)) continue;
    const old = body.querySelector(`[data-chat-msg="${CSS.escape(m.id)}"] [data-chat-img]`);
    if (old) old.outerHTML = renderChatImage(m);
  }
}

// 切账号时清掉，不让上一个账号的图留在内存里
function resetChatImages() {
  chatImageDrafts.clear();
  chatImageUrls.clear();
  chatImageSigning.clear();
}

async function sendChatImage(file) {
  const chat = appState.chats.find((c) => c.id === ui.activeChatId);
  if (!chat || !file) return;
  if (blockedByMute('chatSheet')) return;
  if (!CHAT_IMAGE_TYPES.includes(file.type)) {
    notifyToast('只能发 JPG、PNG 或 WebP 图片，换一张试试', 'orange');
    return;
  }
  const cloudChat = !IN_SHOWCASE && chat.peerId && Cloud && Cloud.getSession();
  if (!cloudChat && !IN_SHOWCASE) {
    notifyToast('当前无法发送，请检查账号和会话', 'orange');
    return;
  }
  const uid = getActiveUser()?.id;
  const button = $('#chatImageBtn');
  if (button) button.disabled = true;
  let compressed;
  try {
    compressed = await Mod.compressImageFile(file, 1600, 0.82);
  } catch (error) {
    notifyToast(`${error.message || '图片读取失败'}，换一张试试`, 'orange');
    return;
  } finally {
    if (button && !currentMute()) button.disabled = false;
  }
  if (getActiveUser()?.id !== uid || ui.activeChatId !== chat.id) return;
  const id = cloudChat ? Cloud.mutationId() : `m_${Date.now()}`;
  chatImageDrafts.set(id, { blob: compressed.blob, dataUrl: compressed.dataUrl });
  const message = { id, from: 'me', text: '', time: formatClockHHMM(), msgType: 'image', postId: '' };
  chat.messages.push(message);
  if (cloudChat) {
    deliverChatMessage(chat, message, true);
    return;
  }
  save();
  renderChatMessages(chat, true);
}

// 发消息之前先把图传上去；传过的（重试时）直接用原来的路径
async function uploadChatImageFor(message) {
  if (isChatImagePath(message.text)) return;
  const draft = chatImageDrafts.get(message.id);
  if (!draft) throw new Error('这张图没发出去，请重新选择');
  const paint = (loaded, size) => {
    const el = document.querySelector(`[data-img-progress="${CSS.escape(message.id)}"]`);
    if (el) el.textContent = ` ${Math.min(99, Math.floor((100 * loaded) / size))}%`;
  };
  message.text = await Cloud.uploadChatImage(draft.blob, message.id, paint);
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('#chatImageBtn')) return;
  if (blockedByMute('chatSheet')) return;
  $('#chatImageInput')?.click();
});

document.addEventListener('change', (e) => {
  if (e.target?.id !== 'chatImageInput') return;
  const file = e.target.files?.[0];
  e.target.value = '';
  if (file) sendChatImage(file);
});
