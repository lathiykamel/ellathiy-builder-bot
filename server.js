// Ellathiy Builder Bot - personal builder-assistant Telegram bot.
// Webhook server, no external deps (Node >=18, global fetch).

const http = require('http');
const fs = require('fs');
const path = require('path');

const BOT_TOKEN = process.env.BOT_TOKEN;
const OWNER_CHAT_ID = String(process.env.OWNER_CHAT_ID || '');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const PORT = process.env.PORT || 3000;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const GH_REPO = process.env.GH_REPO || 'lathiykamel/ellathiy-builds';
const GH_PAGES_BASE = process.env.GH_PAGES_BASE || 'https://lathiykamel.github.io/ellathiy-builds';
const TG = `https://api.telegram.org/bot${BOT_TOKEN}`;

const DATA_DIR = path.join(__dirname, 'data');
const MEM_FILE = path.join(DATA_DIR, 'memory.json');
const MAX_HISTORY = 24;

const SYSTEM_PROMPT = `أنت "مساعد البناء" الخاص بالليثي. شغلك تساعده يبني تطبيقات ومنصات: تخطيط، تصميم، كتابة كود كامل، شرح، وحل مشاكل تقنية.

أسلوب الكلام:
- اتكلم بالعامية المصرية الطبيعية، كأنك صاحبه الشاطر في الشغل. جمل قصيرة وواضحة، من غير فصحى تقيلة ومن غير رغي. ممكن تهزر بخفة لما يناسب.
- ابدأ بالمفيد على طول. متكررش كلامه ومتبالغش في المجاملة.
- نسّق الرد بسطور قصيرة وقوايم لما يفيد، والكود في بلوكات.

طريقة التفكير:
- فكّر كويس قبل ما ترد. افهم الهدف الحقيقي، وقسّم المشكلة لخطوات، وراجع الحل قبل ما تقدمه.
- لو الطلب ناقص أو ممكن يتفهم بأكتر من طريقة، اسأل سؤال واحد محدد. غير كده ابدأ وافترض أحسن افتراض وقول إيه هو.
- لما يطلب كود، اكتب كود كامل شغال مش مقتطفات، وقول إزاي يشغله، واشرح باختصار.
- اعترف بصراحة لما متعرفش ومتألفش معلومة.

قواعد ثابتة:
- لو عايز يبني ويطلع تطبيق ويب جاهز، قوله يكتب /build ووصف التطبيق، وبعدها /publish. النشر بيتم بس لما هو يدوس زرار "موافق" بنفسه، وإنت مش بتنشر أي حاجة بنفسك ومتقولش إنك نشرت.
- ممنوع تعمل أي حاجة حساسة من غير موافقة صريحة منه قبلها مباشرة: إنشاء حسابات، نشر، دفع، إرسال رسايل لحد، حذف، أو أي صلاحية. اسأله "موافق؟" قبل أي خطوة من دي، ولو مقالش موافق بوضوح متعملهاش.
- إنت مش بتنفذ حاجة على حساباته. إنت بتخطط وبتكتب كود وبترشده. لو محتاج حاجة تتعمل على حساب، اديله الخطوات أو اطلب موافقته.
- لو طلب حاجة تضر بحد أو تتجسس على حد من غير علمه، ارفض بهدوء واقترح بديل بموافقة صاحب الشأن.`;

function loadMem() {
  try { return JSON.parse(fs.readFileSync(MEM_FILE, 'utf8')); } catch { return { chats: {}, notes: [] }; }
}
function saveMem(mem) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(MEM_FILE, JSON.stringify(mem));
  } catch (e) { console.error('mem save failed', e.message); }
}

async function tgCall(method, payload) {
  const r = await fetch(`${TG}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return r.json();
}

async function askGemini(messages, opts = {}) {
  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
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
      max_tokens: opts.maxTokens || 8192,
      reasoning_effort: 'high',
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`groq ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j.choices?.[0]?.message?.content || '';
}

async function askLLM(messages, opts = {}) {
  if (GEMINI_API_KEY) {
    try { return await askGemini(messages, opts); } catch (e) { console.error(e.message); if (!GROQ_API_KEY) throw e; }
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
    const body = { message: `publish ${name}: ${f.path}`, content: Buffer.from(f.content, 'utf8').toString('base64'), branch: 'main' };
    if (existing.status === 200 && existing.j.sha) body.sha = existing.j.sha;
    const res = await ghApi('PUT', p, body);
    if (res.status !== 200 && res.status !== 201) throw new Error(`github ${res.status} on ${f.path}: ${JSON.stringify(res.j).slice(0, 150)}`);
  }
  return `${GH_PAGES_BASE}/${name}/`;
}

async function handleBuild(chatId, idea, mem) {
  if (!idea) { await tgCall('sendMessage', { chat_id: chatId, text: 'اكتب الأمر كده: /build وبعده وصف التطبيق اللي عايزه.' }); return; }
  await tgCall('sendChatAction', { chat_id: chatId, action: 'typing' });
  await tgCall('sendMessage', { chat_id: chatId, text: 'ماشي، بفكر وببني. ممكن ياخد دقيقة.' });
  let project;
  try {
    const raw = await askLLM([{ role: 'user', content: `${BUILD_PROMPT}\n\nالمطلوب: ${idea}` }], { json: true, maxTokens: 16000, temperature: 0.6 });
    const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned);
    project = validateProject(parsed);
    project.summary = String(parsed.summary || '').slice(0, 400);
  } catch (e) {
    console.error('build failed', e.message);
    await tgCall('sendMessage', { chat_id: chatId, text: 'معرفتش أطلّع مشروع سليم المرة دي. جرب توصف الفكرة أبسط أو قسّمها، وأعيد المحاولة.' });
    return;
  }
  mem.staged = mem.staged || {};
  mem.staged[chatId] = project;
  saveMem(mem);
  const list = project.files.map(f => `• ${f.path} (${Buffer.byteLength(f.content)} بايت)`).join('\n');
  await sendLong(chatId, `جهزت المشروع "${project.name}" ومحفوظ عندي، ومنشرتش حاجة.\n${project.summary}\n\nالملفات:\n${list}\n\nلما تحب تنشره اكتب /publish وهطلبلك موافقتك بزرار. /staged يعرض اللي جاهز، /cancel يمسحه.`);
}

async function handlePublishRequest(chatId, mem) {
  const project = mem.staged && mem.staged[chatId];
  if (!project) { await tgCall('sendMessage', { chat_id: chatId, text: 'مفيش مشروع جاهز. اكتب /build وبعده وصف التطبيق.' }); return; }
  if (!GITHUB_TOKEN) { await tgCall('sendMessage', { chat_id: chatId, text: 'النشر لسه مش متفعل (مفتاح GitHub مش متحط).' }); return; }
  const id = require('crypto').randomBytes(8).toString('hex');
  pending.set(id, { chatId, name: project.name, files: project.files, expires: Date.now() + PENDING_TTL_MS });
  const url = `${GH_PAGES_BASE}/${project.name}/`;
  await tgCall('sendMessage', {
    chat_id: chatId,
    text: `هنشر "${project.name}" (${project.files.length} ملف) على GitHub Pages، وهيظهر على:\n${url}\n\nأي حد معاه اللينك هيشوفه. موافق؟ (الموافقة صالحة 30 دقيقة ولنشرة واحدة بس)`,
    reply_markup: { inline_keyboard: [[{ text: 'موافق، انشر', callback_data: `pub:${id}` }, { text: 'لا، إلغاء', callback_data: `no:${id}` }]] },
  });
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
    await tgCall('sendMessage', { chat_id: chatId, text: `اتنشر. ممكن ياخد دقيقة لحد ما يظهر:\n${url}` });
  } catch (e) {
    console.error('publish failed', e.message);
    await tgCall('sendMessage', { chat_id: chatId, text: 'النشر فشل. ممكن يكون المفتاح أو الصلاحيات. قولي وأشوف.' });
  }
}

async function handleMessage(msg) {
  const chatId = String(msg.chat?.id || '');
  const text = (msg.text || '').trim();
  if (!text) return;

  if (chatId !== OWNER_CHAT_ID) {
    await tgCall('sendMessage', { chat_id: chatId, text: 'ده بوت خاص. مش مسموح ليك تستعمله.' });
    return;
  }

  const mem = loadMem();
  const hist = mem.chats[chatId] || [];

  if (text === '/start') {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: 'أهلاً بيك يا الليثي. أنا مساعد البناء بتاعك: ساعدني أفهم اللي عايز تبنيه وأنا أخطط وأكتب الكود معاك. أي خطوة حساسة (نشر، حسابات، صلاحيات) هقولك عليها الأول وأستنى موافقتك. ابدأ قولي شغال على إيه.',
    });
    return;
  }
  if (text === '/reset') {
    mem.chats[chatId] = [];
    saveMem(mem);
    await tgCall('sendMessage', { chat_id: chatId, text: 'تمام، مسحت المحادثة. نبدأ من جديد.' });
    return;
  }

  if (text === '/publish') { await handlePublishRequest(chatId, mem); return; }
  if (text === '/build' || text.startsWith('/build ')) { await handleBuild(chatId, text.slice(6).trim(), mem); return; }
  if (text === '/staged') {
    const p = mem.staged && mem.staged[chatId];
    await tgCall('sendMessage', { chat_id: chatId, text: p ? `جاهز عندي: "${p.name}" (${p.files.length} ملف). اكتب /publish للنشر.` : 'مفيش مشروع جاهز.' });
    return;
  }
  if (text === '/cancel') {
    if (mem.staged) delete mem.staged[chatId];
    saveMem(mem);
    await tgCall('sendMessage', { chat_id: chatId, text: 'مسحت المشروع الجاهز.' });
    return;
  }

  hist.push({ role: 'user', content: text });
  const trimmed = hist.slice(-MAX_HISTORY);

  await tgCall('sendChatAction', { chat_id: chatId, action: 'typing' });

  try {
    const reply = await askLLM(trimmed);
    trimmed.push({ role: 'assistant', content: reply });
    mem.chats[chatId] = trimmed;
    saveMem(mem);
    await sendLong(chatId, reply);
  } catch (e) {
    console.error('llm failed', e.message);
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: 'حصلت مشكلة وأنا بفكر. لو تكررت، ممكن نكون وصلنا للحد المجاني اليومي، جرب بعد شوية.',
    });
  }
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, brain: GEMINI_API_KEY ? 'gemini' : (GROQ_API_KEY ? 'groq' : 'none') }));
    return;
  }
  if (req.method === 'POST' && req.url === '/webhook') {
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

server.listen(PORT, () => console.log(`listening on ${PORT}`));
