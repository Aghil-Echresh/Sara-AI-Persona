import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";

const SUPABASE_URL = "https://fzrrtdhmrbuwsnwzjkoq.supabase.co";
const SUPABASE_KEY = "sb_publishable_wAgPILCmdEwUwcKMRpohkA_ZFL7I0TM";
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const STORE_KEY = "sara-ai-live-v1";
const $ = (s, root = document) => root.querySelector(s);
const app = $("#app");

const defaults = { avatar: "3d", voiceRate: 0.95, voicePitch: 1, memory: true, name: "", conversations: [], currentId: null };
let state = loadState();
let session = null;
let pendingEmail = "";
let otpRequested = false;
let installPrompt = null;
let cameraStream = null;
let recognition = null;
let micMuted = false;
let isSpeaking = false;
let currentSpeechText = "";

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    return { ...defaults, ...saved, conversations: Array.isArray(saved.conversations) ? saved.conversations : [] };
  } catch { return { ...defaults }; }
}
function saveState() {
  try {
    const persisted = { ...state, conversations: localStorage.getItem("sara-save-history") === "0" ? [] : state.conversations };
    localStorage.setItem(STORE_KEY, JSON.stringify(persisted));
  } catch { toast("فضای ذخیره‌سازی مرورگر پر شده است."); }
}
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}
function toast(message) {
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  $("#toast-root").appendChild(node);
  setTimeout(() => node.remove(), 3400);
}
function timeLabel(value) {
  try { return new Intl.DateTimeFormat("fa-IR", { hour:"2-digit", minute:"2-digit" }).format(new Date(value)); }
  catch { return ""; }
}
function activeConversation() {
  return state.conversations.find(c => c.id === state.currentId) || null;
}
function avatar(mode = state.avatar, size = "") {
  if (mode === "real") {
    return '<div class="avatar-stage ' + size + '"><span class="avatar-ring"></span><img class="avatar-photo" src="../assets/sara-avatar.jpg" alt="تصویر مرجع سارا"></div>';
  }
  return '<div class="avatar-stage ' + size + '"><span class="avatar-ring"></span><div class="avatar-3d"><span class="mouth"></span></div></div>';
}
function avatarInline(mode = state.avatar) {
  return mode === "real"
    ? '<img src="../assets/sara-avatar.jpg" alt="" class="avatar-photo">'
    : '<div class="avatar-3d" style="width:42px;height:42px;transform:scale(.7)"><span class="mouth"></span></div>';
}
function modeSwitch() {
  return '<div class="mode-switch"><button class="mode-btn ' + (state.avatar === "real" ? "active" : "") + '" data-mode="real">چهره واقع‌گرایانه</button><button class="mode-btn ' + (state.avatar === "3d" ? "active" : "") + '" data-mode="3d">آواتار سه‌بعدی</button></div>';
}
function pageTitle(title, subtitle) {
  return '<h1 class="page-title">' + title + '</h1><p class="page-subtitle">' + subtitle + '</p>';
}
function render() {
  document.documentElement.dir = "rtl";
  document.documentElement.lang = "fa";
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.page === state.page));
  if (state.page === "home") renderHome();
  else if (state.page === "chat") renderChat();
  else if (state.page === "voice") renderVoice();
  else if (state.page === "video") renderVideo();
  else if (state.page === "memory") renderMemory();
  else renderStudio();
}
function renderHome() {
  const recent = state.conversations.slice(0, 4).map(c => (
    '<button class="conversation-row" data-open-chat="' + esc(c.id) + '"><span class="round-icon">☷</span><span class="grow"><b>' + esc(c.title || "گفتگوی جدید") + '</b><small>' + esc(c.messages.at(-1)?.text || "بدون پیام") + '</small></span><small>' + timeLabel(c.updatedAt) + '</small></button>'
  )).join("");
  app.innerHTML =
    '<section class="hero">' + avatar() +
    '<h1>سلام' + (state.name ? "، " + esc(state.name) : "") + '</h1>' +
    '<p>من سارا هستم؛ برای گفتگوی فارسی، مکالمه صوتی و تجربه تماس تصویری همراهت هستم.</p>' +
    modeSwitch() +
    '<div class="chip" style="margin-top:15px">نسخه آزمایشی هوشمند · اتصال سرویس‌ها بر اساس وضعیت واقعی</div></section>' +
    '<div class="quick-actions">' +
      '<button class="quick-card" data-page="chat"><span>☷</span><b>گفتگوی متنی</b></button>' +
      '<button class="quick-card" data-page="voice"><span>♫</span><b>مکالمه صوتی</b></button>' +
      '<button class="quick-card" data-page="video"><span>▣</span><b>تماس تصویری</b></button>' +
    '</div>' +
    '<section class="section"><div class="section-head"><h2>گفتگوهای اخیر</h2><button class="btn ghost" data-page="chat">گفتگوی تازه +</button></div>' +
    (recent || '<div class="empty">هنوز گفتگویی ذخیره نشده است. اولین گفتگو را شروع کن.</div>') + '</section>' +
    '<p class="footer-note">حالت چهره را هر زمان تغییر بده. تصویر واقع‌گرایانه از آواتار ذخیره‌شده سارا استفاده می‌کند؛ حالت سه‌بعدی یک آواتار گرافیکی اولیه است.</p>';
}
function renderChat() {
  const conv = activeConversation();
  const messages = conv ? conv.messages.map(m => (
    '<div class="bubble ' + (m.role === "user" ? "user" : "assistant") + '">' + esc(m.text) + '<time>' + timeLabel(m.createdAt) + '</time></div>'
  )).join("") : '<div class="empty">سلام، من سارا هستم. موضوعی که دوست داری درباره‌اش صحبت کنیم بنویس.</div>';
  app.innerHTML = '<section class="chat-layout"><div class="chat-head"><span class="avatar-mini">' + avatarInline() + '</span><span><b>سارا</b><small class="muted" style="display:block;font-size:10px">گفتگوی فارسی</small></span><span class="grow"></span><button class="btn ghost" data-action="new-chat">گفتگوی جدید</button></div>' +
    '<div class="messages" id="messages">' + messages + '</div>' +
    '<form class="composer" id="chat-form"><textarea id="chat-input" rows="1" maxlength="4000" placeholder="پیامت را بنویس…"></textarea><button class="send-btn" id="send-btn" type="submit" aria-label="ارسال پیام">➤</button></form>' +
    '<div class="small muted" style="margin-top:8px">پاسخ زنده از سرویس سارا دریافت می‌شود؛ در صورت قطع اتصال، وضعیت خطا نمایش داده خواهد شد.</div></section>';
  $("#messages")?.scrollTo(0, $("#messages").scrollHeight);
}
function renderVoice() {
  app.innerHTML = pageTitle("مکالمه صوتی", "با میکروفون صحبت کن؛ سارا صدایت را به متن تبدیل می‌کند و پاسخ را با صدای مرورگر پخش می‌کند.") +
    '<section class="call-card"><div id="voice-avatar">' + avatar() + '</div><h2 style="font-size:18px;margin:0">سارا</h2><p id="voice-state" class="call-state">آماده شنیدن</p>' +
    '<div class="call-controls"><button class="call-control" data-action="voice-mic" aria-label="شروع میکروفون">🎙</button><button class="call-control" data-action="voice-stop" aria-label="توقف صدا">Ⅱ</button></div>' +
    '<p class="small muted">برای تشخیص گفتار، مرورگر باید از Web Speech API پشتیبانی کند. در غیر این صورت از گفتگوی متنی استفاده کن.</p></section>' +
    '<div class="section"><div class="section-head"><h2>حالت آواتار</h2></div>' + modeSwitch() + '</div>' +
    '<div class="notice">صدای گفتاری فعلی از موتور داخلی مرورگر استفاده می‌کند. صدای اختصاصی و مکالمه تمام‌دوطرفه کم‌تأخیر هنوز به ارائه‌دهنده صوتی متصل نشده است.</div>';
}
function renderVideo() {
  app.innerHTML = pageTitle("اتاق تماس تصویری", "پیش‌نمایش دوربین دستگاه و آواتار سارا را کنار هم ببین. این نسخه هنوز تماس زنده با انسان دیجیتال از راه سرور را فعال نکرده است.") +
    '<section class="call-card"><div class="call-stage" id="call-stage">' + avatar() + '<video class="local-video" id="local-video" autoplay muted playsinline hidden></video></div>' +
    '<div id="video-state" class="call-state">اتصال تصویری آماده نیست · حالت پیش‌نمایش</div>' +
    '<div class="call-controls"><button class="call-control" data-action="camera-toggle" aria-label="روشن یا خاموش کردن دوربین">▣</button><button class="call-control end" data-action="end-call" aria-label="پایان پیش‌نمایش">×</button></div></section>' +
    '<div class="section"><div class="section-head"><h2>انتخاب چهره در تماس</h2></div>' + modeSwitch() + '</div>' +
    '<div class="notice">دوربین فقط پیش‌نمایش محلی را نمایش می‌دهد. برای تماس واقعی با آواتار متحرک، باید سرویس ویدئوی زنده و WebRTC در سمت سرور پیکربندی شوند. هیچ تماس ساختگی یا اتصال جعلی نمایش داده نمی‌شود.</div>';
}
function authCard() {
  if (session?.access_token) {
    const email = session.user?.email || "حساب تأییدشده";
    return '<section class="card"><div class="section-head"><h2>حساب کاربری</h2><span class="chip success">واردشده</span></div><p class="small muted">' + esc(email) + '</p><button class="btn danger" data-action="sign-out">خروج از حساب</button></section>';
  }
  return '<section class="card"><div class="section-head"><h2>ورود امن برای چت و حافظه ابری</h2><span class="chip">ایمیل</span></div>' +
    '<p class="small muted" style="line-height:1.9">برای استفاده از چت آنلاین و حافظه شخصی، ایمیل خودت را وارد کن. Supabase یک کد یا لینک ورود یک‌بارمصرف می‌فرستد. ورود ناشناس این پروژه خاموش است و استفاده نمی‌شود.</p>' +
    '<form id="email-auth-form"><div class="field"><label for="auth-email">نشانی ایمیل</label><input id="auth-email" type="email" required autocomplete="email" maxlength="254" value="' + esc(pendingEmail) + '" placeholder="name@example.com"></div><button class="btn primary full" type="submit">ارسال کد یا لینک ورود</button></form>' +
    (otpRequested ? '<form id="verify-otp-form" style="margin-top:12px"><div class="field"><label for="auth-token">کد شش‌رقمی ایمیل</label><input id="auth-token" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="123456" required></div><button class="btn full" type="submit">تأیید کد و ورود</button><button class="btn ghost full" type="button" data-action="resend-otp">ارسال دوباره کد</button></form>' : '') +
    '<div class="notice">اگر ایمیل به‌جای کد، لینک ورود فرستاد، همان لینک را باز کن. نشانی این برنامه باید در فهرست Redirect URLs مجاز Supabase باشد.</div></section>';
}
function renderStudio() {
  app.innerHTML = pageTitle("استودیو و تنظیمات", "ظاهر، صدا و حریم خصوصی سارا را تنظیم کن.") +
    authCard() +
    '<section class="card"><div class="section-head"><h2>حالت چهره</h2></div>' + modeSwitch() +
    '<div class="field"><label for="user-name">نام نمایشی شما</label><input id="user-name" maxlength="40" value="' + esc(state.name) + '" placeholder="نام شما"></div></section>' +
    '<section class="card"><div class="section-head"><h2>تنظیمات صدای مرورگر</h2><button class="btn ghost" data-action="test-voice">آزمایش صدا</button></div>' +
    '<div class="field"><label>سرعت گفتار</label><div class="range-row"><input id="voice-rate" type="range" min=".7" max="1.3" step=".05" value="' + state.voiceRate + '"><output>' + state.voiceRate + '</output></div></div>' +
    '<div class="field"><label>زیر و بمی صدا</label><div class="range-row"><input id="voice-pitch" type="range" min=".7" max="1.3" step=".05" value="' + state.voicePitch + '"><output>' + state.voicePitch + '</output></div></div></section>' +
    '<section class="card"><div class="section-head"><h2>حریم خصوصی</h2></div>' +
    '<label class="toggle-row"><span>ذخیره گفتگوها روی این دستگاه</span><input id="save-history" type="checkbox" checked></label>' +
    '<div class="small muted" style="line-height:1.9;margin-top:10px">حافظه ابری پس از ورود تأییدشده فعال می‌شود. می‌توانی هر خاطره را جداگانه مشاهده، ویرایش یا حذف کنی.</div>' +
    '<div class="two-col" style="margin-top:13px"><button class="btn" data-page="memory">مدیریت حافظه</button><button class="btn" data-action="export">خروجی اطلاعات</button></div>' +
    '<button class="btn danger full" style="margin-top:9px" data-action="clear-history">پاک‌کردن گفتگوهای این دستگاه</button></section>' +
    '<section class="card"><div class="section-head"><h2>وضعیت اتصال</h2><button class="btn ghost" data-action="check-connection">بررسی</button></div><div id="service-state" class="small muted">در حال بررسی وضعیت اتصال…</div></section>' +
    '<p class="footer-note">نسخه وب نصب‌پذیر است. در مرورگر اندروید از منوی مرورگر گزینه «افزودن به صفحه اصلی» را انتخاب کن.</p>';
  $("#save-history").checked = localStorage.getItem("sara-save-history") !== "0";
  checkConnection(false);
}
async function ensureSession() {
  if (session?.access_token) return session;
  const current = await supabase.auth.getSession();
  if (current.data.session) { session = current.data.session; return session; }
  throw new Error("برای چت آنلاین و حافظه ابری، ابتدا از بخش تنظیمات با ایمیل وارد شو.");
}
async function sendChat(text) {
  const prompt = String(text || "").trim();
  if (!prompt) return;
  try { await ensureSession(); }
  catch {
    toast("برای شروع چت آنلاین، ابتدا ایمیل را در تنظیمات تأیید کن.");
    state.page = "studio";
    saveState();
    renderStudio();
    return;
  }
  let conv = activeConversation();
  if (!conv) {
    conv = { id: crypto.randomUUID(), title: prompt.slice(0, 42), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), messages: [] };
    state.conversations.unshift(conv);
    state.currentId = conv.id;
  }
  conv.messages.push({ role: "user", text: prompt, createdAt: new Date().toISOString() });
  conv.updatedAt = new Date().toISOString();
  saveState();
  renderChat();
  const form = $("#chat-form");
  const input = $("#chat-input");
  const send = $("#send-btn");
  if (send) send.disabled = true;
  if (input) input.disabled = true;
  const typing = document.createElement("div");
  typing.className = "typing";
  typing.textContent = "سارا در حال فکر کردن…";
  $("#messages").appendChild(typing);
  try {
    const history = conv.messages.slice(0, -1).slice(-12).map(m => ({ role: m.role, content: m.text }));
    const { data, error } = await supabase.functions.invoke("sara-chat", { body: { message: prompt, history } });
    if (error) throw error;
    if (!data?.answer) throw new Error(data?.error || "پاسخی از سرویس دریافت نشد.");
    conv.messages.push({ role: "assistant", text: data.answer, createdAt: new Date().toISOString() });
    conv.updatedAt = new Date().toISOString();
    saveState();
    renderChat();
    speak(data.answer, false);
  } catch (error) {
    const message = error?.message || "اتصال برقرار نشد.";
    conv.messages.push({ role: "assistant", text: "فعلاً پاسخ زنده دریافت نشد. وضعیت اتصال یا تنظیمات سرویس را بررسی کن.\n\nجزئیات: " + message, createdAt: new Date().toISOString(), error: true });
    saveState();
    renderChat();
    toast("اتصال هوش مصنوعی برقرار نشد.");
  }
}
async function loadMemories() {
  await ensureSession();
  const { data, error } = await supabase.functions.invoke("sara-memory", { method: "GET" });
  if (error) throw error;
  return data?.memories || [];
}
async function renderMemory() {
  if (!session?.access_token) {
    app.innerHTML = pageTitle("حافظه سارا", "حافظه اختصاصی فقط پس از ورود تأییدشده در دسترس است.") +
      authCard() +
      '<button class="btn full" data-page="studio">رفتن به تنظیمات حساب</button>';
    return;
  }
  app.innerHTML = pageTitle("حافظه سارا", "فقط مواردی را نگه دار که خودت مایل به یادآوری آن‌ها هستی.") +
    '<section class="card"><form id="memory-form"><div class="field"><label for="memory-text">موردی که باید به خاطر بسپارم</label><textarea id="memory-text" maxlength="500" placeholder="مثلاً ترجیح می‌دهم پاسخ‌ها فارسی و کوتاه باشند."></textarea></div><div class="field"><label for="memory-category">دسته‌بندی</label><select id="memory-category"><option value="preference">سلیقه</option><option value="fact">اطلاعات</option><option value="goal">هدف</option></select></div><button class="btn primary full" type="submit">ذخیره در حافظه</button></form></section>' +
    '<div id="memory-list"><div class="empty">در حال دریافت حافظه…</div></div>' +
    '<div class="notice">هر کاربر فقط خاطرات متعلق به حساب تأییدشده خودش را می‌بیند. دسترسی با سیاست‌های RLS محدود شده است.</div>';
  try {
    const memories = await loadMemories();
    $("#memory-list").innerHTML = memories.length ? memories.map(m => (
      '<div class="memory-row"><span class="round-icon">✧</span><span class="grow"><b>' + esc(m.memory) + '</b><small>' + esc(m.category || "عمومی") + ' · اهمیت ' + esc(m.importance ?? 3) + '</small></span><button class="icon-btn" data-edit-memory="' + esc(m.id) + '" aria-label="ویرایش">✎</button><button class="icon-btn" data-delete-memory="' + esc(m.id) + '" aria-label="حذف">×</button></div>'
    )).join("") : '<div class="empty">حافظه‌ای ثبت نشده است.</div>';
  } catch (e) {
    $("#memory-list").innerHTML = '<div class="empty error">اتصال حافظه ممکن نشد: ' + esc(e.message || "خطای نامشخص") + '</div>';
  }
}
async function checkConnection(showToast = true) {
  const target = $("#service-state");
  const header = $("#connection-label");
  if (!target && !header) return;
  try {
    const { data: { session: s } } = await supabase.auth.getSession();
    const msg = s ? "نشست Supabase فعال است؛ سرویس چت در درخواست بعدی بررسی می‌شود." : "کلید عمومی Supabase در برنامه تنظیم شده؛ نشست کاربر هنوز ساخته نشده است.";
    if (target) target.textContent = msg;
    if (header) header.textContent = s ? "نشست فعال" : "آماده اتصال";
    if (showToast) toast("وضعیت اتصال بررسی شد.");
  } catch (e) {
    if (target) target.textContent = "خطای بررسی: " + (e.message || "نامشخص");
    if (header) header.textContent = "اتصال نامشخص";
  }
}
function speak(text, auto = true) {
  if (!("speechSynthesis" in window)) { if (!auto) toast("پخش گفتار در این مرورگر پشتیبانی نمی‌شود."); return; }
  speechSynthesis.cancel();
  currentSpeechText = text;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "fa-IR";
  utterance.rate = Number(state.voiceRate);
  utterance.pitch = Number(state.voicePitch);
  utterance.onstart = () => { isSpeaking = true; document.body.classList.add("speaking"); };
  utterance.onend = utterance.onerror = () => { isSpeaking = false; document.body.classList.remove("speaking"); };
  speechSynthesis.speak(utterance);
}
function startRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast("تشخیص گفتار در این مرورگر پشتیبانی نمی‌شود."); return; }
  recognition = new SR();
  recognition.lang = "fa-IR";
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.onstart = () => { $("#voice-state").textContent = "در حال شنیدن…"; $("#voice-avatar")?.classList.add("speaking"); };
  recognition.onresult = event => {
    const text = event.results?.[0]?.[0]?.transcript;
    if (text) { $("#voice-state").textContent = "در حال دریافت پاسخ…"; state.page = "chat"; renderChat(); sendChat(text); }
  };
  recognition.onerror = event => { $("#voice-state").textContent = "خطای میکروفون: " + event.error; };
  recognition.onend = () => {
    $("#voice-state") && ($("#voice-state").textContent = "آماده شنیدن");
    $("#voice-avatar")?.classList.remove("speaking");
  };
  try { recognition.start(); } catch { toast("میکروفون از قبل فعال است."); }
}
async function toggleCamera() {
  const video = $("#local-video");
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
    if (video) { video.srcObject = null; video.hidden = true; }
    $("#video-state").textContent = "دوربین خاموش شد. تماس زنده هنوز متصل نیست.";
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    if (video) { video.srcObject = cameraStream; video.hidden = false; }
    $("#video-state").textContent = "پیش‌نمایش محلی دوربین فعال است؛ آواتار سمت سرور متصل نیست.";
  } catch (e) {
    $("#video-state").textContent = "دسترسی دوربین ممکن نشد: " + (e.message || "اجازه داده نشد");
  }
}
function stopCamera() {
  if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
}
function downloadData() {
  const payload = { exportedAt: new Date().toISOString(), conversations: state.conversations, preferences: { avatar: state.avatar, voiceRate: state.voiceRate, voicePitch: state.voicePitch } };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = "sara-ai-live-backup.json"; a.click(); URL.revokeObjectURL(url);
}
function openPage(page) {
  state.page = page;
  if (page !== "video") stopCamera();
  saveState();
  render();
}
document.addEventListener("click", async event => {
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) { openPage(pageButton.dataset.page); return; }
  const mode = event.target.closest("[data-mode]");
  if (mode) { if (state.page === "video") stopCamera(); state.avatar = mode.dataset.mode; saveState(); render(); return; }
  const openChat = event.target.closest("[data-open-chat]");
  if (openChat) { state.currentId = openChat.dataset.openChat; openPage("chat"); return; }
  const editMemory = event.target.closest("[data-edit-memory]");
  if (editMemory) {
    const current = editMemory.closest(".memory-row")?.querySelector(".grow b")?.textContent || "";
    const updated = prompt("متن جدید خاطره:", current);
    if (updated === null || !updated.trim()) return;
    try {
      await ensureSession();
      const { error } = await supabase.functions.invoke("sara-memory", { method: "PATCH", body: { id: editMemory.dataset.editMemory, memory: updated.trim() } });
      if (error) throw error;
      toast("خاطره ویرایش شد.");
      await renderMemory();
    } catch (e) { toast("ویرایش ناموفق بود: " + (e.message || "")); }
    return;
  }
  const delMemory = event.target.closest("[data-delete-memory]");
  if (delMemory) {
    if (!confirm("این مورد از حافظه حذف شود؟")) return;
    try {
      await ensureSession();
      const { error } = await supabase.functions.invoke("sara-memory", { method: "DELETE", body: { id: delMemory.dataset.deleteMemory } });
      if (error) throw error;
      toast("مورد از حافظه حذف شد.");
      await renderMemory();
    } catch (e) { toast("حذف ناموفق بود: " + (e.message || "")); }
    return;
  }
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (!action) return;
  if (action === "new-chat") { state.currentId = null; renderChat(); }
  if (action === "resend-otp") {
    const form = $("#email-auth-form");
    if (form) form.requestSubmit();
  }
  if (action === "sign-out") {
    const { error } = await supabase.auth.signOut();
    if (error) { toast("خروج از حساب انجام نشد."); return; }
    session = null;
    pendingEmail = "";
    otpRequested = false;
    toast("از حساب خارج شدی.");
    renderStudio();
  }
  if (action === "voice-mic") startRecognition();
  if (action === "voice-stop") { recognition?.stop(); window.speechSynthesis?.cancel(); document.body.classList.remove("speaking"); }
  if (action === "camera-toggle") toggleCamera();

  if (action === "end-call") { stopCamera(); renderVideo(); }
  if (action === "test-voice") speak("سلام، من سارا هستم. صدای گفتاری از مرورگر پخش می‌شود.", false);
  if (action === "export") downloadData();
  if (action === "clear-history") {
    if (!confirm("همه گفتگوهای ذخیره‌شده روی این دستگاه پاک شوند؟")) return;
    state.conversations = []; state.currentId = null; saveState(); toast("گفتگوها پاک شدند."); renderStudio();
  }
  if (action === "check-connection") checkConnection(true);
});
document.addEventListener("submit", async event => {
  if (event.target.id === "email-auth-form") {
    event.preventDefault();
    const email = $("#auth-email").value.trim().toLowerCase();
    if (!email) return;
    const submit = event.target.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      const redirectTo = window.location.origin + window.location.pathname;
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true, emailRedirectTo: redirectTo }
      });
      if (error) throw error;
      pendingEmail = email;
      otpRequested = true;
      toast("ایمیل ورود ارسال شد. صندوق ورودی و پوشه هرزنامه را بررسی کن.");
      renderStudio();
    } catch (e) {
      toast("ارسال ایمیل ورود ناموفق بود: " + (e.message || "خطای نامشخص"));
      if (submit) submit.disabled = false;
    }
  }
  if (event.target.id === "verify-otp-form") {
    event.preventDefault();
    const token = $("#auth-token").value.trim();
    if (!pendingEmail || !/^[0-9]{6}$/.test(token)) { toast("کد شش‌رقمی معتبر را وارد کن."); return; }
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: pendingEmail, token, type: "email" });
      if (error) throw error;
      session = data.session;
      pendingEmail = "";
      otpRequested = false;
      toast("ورود تأیید شد.");
      renderStudio();
    } catch (e) { toast("تأیید کد انجام نشد: " + (e.message || "کد نادرست یا منقضی است.")); }
  }
  if (event.target.id === "chat-form") {
    event.preventDefault();
    const input = $("#chat-input");
    const text = input.value.trim();
    if (text) sendChat(text);
  }
  if (event.target.id === "memory-form") {
    event.preventDefault();
    const text = $("#memory-text").value.trim();
    if (!text) return;
    const category = $("#memory-category").value;
    ensureSession().then(() => supabase.functions.invoke("sara-memory", { body: { memory: text, category, importance: 3, source: "user" } }))
      .then(({ error }) => { if (error) throw error; toast("در حافظه ثبت شد."); renderMemory(); })
      .catch(e => toast("ثبت حافظه انجام نشد: " + (e.message || "")));
  }
});
document.addEventListener("change", event => {
  if (event.target.id === "user-name") { state.name = event.target.value.trim(); saveState(); }

  if (event.target.id === "save-history") {
    localStorage.setItem("sara-save-history", event.target.checked ? "1" : "0");
    if (!event.target.checked) {
      state.conversations = [];
      state.currentId = null;
      saveState();
      toast("ذخیره گفتگوها خاموش شد و تاریخچه محلی پاک شد.");
    } else {
      saveState();
      toast("ذخیره گفتگوهای جدید روی این دستگاه فعال شد.");
    }
  }
  if (event.target.id === "voice-rate") { state.voiceRate = Number(event.target.value); saveState(); event.target.nextElementSibling.value = event.target.value; }
  if (event.target.id === "voice-pitch") { state.voicePitch = Number(event.target.value); saveState(); event.target.nextElementSibling.value = event.target.value; }
});
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault(); installPrompt = event; $("#install-btn").hidden = false;
});
$("#install-btn").addEventListener("click", async () => {
  if (!installPrompt) { toast("از منوی مرورگر گزینه افزودن به صفحه اصلی را انتخاب کن."); return; }
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
});
window.addEventListener("beforeunload", stopCamera);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
if (state.page && !["home","chat","voice","video","memory","studio"].includes(state.page)) state.page = "home";
supabase.auth.onAuthStateChange((_event, s) => {
  session = s;
  if (state.page === "studio") renderStudio();
  if (state.page === "memory" && s) renderMemory();
});
(async () => {
  const { data } = await supabase.auth.getSession();
  session = data.session;
  if (state.page === "memory") renderMemory();
  else render();
  checkConnection(false);
})();