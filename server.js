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

async function askGemini(messages) {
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
        generationConfig: { temperature: 0.8, maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: 'high' } },
      }),
    }
  );
  const j = await r.json();
  if (!r.ok) throw new Error(`gemini ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '';
}

async function askGroq(messages) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_API_KEY}` },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      temperature: 0.8,
      max_tokens: 8192,
      reasoning_effort: 'high',
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`groq ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j.choices?.[0]?.message?.content || '';
}

async function askLLM(messages) {
  if (GEMINI_API_KEY) {
    try { return await askGemini(messages); } catch (e) { console.error(e.message); if (!GROQ_API_KEY) throw e; }
  }
  if (GROQ_API_KEY) return askGroq(messages);
  throw new Error('no LLM key configured');
}

async function sendLong(chatId, text) {
  const CHUNK = 4000;
  for (let i = 0; i < text.length; i += CHUNK) {
    await tgCall('sendMessage', { chat_id: chatId, text: text.slice(i, i + CHUNK) });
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
      } catch (e) { console.error('parse', e.message); }
    });
    return;
  }
  res.writeHead(404); res.end('not found');
});

server.listen(PORT, () => console.log(`listening on ${PORT}`));
