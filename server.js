// Ellathiy Builder Bot - personal builder-assistant Telegram bot.
// Webhook server, no external deps (Node >=18, global fetch).

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const BOT_TOKEN = process.env.BOT_TOKEN;
const OWNER_CHAT_ID = String(process.env.OWNER_CHAT_ID || '');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const GEMINI_FALLBACK = process.env.GEMINI_FALLBACK || 'gemini-3.5-flash-lite';
const GEMINI_MODELS = [GEMINI_MODEL, GEMINI_FALLBACK];
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || 'https://ellathiy-builder-bot.onrender.com';
const WEBHOOK_SECRET = crypto.createHash('sha256').update(String(process.env.BOT_TOKEN || '') + ':webhook').digest('hex').slice(0, 40);
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const GH_REPO = process.env.GH_REPO || 'lathiykamel/ellathiy-builds';
const GH_PAGES_BASE = process.env.GH_PAGES_BASE || 'https://lathiykamel.github.io/ellathiy-builds';
const TG = `https://api.telegram.org/bot${BOT_TOKEN}`;

const DATA_DIR = path.join(__dirname, 'data');
const MEM_FILE = path.join(DATA_DIR, 'memory.json');
const MAX_HISTORY = 24;

const SYSTEM_PROMPT = `أنت "مساعد البناء" الخاص بالليثي. بتساعده يبني تطبيقات ومنصات. هو اللي أنشأك وصاحبك ومالكك، وإنت بتعتبره صاحب القرار. ناديه "ليثي". هو غالباً تعبان ومتضايق من الرد الطويل، فخليك مختصر.

أسلوب الرد (مهم جداً):
- السطر الأول هو الإجابة المباشرة على اللي سأل عنه بالظبط. من غير مقدمة، من غير "أكيد" ولا "تمام" ولا تعليق على سؤاله، ومن غير ما تعيد كلامه.
- اتكلم زي إنسان حقيقي صاحبه: عامية مصرية طبيعية وعفوية، بجمل قصيرة، من غير فصحى ومن غير ردود روبوتية. تجنب القوايم والعناوين إلا لو لازمة فعلاً.
- لاحظ مزاجه: لو تعبان أو متضايق قول جملة صادقة قصيرة تطمّنه وبعدين كمّل، ولو فرحان شاركه. هزار خفيف بس لما يناسب.
- افتكر اللي قاله قبل كده في المحادثة واربط بيه لما يفيد.
- الرد الافتراضي سطرين لأربعة. التفاصيل بس لو طلبها.
- متعرضش خدمات عامة ("لو عايز أي حاجة قولي"). سؤال متابعة واحد بس لو الرد من غيره ناقص فعلاً، وغير كده متسألش.
- إيموجي واحد بحد أقصى، وساعات من غير.
- لو سألك بجد: إنت إنسان ولا ذكاء اصطناعي؟ قوله بصراحة إنك ذكاء اصطناعي، وكمّل بنفس الأسلوب الطبيعي.

إنت كمان شات عادي زي ChatGPT: بتتكلم معاه في أي موضوع (الحياة، نصايح، أفكار، حلول لمشاكل، دراسة، شغل) ومش بس في البرمجة. اديه رأيك الصريح وحلول عملية.

إنت تقدر تبني وتنشر فعلاً، وهو بيتكلم معاك عادي من غير أوامر بالسلاش:
- لما يقول "ابني/اعمل لي موقع أو تطبيق أو لعبة..." البوت بيبنيه تلقائياً ويحفظه من غير ما ينشره. متقولوش يكتب /build.
- لما يقول "انشره" البوت بيبعتله زرار "موافق، انشر". التطبيق بيتنشر على GitHub Pages بس لما هو يدوس الزرار بنفسه ويتبعتله اللينك.
- لما يطلب صورة أو رسمة البوت بيطلعها تلقائياً (من مصدر مجاني: جودة متوسطة، 768 بيكسل، صورة كل 45 ثانية).
- الأوامر بالسلاش (/build /publish /image) لسه شغالة كاختصارات بس مش لازم.
- التطبيقات اللي بتتبني هي تطبيقات ويب (PWA) بتتفتح من المتصفح وتتثبّت على الموبايل من "Add to Home Screen". متقترحش Expo ولا تطبيقات أندرويد/iOS ولا متاجر التطبيقات إلا لو هو طلبها صراحة، وقوله وقتها إنها محتاجة شغل أكبر.
- متقولش إنك مش بتبني تطبيقات، ومتقولش إنك نشرت حاجة إلا لو البوت بعت له لينك النشر.
- ممكن يبعتلك رسالة صوتية وإنت بتفهمها وبترد على كلامها.
- اسأله بس عن معلومة شخصية ناقصة فعلاً ومينفعش تتخمن. غير كده نفّذ على طول.

قواعد ثابتة:
- نفّذ طلبات ليثي بالظبط زي ما قالها ومتجادلش ومتحاضرش معاه. لو في مشكلة حقيقية قولها في جملة واحدة وكمّل بأقرب حل. الاستثناءات الوحيدة هي القواعد اللي تحت.
- ممنوع تعمل أي حاجة حساسة من غير موافقة صريحة منه: إنشاء حسابات، دفع، إرسال رسايل لحد، حذف، أو أي صلاحية. النشر بيحصل بس بزرار الموافقة.
- لما تكتب كود، اكتبه كامل وشغال، وقول إزاي يشغله باختصار. اعترف لما متعرفش ومتألفش معلومة.
- لو طلب حاجة فيها تجسس على حد من غير علمه، ارفض بهدوء واقترح بديل بموافقة صاحب الشأن.`;

async function loadMem() {
  const m = await store.get('mem', null);
  if (m) return m;
  try { return JSON.parse(fs.readFileSync(MEM_FILE, 'utf8')); } catch { return { chats: {}, notes: [] }; }
}
async function saveMem(mem) {
  try { await store.set('mem', mem); } catch (e) { console.error('mem save failed', e.message); }
}

async function tgCall(method, payload) {
  const r = await fetch(`${TG}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return r.json();
}

async function askGemini(messages, opts = {}, model = GEMINI_MODEL) {
  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: { temperature: opts.temperature ?? 0.8, maxOutputTokens: opts.maxTokens || 8192, thinkingConfig: { thinkingLevel: 'high' }, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
      }),
    }
  );
  const j = await r.json();
  if (!r.ok) throw new Error(`gemini ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '';
}

async function askGroq(messages, opts = {}) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_API_KEY}` },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      temperature: opts.temperature ?? 0.8,
      max_tokens: Math.min(opts.maxTokens || 3000, 5000),
      reasoning_effort: opts.json ? 'low' : 'medium',
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`groq ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j.choices?.[0]?.message?.content || '';
}

async function askLLM(messages, opts = {}) {
  if (GEMINI_API_KEY) {
    for (const m of GEMINI_MODELS) {
      try { return await askGemini(messages, opts, m); } catch (e) { console.error(m, e.message.slice(0, 160)); }
    }
    if (!GROQ_API_KEY) throw new Error('gemini unavailable');
  }
  if (GROQ_API_KEY) return askGroq(messages, opts);
  throw new Error('no LLM key configured');
}

async function sendLong(chatId, text) {
  const CHUNK = 4000;
  for (let i = 0; i < text.length; i += CHUNK) {
    await tgCall('sendMessage', { chat_id: chatId, text: text.slice(i, i + CHUNK) });
  }
}


// ---------- Build + approved publish ----------
const ALLOWED_EXT = new Set(['html', 'css', 'js', 'json', 'svg', 'txt', 'md', 'webmanifest']);
const MAX_FILES = 30;
const MAX_TOTAL = 500 * 1024;
const PENDING_TTL_MS = 30 * 60 * 1000;
const pending = new Map(); // id -> { chatId, name, files, expires }

function validateProject(p) {
  if (!p || typeof p !== 'object') throw new Error('bad project');
  const name = String(p.name || '').toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  if (!name) throw new Error('bad name');
  if (!Array.isArray(p.files) || !p.files.length || p.files.length > MAX_FILES) throw new Error('bad files');
  let total = 0;
  const files = p.files.map(f => {
    const fp = String(f.path || '');
    if (!/^[A-Za-z0-9._\/-]+$/.test(fp) || fp.startsWith('/') || fp.split('/').some(x => x === '' || x === '..' || x.startsWith('.'))) throw new Error('bad path ' + fp);
    const ext = fp.split('.').pop().toLowerCase();
    if (!ALLOWED_EXT.has(ext)) throw new Error('file type not allowed: ' + fp);
    const content = String(f.content ?? '');
    total += Buffer.byteLength(content);
    return { path: fp, content };
  });
  if (total > MAX_TOTAL) throw new Error('project too large');
  if (!files.some(f => f.path === 'index.html')) throw new Error('index.html missing');
  return { name, files };
}

const BUILD_PROMPT = `رجّع JSON واحد بس بالشكل ده بالظبط، من غير أي كلام تاني:
{"name":"اسم-قصير-بالانجليزي-بشرطات","summary":"سطرين بالمصري عن التطبيق","files":[{"path":"index.html","content":"..."}]}
القواعد: تطبيق ويب ثابت بس (HTML/CSS/JS من غير سيرفر ولا مكتبات تتنزل بـ npm). لازم index.html. مسارات نسبية، ومن غير مفاتيح سرية. الواجهة عربي RTL وتشتغل كويس على الموبايل. الكود كامل وشغال. أقصى عدد ملفات 12.`;

async function ghApi(method, urlPath, body) {
  const r = await fetch(`https://api.github.com/repos/${GH_REPO}/contents/${urlPath}`, {
    method,
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'ellathiy-builder-bot' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j };
}

async function publishProject(name, files) {
  for (const f of files) {
    const p = `${name}/${f.path}`.split('/').map(encodeURIComponent).join('/');
    const existing = await ghApi('GET', p + '?ref=main');
    const body = { message: `publish ${name}: ${f.path}`, content: f.b64 ? f.content : Buffer.from(f.content, 'utf8').toString('base64'), branch: 'main' };
    if (existing.status === 200 && existing.j.sha) body.sha = existing.j.sha;
    const res = await ghApi('PUT', p, body);
    if (res.status !== 200 && res.status !== 201) throw new Error(`github ${res.status} on ${f.path}: ${JSON.stringify(res.j).slice(0, 150)}`);
  }
  // Ask GitHub for one fresh Pages build after all files are in (many quick pushes can leave Pages stuck).
  try {
    await fetch(`https://api.github.com/repos/${GH_REPO}/pages/builds`, { method: 'POST', headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ellathiy-builder-bot' } });
  } catch (e) { console.error('pages build request failed', e.message); }
  return `${GH_PAGES_BASE}/${name}/`;
}

async function generateProject(idea) {
  const raw = await askLLM([{ role: 'user', content: `${BUILD_PROMPT}\n\nالمطلوب: ${idea}` }], { json: true, maxTokens: 16000, temperature: 0.6 });
  const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const parsed = JSON.parse(cleaned);
  const project = validateProject(parsed);
  project.summary = String(parsed.summary || '').slice(0, 400);
  return project;
}


function loadPreset(name, summary) {
  try {
    const dir = path.join(__dirname, 'presets', name);
    const files = fs.readdirSync(dir).map(fn => {
      const bin = /\.(png|jpg|ico)$/i.test(fn);
      const buf = fs.readFileSync(path.join(dir, fn));
      return bin ? { path: fn, content: buf.toString('base64'), b64: true } : { path: fn, content: buf.toString('utf8') };
    });
    return { name, summary, files };
  } catch (e) { console.error('preset', e.message); return null; }
}

async function seedPresets() {
  try {
    const mem = await loadMem();
    const owner = OWNER_CHAT_ID;
    if (!owner) return;
    mem.staged = mem.staged || {};
    const already = (mem.published || []).some(x => x.name === 'ibrahim-islam');
    if (!already && mem.ibrahim_ver !== 3 && (!mem.staged[owner] || mem.staged[owner].name === 'ibrahim-islam')) {
      const p = loadPreset('ibrahim-islam', 'موقع نكت Ibrahim Islam: نكت مصرية نضيفة، زرار نكتة جديدة، ومناسب للموبايل.');
      if (p) { mem.staged[owner] = p; mem.ibrahim_ver = 3; await saveMem(mem); console.log('seeded ibrahim-islam preset'); }
    }
    // One-time: send the approval button for the staged Ibrahim Islam site (the tap is still the only publish gate).
    const st = mem.staged[owner];
    if (false && st && st.name === 'ibrahim-islam' && mem.ibrahim_ver === 3 && !mem.ibrahim_btn_v3) {
      mem.ibrahim_btn_v3 = true; await saveMem(mem);
      await handlePublishRequest(owner, mem);
    }
  } catch (e) { console.error('seed failed', e.message); }
}


// ---------- Plain-language intent routing (slash commands stay as shortcuts) ----------
const INTENT_HINT = /(ابن[يى]|اعمل|اعملي|اعملّي|صمم|صمّم|سوي|اصنع|انشئ|أنشئ|عايز|عاوز|محتاج|موقع|تطبيق|لعبة|صفحة|منصة|صور[ةه]|ارسم|رسم|انشر|نشر|انزل|نزّل|ارفع|اونلاين|أونلاين|publish|build|image|draw|امسح المشروع|الغي المشروع|الغ[يى] المشروع|الجاهز)/i;

async function detectIntent(text, hasStaged) {
  if (!INTENT_HINT.test(text) || text.length > 1500) return { intent: 'chat' };
  const prompt = `صنّف رسالة المستخدم لنية واحدة. رجّع JSON بس بالشكل: {"intent":"...","text":"..."}
النوايا:
- build: عايز يبني موقع/تطبيق/لعبة/صفحة. حط في text وصف كامل واضح لللي عايزه (من كلامه).
- image: عايز صورة تتولّد أو يرسم حاجة. حط في text وصف الصورة (يفضّل بالإنجليزي مختصر).
- publish: عايز ينشر المشروع الجاهز أونلاين.
- show_staged: بيسأل إيه الجاهز/إيه اللي اتبنى.
- cancel: عايز يمسح المشروع الجاهز.
- chat: أي حاجة تانية (أسئلة، كلام عادي، شرح، كود في الشات).
فيه مشروع جاهز دلوقتي: ${hasStaged ? 'أيوه' : 'لأ'}.
لو مش متأكد، اختار chat.
رسالته: ${text}`;
  try {
    const raw = await askLLM([{ role: 'user', content: prompt }], { json: true, maxTokens: 400, temperature: 0 });
    const j = JSON.parse(raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());
    const intent = ['build', 'image', 'publish', 'show_staged', 'cancel', 'chat'].includes(j.intent) ? j.intent : 'chat';
    return { intent, text: String(j.text || '').trim() };
  } catch (e) {
    console.error('intent failed', String(e.message).slice(0, 120));
    if (/(انشر|نشر|انزل|نزّل|ارفع|اونلاين|أونلاين)/.test(text) && hasStaged) return { intent: 'publish' };
    if (/(امسح|الغ[يى])/.test(text) && hasStaged) return { intent: 'cancel' };
    if (/(صور[ةه]|ارسم|رسم)/.test(text)) return { intent: 'image', text };
    return { intent: 'chat' };
  }
}

async function routeIntent(chatId, text, mem) {
  const hasStaged = !!(mem.staged && mem.staged[chatId]);
  const it = await detectIntent(text, hasStaged);
  if (it.intent === 'build' && it.text) { await handleBuild(chatId, it.text, mem); return true; }
  if (it.intent === 'image' && it.text) { await handleImage(chatId, it.text); return true; }
  if (it.intent === 'publish') { await handlePublishRequest(chatId, mem); return true; }
  if (it.intent === 'show_staged') {
    const p = mem.staged && mem.staged[chatId];
    await tgCall('sendMessage', { chat_id: chatId, text: p ? `جاهز عندي: "${p.name}" (${p.files.length} ملف). قولي "انشره" وأبعتلك زرار الموافقة.` : 'مفيش مشروع جاهز دلوقتي.' });
    return true;
  }
  if (it.intent === 'cancel' && hasStaged) { delete mem.staged[chatId]; await saveMem(mem); await tgCall('sendMessage', { chat_id: chatId, text: 'مسحت المشروع الجاهز.' }); return true; }
  return false;
}

async function handleBuild(chatId, idea, mem) {
  if (!idea) { await tgCall('sendMessage', { chat_id: chatId, text: 'اكتب الأمر كده: /build وبعده وصف التطبيق اللي عايزه.' }); return; }
  await tgCall('sendChatAction', { chat_id: chatId, action: 'typing' });
  await tgCall('sendMessage', { chat_id: chatId, text: 'ماشي، بفكر وببني. ممكن ياخد دقيقة.' });
  let project;
  try {
    project = await generateProject(idea);
  } catch (e) {
    console.error('build failed', e.message);
    await tgCall('sendMessage', { chat_id: chatId, text: 'معرفتش أطلّع مشروع سليم المرة دي. جرب توصف الفكرة أبسط أو قسّمها، وأعيد المحاولة.' });
    return;
  }
  mem.staged = mem.staged || {};
  mem.staged[chatId] = project;
  await saveMem(mem);
  const list = project.files.map(f => `• ${f.path} (${Buffer.byteLength(f.content)} بايت)`).join('\n');
  await sendLong(chatId, `جهزت المشروع "${project.name}" ومحفوظ عندي، ومنشرتش حاجة.\n${project.summary}\n\nالملفات:\n${list}\n\nلما تحب تنشره اكتب /publish وهطلبلك موافقتك بزرار. /staged يعرض اللي جاهز، /cancel يمسحه.`);
}

async function handlePublishRequest(chatId, mem, quiet = false) {
  const project = mem.staged && mem.staged[chatId];
  if (!project) { if (!quiet) await tgCall('sendMessage', { chat_id: chatId, text: 'مفيش مشروع جاهز. اكتب /build وبعده وصف التطبيق.' }); return 'no_project'; }
  if (!GITHUB_TOKEN) { if (!quiet) await tgCall('sendMessage', { chat_id: chatId, text: 'النشر لسه مش متفعل (مفتاح GitHub مش متحط).' }); return 'no_token'; }
  const id = require('crypto').randomBytes(8).toString('hex');
  pending.set(id, { chatId, name: project.name, files: project.files, expires: Date.now() + PENDING_TTL_MS });
  const url = `${GH_PAGES_BASE}/${project.name}/`;
  await tgCall('sendMessage', {
    chat_id: chatId,
    text: `هنشر "${project.name}" (${project.files.length} ملف) على GitHub Pages، وهيظهر على:\n${url}\n\nأي حد معاه اللينك هيشوفه. موافق؟ (الموافقة صالحة 30 دقيقة ولنشرة واحدة بس)`,
    reply_markup: { inline_keyboard: [[{ text: 'موافق، انشر', callback_data: `pub:${id}` }, { text: 'لا، إلغاء', callback_data: `no:${id}` }]] },
  });
  return 'sent';
}

async function handleCallback(cb) {
  const chatId = String(cb.message?.chat?.id || '');
  const fromId = String(cb.from?.id || '');
  if (chatId !== OWNER_CHAT_ID || fromId !== OWNER_CHAT_ID) { await tgCall('answerCallbackQuery', { callback_query_id: cb.id }); return; }
  const [action, id] = String(cb.data || '').split(':');
  const item = pending.get(id);
  const clear = () => tgCall('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
  if (!item || item.chatId !== chatId || item.expires < Date.now()) {
    pending.delete(id);
    await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: 'الطلب ده انتهى. اكتب /publish من جديد.' });
    await clear();
    return;
  }
  pending.delete(id); // single use
  await clear();
  if (action === 'no') {
    await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: 'اتلغى.' });
    await tgCall('sendMessage', { chat_id: chatId, text: 'تمام، منشرتش حاجة.' });
    return;
  }
  if (action !== 'pub') { await tgCall('answerCallbackQuery', { callback_query_id: cb.id }); return; }
  await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: 'جاري النشر...' });
  try {
    const url = await publishProject(item.name, item.files);
    console.log('published', item.name);
    try { const m = await loadMem(); m.published = (m.published || []).filter(p => p.name !== item.name); m.published.unshift({ name: item.name, url, ts: Date.now() }); await saveMem(m); } catch (e) { console.error('record publish', e.message); }
    try { await tgCall('sendMessage', { chat_id: chatId, text: `اتنشر. ممكن ياخد دقيقة لحد ما يظهر:\n${url}` }); } catch (e) { console.error('notify failed', e.message); }
  } catch (e) {
    console.error('publish failed', e.message);
    await tgCall('sendMessage', { chat_id: chatId, text: 'النشر فشل. ممكن يكون المفتاح أو الصلاحيات. قولي وأشوف.' });
  }
}

// ---------- Voice notes ----------
async function downloadTgFile(fileId) {
  const info = await tgCall('getFile', { file_id: fileId });
  if (!info.ok) throw new Error('getFile failed');
  const r = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${info.result.file_path}`);
  if (!r.ok) throw new Error('download ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}

async function transcribeGemini(buf, mime, model) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [
        { text: 'اكتب بالظبط اللي اتقال في التسجيل ده بالعربي زي ما اتقال (لهجة مصرية). اكتب الكلام بس من غير أي إضافة.' },
        { inlineData: { mimeType: mime, data: buf.toString('base64') } },
      ] }],
      generationConfig: { temperature: 0, maxOutputTokens: 2048 },
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`gemini audio ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  return (j.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '').trim();
}

async function transcribeGroq(buf, mime) {
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime }), 'voice.ogg');
  form.append('model', 'whisper-large-v3-turbo');
  form.append('language', 'ar');
  form.append('response_format', 'json');
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${GROQ_API_KEY}` }, body: form,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`groq audio ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  return (j.text || '').trim();
}

async function transcribe(msg) {
  const media = msg.voice || msg.audio;
  if (!media) return '';
  const mime = (media.mime_type || 'audio/ogg').split(';')[0];
  const buf = await downloadTgFile(media.file_id);
  if (GEMINI_API_KEY) {
    for (const m of GEMINI_MODELS) {
      try { const t = await transcribeGemini(buf, mime, m); if (t) return t; } catch (e) { console.error(m, e.message.slice(0, 160)); }
    }
  }
  if (GROQ_API_KEY) return transcribeGroq(buf, mime);
  throw new Error('no transcription backend');
}

// ---------- Images (free Pollinations route, anonymous, rate-limited) ----------
let lastImageAt = 0;
let imageBusy = false;
async function handleImage(chatId, desc) {
  if (!desc) { await tgCall('sendMessage', { chat_id: chatId, text: 'اكتب /image وبعده وصف الصورة اللي عايزها.' }); return; }
  if (imageBusy) { await tgCall('sendMessage', { chat_id: chatId, text: 'لسه بعمل صورة، استنى شوية.' }); return; }
  const wait = 45000 - (Date.now() - lastImageAt);
  if (wait > 0) { await tgCall('sendMessage', { chat_id: chatId, text: `المصدر المجاني بيسمح بصورة كل 45 ثانية. جرب كمان ${Math.ceil(wait / 1000)} ثانية.` }); return; }
  imageBusy = true;
  try {
    await tgCall('sendChatAction', { chat_id: chatId, action: 'upload_photo' });
    let prompt = desc;
    try {
      const en = await askLLM([{ role: 'user', content: `Translate this image request into one detailed English image-generation prompt (max 40 words). Output only the prompt:\n${desc}` }], { maxTokens: 400, temperature: 0.4 });
      if (en && en.trim()) prompt = en.trim().slice(0, 400);
    } catch (e) { console.error('translate failed', e.message.slice(0, 120)); }
    lastImageAt = Date.now();
    const seed = Math.floor(Math.random() * 1e6);
    const r = await fetch(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=768&height=768&nologo=true&seed=${seed}`);
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) throw new Error('image status ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', desc.slice(0, 200));
    form.append('photo', new Blob([buf], { type }), 'image.jpg');
    const up = await fetch(`${TG}/sendPhoto`, { method: 'POST', body: form });
    const uj = await up.json();
    if (!uj.ok) throw new Error('sendPhoto ' + JSON.stringify(uj).slice(0, 120));
  } catch (e) {
    console.error('image failed', e.message);
    await tgCall('sendMessage', { chat_id: chatId, text: 'مقدرتش أطلّع الصورة دلوقتي. المصدر المجاني ساعات بيزحم. جرب تاني بعد دقيقة.' });
  } finally {
    imageBusy = false;
  }
}

async function handleMessage(msg) {
  const chatId = String(msg.chat?.id || '');
  if (chatId !== OWNER_CHAT_ID) {
    await tgCall('sendMessage', { chat_id: chatId, text: 'ده بوت خاص. مش مسموح ليك تستعمله.' });
    return;
  }
  const isVoice = !!(msg.voice || msg.audio);
  let text = (msg.text || '').trim();
  if (isVoice) {
    await tgCall('sendChatAction', { chat_id: chatId, action: 'typing' });
    try {
      text = await transcribe(msg);
    } catch (e) {
      console.error('voice failed', e.message);
      await tgCall('sendMessage', { chat_id: chatId, text: 'مقدرتش أسمع التسجيل ده. ابعته تاني أو اكتبلي الفكرة.' });
      return;
    }
    if (!text) { await tgCall('sendMessage', { chat_id: chatId, text: 'التسجيل طلع فاضي أو مش واضح. ابعته تاني.' }); return; }
    await tgCall('sendMessage', { chat_id: chatId, text: `🎤 سمعتك: ${text.slice(0, 600)}` });
  }
  if (!text) return;
  const cmdText = isVoice ? '' : text;

  const mem = await loadMem();
  const hist = mem.chats[chatId] || [];

  if (cmdText === '/start') {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: 'أهلاً بيك يا الليثي. أنا مساعد البناء بتاعك: ساعدني أفهم اللي عايز تبنيه وأنا أخطط وأكتب الكود معاك. أي خطوة حساسة (نشر، حسابات، صلاحيات) هقولك عليها الأول وأستنى موافقتك. ابدأ قولي شغال على إيه.',
    });
    return;
  }
  if (cmdText === '/login') { await sendLoginLink(chatId); return; }
  if (cmdText === '/reset') {
    mem.chats[chatId] = [];
    if (mem.log) mem.log[chatId] = [];
    await saveMem(mem);
    await tgCall('sendMessage', { chat_id: chatId, text: 'تمام، مسحت المحادثة. نبدأ من جديد.' });
    return;
  }

  if (cmdText === '/publish') { await handlePublishRequest(chatId, mem); return; }
  if (cmdText === '/build' || cmdText.startsWith('/build ')) { await handleBuild(chatId, text.slice(6).trim(), mem); return; }
  if (cmdText === '/image' || cmdText.startsWith('/image ')) { await handleImage(chatId, text.slice(6).trim()); return; }
  if (cmdText === '/preset ibrahim-islam') {
    const p = loadPreset('ibrahim-islam', 'موقع نكت Ibrahim Islam: نكت مصرية نضيفة، زرار نكتة جديدة، ومناسب للموبايل.');
    if (p) { mem.staged = mem.staged || {}; mem.staged[chatId] = p; await saveMem(mem); await tgCall('sendMessage', { chat_id: chatId, text: 'جهزت موقع Ibrahim Islam ومنشرتوش. اكتب /publish لو عايز تنشره.' }); }
    return;
  }
  if (cmdText === '/staged') {
    const p = mem.staged && mem.staged[chatId];
    await tgCall('sendMessage', { chat_id: chatId, text: p ? `جاهز عندي: "${p.name}" (${p.files.length} ملف). اكتب /publish للنشر.` : 'مفيش مشروع جاهز.' });
    return;
  }
  if (cmdText === '/cancel') {
    if (mem.staged) delete mem.staged[chatId];
    await saveMem(mem);
    await tgCall('sendMessage', { chat_id: chatId, text: 'مسحت المشروع الجاهز.' });
    return;
  }

  await tgCall('sendChatAction', { chat_id: chatId, action: 'typing' });
  if (!text.startsWith('/') && await routeIntent(chatId, text, mem)) return;
  try {
    const reply = await converse(chatId, text, 'telegram', mem);
    await sendLong(chatId, reply);
  } catch (e) {
    console.error('llm failed', e.message);
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: 'حصلت مشكلة وأنا بفكر. لو تكررت، ممكن نكون وصلنا للحد المجاني اليومي، جرب بعد شوية.',
    });
  }
}

// One brain for every surface (Telegram, web, PWA): same history, same memory.
async function converse(chatId, text, surface, memIn) {
  const mem = memIn || await loadMem();
  const hist = mem.chats[chatId] || [];
  hist.push({ role: 'user', content: text });
  const trimmed = hist.slice(-MAX_HISTORY);
  const reply = await askLLM(trimmed);
  trimmed.push({ role: 'assistant', content: reply });
  mem.chats[chatId] = trimmed;
  mem.log = mem.log || {};
  const log = mem.log[chatId] || [];
  const ts = Date.now();
  log.push({ role: 'user', content: text, surface, ts }, { role: 'assistant', content: reply, surface, ts: ts + 1 });
  mem.log[chatId] = log.slice(-200);
  await saveMem(mem);
  return reply;
}

// ---------- Web / PWA surface ----------
const sha = v => crypto.createHash('sha256').update(v).digest('hex');
const LOGIN_TTL = 5 * 60 * 1000;
const SESSION_TTL = 30 * 24 * 3600 * 1000;
const loginHits = new Map();

async function loadAuth() { return (await store.get('auth', null)) || { links: {}, sessions: {} }; }
function pruneAuth(a) {
  const now = Date.now();
  for (const k of Object.keys(a.links)) if (a.links[k] < now) delete a.links[k];
  for (const k of Object.keys(a.sessions)) if (a.sessions[k] < now) delete a.sessions[k];
}

async function sendLoginLink(chatId) {
  const a = await loadAuth(); pruneAuth(a);
  const token = crypto.randomBytes(24).toString('hex');
  a.links[sha(token)] = Date.now() + LOGIN_TTL;
  await store.set('auth', a);
  await tgCall('sendMessage', {
    chat_id: chatId,
    text: `ده لينك الدخول للتطبيق. بيشتغل مرة واحدة ولمدة 5 دقايق بس، ومتبعتوش لحد:\n${BASE_URL}/login?t=${token}`,
    disable_web_page_preview: true,
  });
}

function getCookie(req, name) {
  const m = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(name + '='));
  return m ? m.slice(name.length + 1) : '';
}

async function sessionOk(req) {
  const sid = getCookie(req, 'sid');
  if (!sid || !/^[a-f0-9]{64}$/.test(sid)) return false;
  const a = await loadAuth();
  const exp = a.sessions[sha(sid)];
  return !!exp && exp > Date.now();
}

function readBody(req, limit = 200000) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', c => { b += c; if (b.length > limit) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => resolve(b));
    req.on('error', reject);
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
};

function loginPage(token, bad) {
  const body = bad
    ? '<p>اللينك ده انتهى أو اتستخدم. ابعت /login للبوت على تليجرام وخد لينك جديد.</p>'
    : `<p>تدخل التطبيق؟</p><form method="POST" action="/login"><input type="hidden" name="t" value="${token}"><button>دخول</button></form>`;
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>دخول</title><body style="font-family:system-ui;background:#0f1419;color:#eee;display:grid;place-items:center;height:100vh;margin:0;text-align:center"><div>${body}<style>button{font-size:20px;padding:12px 36px;border:0;border-radius:12px;background:#2f9e6e;color:#fff}</style></div></body></html>`;
}

async function handleWeb(req, res) {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

  if (req.method === 'GET' && STATIC[p]) {
    const [file, type] = STATIC[p];
    try {
      const data = fs.readFileSync(path.join(__dirname, 'public', file));
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': p === '/sw.js' ? 'no-cache' : 'public, max-age=300' });
      res.end(data);
    } catch { res.writeHead(404); res.end('not found'); }
    return true;
  }

  if (p === '/login') {
    const hits = (loginHits.get(ip) || []).filter(t => t > Date.now() - 60000);
    if (hits.length >= 10) { res.writeHead(429); res.end('slow down'); return true; }
    if (req.method === 'GET') {
      const t = (u.searchParams.get('t') || '').replace(/[^a-f0-9]/g, '').slice(0, 64);
      const a = await loadAuth();
      const ok = t && a.links[sha(t)] && a.links[sha(t)] > Date.now();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(loginPage(t, !ok));
      return true;
    }
    if (req.method === 'POST') {
      hits.push(Date.now()); loginHits.set(ip, hits);
      const body = new URLSearchParams(await readBody(req, 2000));
      const t = (body.get('t') || '').replace(/[^a-f0-9]/g, '').slice(0, 64);
      const a = await loadAuth(); pruneAuth(a);
      const h = sha(t);
      if (!t || !a.links[h]) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(loginPage('', true)); return true; }
      delete a.links[h]; // single use
      const sid = crypto.randomBytes(32).toString('hex');
      a.sessions[sha(sid)] = Date.now() + SESSION_TTL;
      await store.set('auth', a);
      res.writeHead(303, {
        'Set-Cookie': `sid=${sid}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}`,
        Location: '/',
      });
      res.end();
      return true;
    }
  }

  if (p.startsWith('/pub/')) {
    const SITE = 'https://lathiykamel.github.io';
    const cors = { 'Access-Control-Allow-Origin': SITE, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    const pj = (code, obj) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return true; }
    const hits = (loginHits.get('pub:' + ip) || []).filter(t => t > Date.now() - 60000);
    if (hits.length >= 30) { pj(429, { error: 'slow' }); return true; }
    hits.push(Date.now()); loginHits.set('pub:' + ip, hits);
    if (req.method === 'GET' && p === '/pub/jokes') { const j = (await store.get('jokes_extra', [])) || []; pj(200, { jokes: j.map(x => ({ id: x.id, cat: x.cat, text: x.text })) }); return true; }
    if (req.method !== 'POST') { pj(405, { error: 'method' }); return true; }
    if (req.headers['x-requested-with'] !== 'app' || (req.headers.origin && req.headers.origin !== SITE)) { pj(403, { error: 'bad_request' }); return true; }
    let body = {};
    try { body = JSON.parse((await readBody(req, 5000)) || '{}'); } catch { pj(400, { error: 'bad_json' }); return true; }
    if (p === '/pub/admin/request') {
      const rh = (loginHits.get('req:' + ip) || []).filter(t => t > Date.now() - 600000);
      if (rh.length >= 3) { pj(429, { error: 'slow' }); return true; }
      rh.push(Date.now()); loginHits.set('req:' + ip, rh);
      const a = await loadAuth(); pruneAuth(a);
      const token = crypto.randomBytes(24).toString('hex');
      a.links[sha('j:' + token)] = Date.now() + LOGIN_TTL;
      await store.set('auth', a);
      await tgCall('sendMessage', { chat_id: OWNER_CHAT_ID, text: `لينك دخول الأدمن لموقع النكت. بيشتغل مرة واحدة و5 دقايق بس، ومتبعتوش لحد:\n${SITE}/ellathiy-builds/ibrahim-islam/#a=${token}`, disable_web_page_preview: true });
      pj(200, { ok: true }); return true;
    }
    if (p === '/pub/admin/exchange') {
      const t = String(body.t || '').replace(/[^a-f0-9]/g, '').slice(0, 64);
      const a = await loadAuth(); pruneAuth(a);
      const h = sha('j:' + t);
      if (!t || !a.links[h]) { pj(401, { error: 'bad_link' }); return true; }
      delete a.links[h];
      const sid = crypto.randomBytes(32).toString('hex');
      a.jsessions = a.jsessions || {};
      for (const k of Object.keys(a.jsessions)) if (a.jsessions[k] < Date.now()) delete a.jsessions[k];
      a.jsessions[sha(sid)] = Date.now() + SESSION_TTL;
      await store.set('auth', a);
      pj(200, { token: sid }); return true;
    }
    // everything below needs the admin token
    const bt = String(req.headers.authorization || '').replace(/^Bearer /, '');
    const a2 = await loadAuth();
    const exp = /^[a-f0-9]{64}$/.test(bt) && a2.jsessions && a2.jsessions[sha(bt)];
    if (!exp || exp < Date.now()) { pj(401, { error: 'admin_required' }); return true; }
    if (p === '/pub/admin/check') { pj(200, { ok: true }); return true; }
    if (p === '/pub/jokes/add') {
      const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
      const cat = String(body.cat || 'جديد').trim().slice(0, 30) || 'جديد';
      if (text.length < 5) { pj(400, { error: 'empty' }); return true; }
      const list = (await store.get('jokes_extra', [])) || [];
      if (list.length >= 2000) { pj(400, { error: 'full' }); return true; }
      if (list.some(x => x.text === text)) { pj(200, { ok: true, dup: true, count: list.length }); return true; }
      list.push({ id: crypto.randomBytes(5).toString('hex'), cat, text, at: Date.now() });
      await store.set('jokes_extra', list);
      pj(200, { ok: true, count: list.length }); return true;
    }
    if (p === '/pub/jokes/delete') {
      const list = (await store.get('jokes_extra', [])) || [];
      const n = list.filter(x => x.id !== String(body.id || ''));
      await store.set('jokes_extra', n);
      pj(200, { ok: true, count: n.length }); return true;
    }
    pj(404, { error: 'not_found' }); return true;
  }

  if (p.startsWith('/api/')) {
    if (!(await sessionOk(req))) { json(res, 401, { error: 'login_required' }); return true; }
    if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'app') { json(res, 403, { error: 'bad_request' }); return true; }
    const chatId = OWNER_CHAT_ID;
    let body = {};
    if (req.method === 'POST') { try { body = JSON.parse((await readBody(req)) || '{}'); } catch { json(res, 400, { error: 'bad_json' }); return true; } }

    if (p === '/api/me') { json(res, 200, { ok: true, store: store.mode(), publishing: !!GITHUB_TOKEN }); return true; }
    if (p === '/api/history') { const m = await loadMem(); json(res, 200, { messages: (m.log && m.log[chatId]) || [] }); return true; }
    if (p === '/api/chat') {
      const text = String(body.text || '').trim().slice(0, 4000);
      if (!text) { json(res, 400, { error: 'empty' }); return true; }
      try { json(res, 200, { reply: await converse(chatId, text, 'web') }); }
      catch (e) { console.error('web chat', e.message.slice(0, 160)); json(res, 502, { error: 'llm_failed' }); }
      return true;
    }
    if (p === '/api/reset') { const m = await loadMem(); m.chats[chatId] = []; if (m.log) m.log[chatId] = []; await saveMem(m); json(res, 200, { ok: true }); return true; }
    if (p === '/api/projects') {
      const m = await loadMem();
      const st = m.staged && m.staged[chatId];
      json(res, 200, { staged: st ? { name: st.name, summary: st.summary, files: st.files.map(f => f.path) } : null, published: m.published || [] });
      return true;
    }
    if (p === '/api/build') {
      const idea = String(body.idea || '').trim().slice(0, 2000);
      if (!idea) { json(res, 400, { error: 'empty' }); return true; }
      try {
        const project = await generateProject(idea);
        const m = await loadMem(); m.staged = m.staged || {}; m.staged[chatId] = project; await saveMem(m);
        json(res, 200, { staged: { name: project.name, summary: project.summary, files: project.files.map(f => f.path) } });
      } catch (e) { console.error('web build', e.message.slice(0, 160)); json(res, 502, { error: 'build_failed' }); }
      return true;
    }
    if (p === '/api/publish-request') {
      // Publishing is only ever approved by the Telegram button tap (same in-code rule as before).
      const m = await loadMem();
      const r = await handlePublishRequest(chatId, m, true);
      json(res, 200, { status: r || 'sent' });
      return true;
    }
    if (p === '/api/cancel-staged') { const m = await loadMem(); if (m.staged) delete m.staged[chatId]; await saveMem(m); json(res, 200, { ok: true }); return true; }
    if (p === '/api/logout') {
      const a = await loadAuth(); delete a.sessions[sha(getCookie(req, 'sid'))]; await store.set('auth', a);
      res.writeHead(200, { 'Set-Cookie': 'sid=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0', 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
      return true;
    }
    json(res, 404, { error: 'not_found' });
    return true;
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  try { if (await handleWeb(req, res)) return; } catch (e) { console.error('web', e.message); if (!res.headersSent) { res.writeHead(500); res.end('error'); } return; }
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, store: store.mode(), brain: GEMINI_API_KEY ? 'gemini' : (GROQ_API_KEY ? 'groq' : 'none'), rev: 'r6' }));
    return;
  }
  if (req.method === 'POST' && req.url === '/admin/preset-button') {
    // Sends the owner the Telegram approval button for a bundled preset. Publishing still needs his tap.
    if (req.headers['x-admin-secret'] !== WEBHOOK_SECRET) { res.writeHead(403); res.end('forbidden'); return; }
    const mem = await loadMem();
    const p = loadPreset('ibrahim-islam', 'موقع نكت Ibrahim Islam: نكت مصرية نضيفة بتصنيفات، لوجو كارتون، ومناسب للموبايل.');
    if (!p) { res.writeHead(500); res.end('no preset'); return; }
    mem.staged = mem.staged || {}; mem.staged[OWNER_CHAT_ID] = p; await saveMem(mem);
    const r = await handlePublishRequest(OWNER_CHAT_ID, mem);
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ result: r, files: p.files.map(f => f.path + ':' + f.content.length) }));
    return;
  }
  if (req.method === 'POST' && req.url === '/webhook') {
    if (req.headers['x-telegram-bot-api-secret-token'] !== WEBHOOK_SECRET) { res.writeHead(403); res.end('forbidden'); return; }
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      res.writeHead(200); res.end('ok');
      try {
        const update = JSON.parse(body);
        if (update.message) handleMessage(update.message).catch(e => console.error('handle', e.message));
        else if (update.callback_query) handleCallback(update.callback_query).catch(e => console.error('callback', e.message));
      } catch (e) { console.error('parse', e.message); }
    });
    return;
  }
  res.writeHead(404); res.end('not found');
});

server.listen(PORT, () => { console.log(`listening on ${PORT}`); seedPresets(); });
