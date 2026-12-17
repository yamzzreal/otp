const { Telegraf } = require('telegraf');
const fs = require('fs');
const axios = require('axios');

const BOT_TOKEN = '9224478046:AAFYaMIXwR-FMGzjphvoAaJu4KuUxZ9OspY';
const OWNER_ID = '8920279824';
const BOT_IMAGE_URL = 'https://files.catbox.moe/m2rc15.png';
const START_AUDIO_URL = 'https://digital-fuchsia-pwpzoof5.edgeone.dev/';
const SLIDE_VIDEO_URL = 'https://videotourl.com/videos/1796824973970-4aa29ae4-17ed-4ab6-aa44-a3f0cfcaa0d7.mp4';
const MUSIC_API_BASE = 'https://api-faa.my.id/faa';
const VISIONSMS_API_BASE = 'https://visionsms.net/api/v1';
const VISIONSMS_TRAFFIC_LIMIT = 100;
const DB_FILE = './database_new.json';
const SESI_TTL_MS = 15 * 60 * 1000;
const MAKS_HASIL = 100;
const TRAFFIC_REFRESH_MS = 20 * 1000;
const OTP_POLL_MS = 10 * 1000;
const OTP_BATCH_SIZE = 1;
const OTP_CACHE_MAX = 50;
const OTP_FRESH_MAX_AGE_MS = 10 * 60 * 1000;
const OTP_SEEN_TTL = 60 * 60 * 1000;
const OTP_SEEN_MAX = 2000;
const SEND_RETRY = 1;
const NO_GB_REASON = 'belum ada gb otp terdaftar, gunakan /addgbotp di group';
const TG_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const BOOT_TIME_MS = Date.now();
const VISIONSMS_API_KEYS = [
process.env.VISIONSMS_API_KEY_1 || 'vs__Ow-DzsoKwn0SX1sNFu5Po15c3xgDu08mHQrPSh8zrs',
process.env.VISIONSMS_API_KEY_2 || 'vs_sxABdOQOByfzIOxiD3SHxi44YBROP7MdMVwdpRfCs6s'
];

if (VISIONSMS_API_KEYS.length !== 2) {
    throw new Error('Harus mengisi 2 VisionSMS API Key!');
}

let activeVisionKeyIndex = 0;

function getVisionApiKey() {
    return VISIONSMS_API_KEYS[activeVisionKeyIndex];
}

setInterval(() => {
    activeVisionKeyIndex =
        (activeVisionKeyIndex + 1) % VISIONSMS_API_KEYS.length;

    console.log(
        `[VISION ROTATION] Berpindah ke API KEY ${activeVisionKeyIndex + 1}`
    );
}, 20 * 1000);

let BOT_NAME = '🄱🄰🄱🅄 🄾🅃🄿 1';
const BOT_NAMES = [
    '🄱🄰🄱🅄 🄾🅃🄿 1',
    '🄱🄰🄱🅄 🄾🅃🄿 2'
];

let botNameIndex = 0;

setInterval(() => {
    botNameIndex = (botNameIndex + 1) % BOT_NAMES.length;

    BOT_NAME = BOT_NAMES[botNameIndex];

    console.log(`[BOT NAME] ${BOT_NAME}`);
}, 20 * 1000);
const bot = new Telegraf(BOT_TOKEN, { handlerTimeout: 90000 });

const defaultConfig = () => ({ notification_group_ids: [], verification_group_ids: [], is_muted: false });
let db = { users: {}, otp_groups: [], otp_cache: [], otp_sent_history: [], config: defaultConfig() };

const sesiInput = new Map();
const sesiHasil = new Map();
const otpSeen = new Map();
const otpLocks = new Set();
let baselineInitialized = false;
let lastKnownTrafficIds = new Set();

const uniqStr = (arr) => [...new Set(arr.map(String))];

const loadDB = () => {
    try {
        if (!fs.existsSync(DB_FILE)) return;
        const loaded = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
        db = { ...db, ...loaded };
        const cfg = { ...defaultConfig(), ...(db.config || {}) };
        db.config = {
            notification_group_ids: uniqStr(Array.isArray(cfg.notification_group_ids) ? cfg.notification_group_ids : []),
            verification_group_ids: uniqStr(Array.isArray(cfg.verification_group_ids) ? cfg.verification_group_ids : []),
            is_muted: typeof cfg.is_muted === 'boolean' ? cfg.is_muted : false
        };
        db.otp_groups = uniqStr(Array.isArray(db.otp_groups) ? db.otp_groups : []);
        db.otp_cache = Array.isArray(db.otp_cache) ? db.otp_cache.slice(0, OTP_CACHE_MAX) : [];
        db.otp_sent_history = Array.isArray(db.otp_sent_history) ? db.otp_sent_history : [];
        db.users = db.users && typeof db.users === 'object' ? db.users : {};
    } catch (e) { console.error('DB Load Error', e.message); }
};

const saveDB = () => {
    try {
        const tmp = DB_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
        fs.renameSync(tmp, DB_FILE);
    } catch (e) { console.error('DB Save Error', e.message); }
};

loadDB();

const TB_MAP = {};
'abcdefghijklmnopqrstuvwxyz'.split('').forEach((c, i) => { TB_MAP[c] = String.fromCodePoint(0x1D5EE + i); });
'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((c, i) => { TB_MAP[c] = String.fromCodePoint(0x1D5D4 + i); });
'0123456789'.split('').forEach((c, i) => { TB_MAP[c] = String.fromCodePoint(0x1D7EC + i); });
const tb = (str) => String(str).split('').map(c => TB_MAP[c] || c).join('');

const escHtml = (v) => String(v ?? '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'/g, '"');
const esc = escHtml;

const jeda = (ms) => new Promise(r => setTimeout(r, ms));

const formatWaktu = () => {
    const d = new Date();
    const bln = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
    return `${d.getDate().toString().padStart(2, '0')} ${bln[d.getMonth()]} ${d.getFullYear()} | ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
};

const PREMIUM_EMOJIS = {
    '✅': '5206607081334906820', '❌': '5210952531676504517', '❓': '5436113877181941026', '‼️': '5440660757194744323', '⚠️': '5447644880824181073', '🔴': '5420323339723881652', '☁️': '5467538555158943525', '📊': '5231200819986047254', '📈': '5449683594425410231', '📉': '5447183459602669338', '🔔': '5458603043203327669', '📌': '5397782960512444700', '💵': '5409048419211682843', '📎': '5305265301917549162', 'ℹ️': '5323442290708985472', '👍': '5337080053119336309', '▶️': '5348125953090403204', '⏸️': '5359543311897998264', '🔄': '5375338737028841420', '🆕': '5382357040008021292', '🔝': '5415655814079723871', '⏳': '5440621591387980068', '📍': '5391032818111363540', '➕': '5397916757333654639', '⭐': '5438496463044752972', '🔖': '5222444124698853913', '✉️': '5253742260054409879', '🔒': '5296369303661067030', '⚙️': '5341715473882955310', '🔊': '5388632425314140043', '⬇️': '5386367538735104399', '📅': '5413879192267805083', '💡': '5422439311196834318', '🆓': '5406756500108501710', '✏️': '5395444784611480792', '🏷': '5406683434124859552', '🚩': '5460755126761312667', '🦅': '5226648283501336346', '✈️': '5206208353751024833', '🎵': '5206421491503088521', '📸': '5206383450977750405', '🎮': '5204222562736819197', '🐦': '5204061664671976334', '💙': '5206488346964018944', '💼': '5206577300031684638', '💳': '5204357742537492089', '🤖': '5204297737549401749', '💛': '5206603503627158548', '🦊': '5206467129825576500', '🌐': '5206714141984708098', '🧭': '5204393950586614794', '🌊': '5204049982360930089', '🔍': '5206308821626012868', '🖼': '5206286797033713693', '🎬': '5206200751658911590', '🎨': '5206378662089214861', '🌀': '5206629470999429299', '📝': '5204024191082318452', '🔁': '4970142833605345805', '❤️': '4996980495100150380', '🚫': '5872829476143894491', '❗': '5879813604068298387', '🌍': '5778184941154078090', '📋': '5877301185639091664', '👤': '5879770735999717115', '🗃️': '5967456680940671207', '⏺️': '5846024087033353251', '🗑️': '5879896690210639947', '🔐': '5886505193180239900', '🧹': '6007942490076745785', '🛠️': '5988023995125993550', '✂️': '6007895992760799065', '🏆': '5935847413859225147', '🎭': '5890794491119407338', '📱': '5987917196469213507', '👁️': '5960714448894507968', '👥': '5942877472163892475', '🧪': '5913787972200698353', '🎙️': '5909015791088439934', '👛': '5769403330761593044', '🛜': '5839354140261619193', '📶': '5877316724830768997', '📦': '5924720918826848520', '🎛️': '5875033614705136471', '💶': '5233326571099534068', '💷': '5290017777132366430', '💴': '5278751923338490157', '🔵': '5206329063806985992', '🟢': '5411225014148014937', '🟡': '5422439311196834318', '🟣': '5413879192267805083', '⚫': '5420323339723881652', '⚪': '5467538555158943525', '🟤': '5440621591387980068', '🔶': '5391032818111363540', '🔷': '5397916757333654639', '🔸': '5438496463044752972', '🔹': '5222444124698853913', '🔺': '5253742260054409879', '🔻': '5290660757194744323', '💠': '5341715473882955310', '🔳': '5388632425314140043', '🔲': '5386367538735104399', '🎧': '5206421491503088521', '💬': '5443038326535759644', '💤': '5462932554921290978', '✨': '5325547803936572038', '📱': '6030366973890661997'
};

function injectPremiumEmojis(text) {
    if (typeof text !== 'string') return text;

    const protectedSpans = [];

    let out = text.replace(
        /<tg-emoji\b[^>]*>[\s\S]*?<\/tg-emoji>/gi,
        (match) => {
            const token = `\u0000TG${protectedSpans.length}\u0000`;
            protectedSpans.push(match);
            return token;
        }
    );

    const emojis = Object.entries(PREMIUM_EMOJIS)
        .sort((a, b) => b[0].length - a[0].length);

    for (const [emoji, id] of emojis) {
        out = out.split(emoji).join(
            `<tg-emoji emoji-id="${id}">${emoji}</tg-emoji>`
        );
    }

    return out.replace(
        /\u0000TG(\d+)\u0000/g,
        (_, i) => protectedSpans[Number(i)] || ''
    );
}

function stripRichTags(html = '') {
    return String(html || '')
        .replace(/<\s*br\s*\/?>/gi, '\n')
        .replace(/<\s*hr\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/</gi, '<')
        .replace(/>/gi, '>')
        .replace(/"/gi, '"')
        .replace(/'/gi, "'")
        .replace(/&/gi, '&')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

const htmlToFallback = (html) => {
    const cleaned = String(html || '')
        .replace(/<tg-thinking>[\s\S]*?<\/tg-thinking>/gi, '')
        .replace(/<tg-button-row>[\s\S]*?<\/tg-button-row>/gi, '')
        .replace(/<img\b[^>]*>/gi, '')
        .replace(/<audio\b[^>]*>/gi, '')
        .replace(/<video\b[^>]*>[\s\S]*?<\/video>/gi, '')
        .replace(/<tg-slideshow>[\s\S]*?<\/tg-slideshow>/gi, '')
        .replace(/<tg-emoji\b[^>]*>([\s\S]*?)<\/tg-emoji>/gi, '$1')
        .replace(/<hr\s*\/?>/gi, '\n──────────\n')
        .replace(/<\/t[dh]>/gi, '   ')
        .replace(/<\/tr>|<\/h[1-6]>|<\/p>|<\/div>|<\/footer>|<br\s*\/?>/gi, '\n')
        .replace(/<(?!\/?(?:b|i|u|s|code|pre|a|tg-spoiler)\b)[^>]*>/gi, '')
        .replace(/<tg-spoiler>([\s\S]*?)<\/tg-spoiler>/gi, '<span class="tg-spoiler">$1</span>')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    if (cleaned.length <= 4000) return cleaned;
    return escHtml(stripRichTags(cleaned).slice(0, 3000));
};

function richDraftId() {
    return (Date.now() + Math.floor(Math.random() * 1000)) % 2147483647 || 1;
}

function inferLoadingText(text = '') {
    const raw = String(text || '').toLowerCase();
    if (/play|music|lagu/.test(raw)) return 'Memuat Player Music';
    if (/traffic|flag|layanan|nomor/.test(raw)) return 'Memuat Traffic Layanan';
    if (/otp/.test(raw)) return 'Memuat Data OTP';
    if (/menu|welcome|dashboard/.test(raw)) return 'Memuat Menu Utama';
    return 'Loading...';
}

let richDraftDisabled = false;
let richMessageDisabled = false;

async function sendRichMessageDraftSafe(chatId, loadingText = 'Loading...') {
    if (!chatId || richDraftDisabled) return null;
    const label = inferLoadingText(loadingText).replace(/\s+/g, ' ').trim().slice(0, 80) || 'Loading...';
    const boxes = ['[■□□□]', '[■■□□]', '[■■■□]', '[■■■■]'];
    const bar = `${boxes[Math.floor(Math.random() * boxes.length)]} ${label}`;
    try {
        const res = await axios.post(
            `${TG_API}/sendRichMessageDraft`,
            { chat_id: chatId, draft_id: richDraftId(), rich_message: { html: `<tg-thinking>${escHtml(bar)}</tg-thinking>` } },
            { timeout: 8000, validateStatus: () => true }
        );
        if (res.data?.ok) return res.data.result;
        if (/method not found|unsupported|unknown method/i.test(String(res.data?.description || ''))) richDraftDisabled = true;
        return null;
    } catch (e) { return null; }
}

function richToPlainButtons(html) {
    const rows = [];
    const rowRegex = /<tg-button-row>([\s\S]*?)<\/tg-button-row>/gi;
    let rowMatch;
    while ((rowMatch = rowRegex.exec(html)) !== null) {
        const buttons = [];
        const btnRegex = /<tg-button\b([^>]*)>([\s\S]*?)<\/tg-button>/gi;
        let btnMatch;
        while ((btnMatch = btnRegex.exec(rowMatch[1])) !== null) {
            const attrs = btnMatch[1];
            const label = stripRichTags(btnMatch[2]).slice(0, 64) || 'Button';
            const type = (attrs.match(/type="([^"]+)"/i) || [])[1] || '';
            const data = (attrs.match(/data="([^"]+)"/i) || [])[1] || '';
            const url = (attrs.match(/url="([^"]+)"/i) || [])[1] || '';
            const copy = (attrs.match(/copy_text="([^"]+)"/i) || [])[1] || '';
            if (type === 'callback_data' && data) buttons.push({ text: label, callback_data: data, style: 'primary' });
            else if (type === 'url' && url) buttons.push({ text: label, url, style: 'primary' });
            else if (type === 'copy_text' && copy) buttons.push({ text: label, copy_text: { text: copy }, style: 'primary' });
        }
        if (buttons.length) rows.push(buttons);
    }
    return rows;
}

const keyboardExtra = (html) => {
    const rows = richToPlainButtons(html);
    return rows.length ? { reply_markup: { inline_keyboard: rows } } : {};
};

async function postRich(method, payload, timeout) {
    if (richMessageDisabled) return null;
    try {
        const res = await axios.post(`${TG_API}/${method}`, payload, { timeout, validateStatus: () => true });
        if (res.data?.ok) return res.data.result;
        if (/method not found|unsupported|unknown method/i.test(String(res.data?.description || ''))) richMessageDisabled = true;
        return null;
    } catch (e) { return null; }
}

async function sendPlainFallback(chatId, html) {
    return bot.telegram.sendMessage(chatId, htmlToFallback(html), {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...keyboardExtra(html)
    });
}

async function editPlainFallback(chatId, messageId, html) {
    try {
        return await bot.telegram.editMessageText(chatId, messageId, undefined, htmlToFallback(html), {
            parse_mode: 'HTML',
            disable_web_page_preview: true,
            ...keyboardExtra(html)
        });
    } catch (e) {
        if (/message is not modified/i.test(String(e.message || ''))) return { message_id: messageId };
        throw e;
    }
}

async function kirimRich(chatId, html) {
    if (!chatId) return null;
    await bot.telegram.sendChatAction(chatId, 'typing').catch(() => {});
    const payload = { chat_id: chatId, rich_message: { html: injectPremiumEmojis(html) } };
    for (let attempt = 0; attempt <= SEND_RETRY; attempt++) {
        const sent = await postRich('sendRichMessage', payload, 20000);
        if (sent && sent.message_id) return sent;
        if (richMessageDisabled) break;
        await jeda(700 * (attempt + 1));
    }
    return sendPlainFallback(chatId, html).catch(() => null);
}

function sensorNomor(nomor) {
    return String(nomor).slice(0, 6) + '𝐘𝐀𝐌𝐙𝐙';
}

async function kirimRichWithMedia(chatId, html) {
    if (!chatId) return null;
    await bot.telegram.sendChatAction(chatId, 'typing').catch(() => {});

    const mediaTags = [
        `<img src="${escHtml(BOT_IMAGE_URL)}"/>`,
        `<video src="${escHtml(SLIDE_VIDEO_URL)}" autoplay="true" loop="true" mute="true"></video>`
    ].join('\n');

    const fullHtml = `<tg-slideshow>\n${mediaTags}\n</tg-slideshow>\n${html}`;

    const payload = { chat_id: chatId, rich_message: { html: injectPremiumEmojis(fullHtml) } };
    for (let attempt = 0; attempt <= SEND_RETRY; attempt++) {
        const sent = await postRich('sendRichMessage', payload, 20000);
        if (sent && sent.message_id) return sent;
        if (richMessageDisabled) break;
        await jeda(700 * (attempt + 1));
    }
    return sendPlainFallback(chatId, html).catch(() => null);
}

async function kirimOtpHtml(chatId, textHtml, replyMarkup = null) {
    if (!chatId) return null;
    const richSent = await kirimRich(chatId, textHtml);
    if (richSent && richSent.message_id) {
        if (replyMarkup && replyMarkup.inline_keyboard) {
            try {
                await bot.telegram.editMessageReplyMarkup(chatId, richSent.message_id, undefined, replyMarkup);
            } catch (e) {}
        }
        return richSent;
    }
    const extra = {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
    };
    for (let attempt = 0; attempt <= SEND_RETRY; attempt++) {
        try {
            const sent = await bot.telegram.sendMessage(chatId, htmlToFallback(textHtml), extra);
            if (sent && sent.message_id) return sent;
        } catch (e) {
            if (attempt === SEND_RETRY) {
                try {
                    return await bot.telegram.sendMessage(chatId, stripRichTags(textHtml), {
                        disable_web_page_preview: true,
                        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
                    });
                } catch (e2) {
                    return null;
                }
            }
            await jeda(600 * (attempt + 1));
        }
    }
    return null;
}

function getActiveVisionKeyLabel() {
    return `API KEY ${activeVisionKeyIndex + 1}`;
}

async function editRichTG(chatId, messageId, html) {
    if (!chatId || !messageId) return null;
    if (!richMessageDisabled) {
        const fullHtml = injectPremiumEmojis(html);
        for (const method of ['editRichMessage', 'editMessageRichText']) {
            try {
                const res = await axios.post(
                    `${TG_API}/${method}`,
                    { chat_id: chatId, message_id: messageId, rich_message: { html: fullHtml } },
                    { timeout: 15000, validateStatus: () => true }
                );
                if (res.data?.ok) return res.data.result;
                if (/message is not modified/i.test(String(res.data?.description || ''))) return { message_id: messageId };
            } catch (e) {}
        }
    }
    try {
        return await editPlainFallback(chatId, messageId, html);
    } catch (e) {
        return null;
    }
}

const hapusPesanAman = async (chatId, messageId) => {
    if (!chatId || !messageId) return;
    await bot.telegram.deleteMessage(chatId, messageId).catch(() => {});
};

const hapusLaluKirim = async (chatId, messageId, html) => {
    await hapusPesanAman(chatId, messageId);
    return kirimRich(chatId, html);
};

const tgRowsStyle = (pairs) =>
    `<tg-button-row>${pairs.map(([label, aksi]) => `<tg-button type="callback_data" style="primary" data="${aksi}">${label}</tg-button>`).join('')}</tg-button-row>\n`;

const tgRows = (pairs) => tgRowsStyle(pairs.map(([label, aksi]) => [label, aksi, 'primary']));

const tgRowsCopy = (pairs) =>
    `<tg-button-row>${pairs.map(([label, text]) => `<tg-button type="copy_text" style="primary" copy_text="${escHtml(text)}">${label}</tg-button>`).join('')}</tg-button-row>\n`;

const richTable = (judul, rows, header = 'Info') => {
    let html = `<h3><b>✦ ${judul} ✦</b></h3>\n<hr/>\n`;
    html += `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;text-align:left;">\n<tr><th colspan="2" style="text-align:center;padding:8px;"><b>${header}</b></th></tr>\n`;
    for (const [icon, label, value] of rows) {
        html += `<tr><td style="padding:6px 8px;white-space:nowrap;">${icon} <b>${esc(label)}</b></td><td style="padding:6px 8px;word-break:break-word;">${value}</td></tr>\n`;
    }
    html += `</table>\n<hr/>\n`;
    return html;
};

const footer = () => `<footer><i>🕐 ${formatWaktu()} • ${BOT_NAME}</i></footer>\n`;

const COUNTRY_CODES = {
    '1': { name: 'US/CA', flag: '🇺🇸', full: 'USA/Canada' }, '7': { name: 'RU', flag: '🇷🇺', full: 'Russia' }, '20': { name: 'EG', flag: '🇪🇬', full: 'Egypt' },
    '27': { name: 'ZA', flag: '🇿🇦', full: 'South Africa' }, '30': { name: 'GR', flag: '🇬🇷', full: 'Greece' }, '31': { name: 'NL', flag: '🇳🇱', full: 'Netherlands' },
    '32': { name: 'BE', flag: '🇧🇪', full: 'Belgium' }, '33': { name: 'FR', flag: '🇫🇷', full: 'France' }, '34': { name: 'ES', flag: '🇪🇸', full: 'Spain' },
    '36': { name: 'HU', flag: '🇭🇺', full: 'Hungary' }, '39': { name: 'IT', flag: '🇮🇹', full: 'Italy' }, '40': { name: 'RO', flag: '🇷🇴', full: 'Romania' },
    '41': { name: 'CH', flag: '🇨🇭', full: 'Switzerland' }, '43': { name: 'AT', flag: '🇦🇹', full: 'Austria' }, '44': { name: 'UK', flag: '🇬🇧', full: 'United Kingdom' },
    '45': { name: 'DK', flag: '🇩🇰', full: 'Denmark' }, '46': { name: 'SE', flag: '🇸🇪', full: 'Sweden' }, '47': { name: 'NO', flag: '🇳🇴', full: 'Norway' },
    '48': { name: 'PL', flag: '🇵🇱', full: 'Poland' }, '49': { name: 'DE', flag: '🇩🇪', full: 'Germany' }, '51': { name: 'PE', flag: '🇵🇪', full: 'Peru' },
    '52': { name: 'MX', flag: '🇲🇽', full: 'Mexico' }, '53': { name: 'CU', flag: '🇨🇺', full: 'Cuba' }, '54': { name: 'AR', flag: '🇦🇷', full: 'Argentina' },
    '55': { name: 'BR', flag: '🇧🇷', full: 'Brazil' }, '56': { name: 'CL', flag: '🇨🇱', full: 'Chile' }, '57': { name: 'CO', flag: '🇨🇴', full: 'Colombia' },
    '58': { name: 'VE', flag: '🇻🇪', full: 'Venezuela' }, '60': { name: 'MY', flag: '🇲🇾', full: 'Malaysia' }, '61': { name: 'AU', flag: '🇦🇺', full: 'Australia' },
    '62': { name: 'ID', flag: '🇮🇩', full: 'Indonesia' }, '63': { name: 'PH', flag: '🇵🇭', full: 'Philippines' }, '64': { name: 'NZ', flag: '🇳🇿', full: 'New Zealand' },
    '65': { name: 'SG', flag: '🇸🇬', full: 'Singapore' }, '66': { name: 'TH', flag: '🇹🇭', full: 'Thailand' }, '81': { name: 'JP', flag: '🇯🇵', full: 'Japan' },
    '82': { name: 'KR', flag: '🇰🇷', full: 'South Korea' }, '84': { name: 'VN', flag: '🇻🇳', full: 'Vietnam' }, '86': { name: 'CN', flag: '🇨🇳', full: 'China' },
    '90': { name: 'TR', flag: '🇹🇷', full: 'Turkey' }, '91': { name: 'IN', flag: '🇮🇳', full: 'India' }, '92': { name: 'PK', flag: '🇵🇰', full: 'Pakistan' },
    '93': { name: 'AF', flag: '🇦🇫', full: 'Afghanistan' }, '94': { name: 'LK', flag: '🇱🇰', full: 'Sri Lanka' }, '95': { name: 'MM', flag: '🇲🇲', full: 'Myanmar' },
    '98': { name: 'IR', flag: '🇮🇷', full: 'Iran' }, '211': { name: 'SS', flag: '🇸🇸', full: 'South Sudan' }, '212': { name: 'MA', flag: '🇲🇦', full: 'Morocco' },
    '213': { name: 'DZ', flag: '🇩🇿', full: 'Algeria' }, '216': { name: 'TN', flag: '🇹🇳', full: 'Tunisia' }, '218': { name: 'LY', flag: '🇱🇾', full: 'Libya' },
    '220': { name: 'GM', flag: '🇬🇲', full: 'Gambia' }, '221': { name: 'SN', flag: '🇸🇳', full: 'Senegal' }, '222': { name: 'MR', flag: '🇲🇷', full: 'Mauritania' },
    '223': { name: 'ML', flag: '🇲🇱', full: 'Mali' }, '224': { name: 'GN', flag: '🇬🇳', full: 'Guinea' }, '225': { name: 'CI', flag: '🇨🇮', full: 'Ivory Coast' },
    '226': { name: 'BF', flag: '🇧🇫', full: 'Burkina Faso' }, '227': { name: 'NE', flag: '🇳🇪', full: 'Niger' }, '228': { name: 'TG', flag: '🇹🇬', full: 'Togo' },
    '229': { name: 'BJ', flag: '🇧🇯', full: 'Benin' }, '230': { name: 'MU', flag: '🇲🇺', full: 'Mauritius' }, '231': { name: 'LR', flag: '🇱🇷', full: 'Liberia' },
    '232': { name: 'SL', flag: '🇸🇱', full: 'Sierra Leone' }, '233': { name: 'GH', flag: '🇬🇭', full: 'Ghana' }, '234': { name: 'NG', flag: '🇳🇬', full: 'Nigeria' },
    '235': { name: 'TD', flag: '🇹🇩', full: 'Chad' }, '236': { name: 'CF', flag: '🇨🇫', full: 'Central African Republic' }, '237': { name: 'CM', flag: '🇨🇲', full: 'Cameroon' },
    '238': { name: 'CV', flag: '🇨🇻', full: 'Cape Verde' }, '239': { name: 'ST', flag: '🇸🇹', full: 'Sao Tome' }, '240': { name: 'GQ', flag: '🇬🇶', full: 'Equatorial Guinea' },
    '241': { name: 'GA', flag: '🇬🇦', full: 'Gabon' }, '242': { name: 'CG', flag: '🇨🇬', full: 'Congo' }, '243': { name: 'CD', flag: '🇨🇩', full: 'DR Congo' },
    '244': { name: 'AO', flag: '🇦🇴', full: 'Angola' }, '245': { name: 'GW', flag: '🇬🇼', full: 'Guinea-Bissau' }, '246': { name: 'IO', flag: '🇮🇴', full: 'Diego Garcia' },
    '248': { name: 'SC', flag: '🇸🇨', full: 'Seychelles' }, '249': { name: 'SD', flag: '🇸🇩', full: 'Sudan' }, '250': { name: 'RW', flag: '🇷🇼', full: 'Rwanda' },
    '251': { name: 'ET', flag: '🇪🇹', full: 'Ethiopia' }, '252': { name: 'SO', flag: '🇸🇴', full: 'Somalia' }, '253': { name: 'DJ', flag: '🇩🇯', full: 'Djibouti' },
    '254': { name: 'KE', flag: '🇰🇪', full: 'Kenya' }, '255': { name: 'TZ', flag: '🇹🇿', full: 'Tanzania' }, '256': { name: 'UG', flag: '🇺🇬', full: 'Uganda' },
    '257': { name: 'BI', flag: '🇧🇮', full: 'Burundi' }, '258': { name: 'MZ', flag: '🇲🇿', full: 'Mozambique' }, '260': { name: 'ZM', flag: '🇿🇲', full: 'Zambia' },
    '261': { name: 'MG', flag: '🇲🇬', full: 'Madagascar' }, '262': { name: 'RE', flag: '🇷🇪', full: 'Reunion' }, '263': { name: 'ZW', flag: '🇿🇼', full: 'Zimbabwe' },
    '264': { name: 'NA', flag: '🇳🇦', full: 'Namibia' }, '265': { name: 'MW', flag: '🇲🇼', full: 'Malawi' }, '266': { name: 'LS', flag: '🇱🇸', full: 'Lesotho' },
    '267': { name: 'BW', flag: '🇧🇼', full: 'Botswana' }, '268': { name: 'SZ', flag: '🇸🇿', full: 'Eswatini' }, '269': { name: 'KM', flag: '🇰🇲', full: 'Comoros' },
    '290': { name: 'SH', flag: '🇸🇭', full: 'Saint Helena' }, '291': { name: 'ER', flag: '🇪🇷', full: 'Eritrea' }, '297': { name: 'AW', flag: '🇦🇼', full: 'Aruba' },
    '298': { name: 'FO', flag: '🇫🇴', full: 'Faroe Islands' }, '299': { name: 'GL', flag: '🇬🇱', full: 'Greenland' }, '350': { name: 'GI', flag: '🇬🇮', full: 'Gibraltar' },
    '351': { name: 'PT', flag: '🇵🇹', full: 'Portugal' }, '352': { name: 'LU', flag: '🇱🇺', full: 'Luxembourg' }, '353': { name: 'IE', flag: '🇮🇪', full: 'Ireland' },
    '354': { name: 'IS', flag: '🇮🇸', full: 'Iceland' }, '355': { name: 'AL', flag: '🇦🇱', full: 'Albania' }, '356': { name: 'MT', flag: '🇲🇹', full: 'Malta' },
    '357': { name: 'CY', flag: '🇨🇾', full: 'Cyprus' }, '358': { name: 'FI', flag: '🇫🇮', full: 'Finland' }, '359': { name: 'BG', flag: '🇧🇬', full: 'Bulgaria' },
    '370': { name: 'LT', flag: '🇱🇹', full: 'Lithuania' }, '371': { name: 'LV', flag: '🇱🇻', full: 'Latvia' }, '372': { name: 'EE', flag: '🇪🇪', full: 'Estonia' },
    '373': { name: 'MD', flag: '🇲🇩', full: 'Moldova' }, '374': { name: 'AM', flag: '🇦🇲', full: 'Armenia' }, '375': { name: 'BY', flag: '🇧🇾', full: 'Belarus' },
    '376': { name: 'AD', flag: '🇦🇩', full: 'Andorra' }, '377': { name: 'MC', flag: '🇲🇨', full: 'Monaco' }, '378': { name: 'SM', flag: '🇸🇲', full: 'San Marino' },
    '380': { name: 'UA', flag: '🇺🇦', full: 'Ukraine' }, '381': { name: 'RS', flag: '🇷🇸', full: 'Serbia' }, '382': { name: 'ME', flag: '🇲🇪', full: 'Montenegro' },
    '383': { name: 'XK', flag: '🇽🇰', full: 'Kosovo' }, '385': { name: 'HR', flag: '🇭🇷', full: 'Croatia' }, '386': { name: 'SI', flag: '🇸🇮', full: 'Slovenia' },
    '387': { name: 'BA', flag: '🇧🇦', full: 'Bosnia' }, '389': { name: 'MK', flag: '🇲🇰', full: 'North Macedonia' }, '420': { name: 'CZ', flag: '🇨🇿', full: 'Czechia' },
    '421': { name: 'SK', flag: '🇸🇰', full: 'Slovakia' }, '423': { name: 'LI', flag: '🇱🇮', full: 'Liechtenstein' }, '500': { name: 'FK', flag: '🇫🇰', full: 'Falkland Islands' },
    '501': { name: 'BZ', flag: '🇧🇿', full: 'Belize' }, '502': { name: 'GT', flag: '🇬🇹', full: 'Guatemala' }, '503': { name: 'SV', flag: '🇸🇻', full: 'El Salvador' },
    '504': { name: 'HN', flag: '🇭🇳', full: 'Honduras' }, '505': { name: 'NI', flag: '🇳🇮', full: 'Nicaragua' }, '506': { name: 'CR', flag: '🇨🇷', full: 'Costa Rica' },
    '507': { name: 'PA', flag: '🇵🇦', full: 'Panama' }, '508': { name: 'PM', flag: '🇵🇲', full: 'Saint Pierre' }, '509': { name: 'HT', flag: '🇭🇹', full: 'Haiti' },
    '590': { name: 'GP', flag: '🇬🇵', full: 'Guadeloupe' }, '591': { name: 'BO', flag: '🇧🇴', full: 'Bolivia' }, '592': { name: 'GY', flag: '🇬🇾', full: 'Guyana' },
    '593': { name: 'EC', flag: '🇪🇨', full: 'Ecuador' }, '594': { name: 'GF', flag: '🇬🇫', full: 'French Guiana' }, '595': { name: 'PY', flag: '🇵🇾', full: 'Paraguay' },
    '596': { name: 'MQ', flag: '🇲🇶', full: 'Martinique' }, '597': { name: 'SR', flag: '🇸🇷', full: 'Suriname' }, '598': { name: 'UY', flag: '🇺🇾', full: 'Uruguay' },
    '599': { name: 'AN', flag: '🇦🇳', full: 'Curacao' }, '670': { name: 'TL', flag: '🇹🇱', full: 'Timor-Leste' }, '672': { name: 'AQ', flag: '🇦🇶', full: 'Antarctica' },
    '673': { name: 'BN', flag: '🇧🇳', full: 'Brunei' }, '674': { name: 'NR', flag: '🇳🇷', full: 'Nauru' }, '675': { name: 'PG', flag: '🇵🇬', full: 'Papua New Guinea' },
    '676': { name: 'TO', flag: '🇹🇴', full: 'Tonga' }, '677': { name: 'SB', flag: '🇸🇧', full: 'Solomon Islands' }, '678': { name: 'VU', flag: '🇻🇺', full: 'Vanuatu' },
    '679': { name: 'FJ', flag: '🇫🇯', full: 'Fiji' }, '680': { name: 'PW', flag: '🇵🇼', full: 'Palau' }, '681': { name: 'WF', flag: '🇼🇫', full: 'Wallis and Futuna' },
    '682': { name: 'CK', flag: '🇨🇰', full: 'Cook Islands' }, '683': { name: 'NU', flag: '🇳🇺', full: 'Niue' }, '685': { name: 'WS', flag: '🇼🇸', full: 'Samoa' },
    '686': { name: 'KI', flag: '🇰🇮', full: 'Kiribati' }, '687': { name: 'NC', flag: '🇳🇨', full: 'New Caledonia' }, '688': { name: 'TV', flag: '🇹🇻', full: 'Tuvalu' },
    '689': { name: 'PF', flag: '🇵🇫', full: 'French Polynesia' }, '690': { name: 'TK', flag: '🇹🇰', full: 'Tokelau' }, '691': { name: 'FM', flag: '🇫🇲', full: 'Micronesia' },
    '692': { name: 'MH', flag: '🇲🇭', full: 'Marshall Islands' }, '850': { name: 'KP', flag: '🇰🇵', full: 'North Korea' }, '852': { name: 'HK', flag: '🇭🇰', full: 'Hong Kong' },
    '853': { name: 'MO', flag: '🇲🇴', full: 'Macau' }, '855': { name: 'KH', flag: '🇰🇭', full: 'Cambodia' }, '856': { name: 'LA', flag: '🇱🇦', full: 'Laos' },
    '880': { name: 'BD', flag: '🇧🇩', full: 'Bangladesh' }, '886': { name: 'TW', flag: '🇹🇼', full: 'Taiwan' }, '960': { name: 'MV', flag: '🇲🇻', full: 'Maldives' },
    '961': { name: 'LB', flag: '🇱🇧', full: 'Lebanon' }, '962': { name: 'JO', flag: '🇯🇴', full: 'Jordan' }, '963': { name: 'SY', flag: '🇸🇾', full: 'Syria' },
    '964': { name: 'IQ', flag: '🇮🇶', full: 'Iraq' }, '965': { name: 'KW', flag: '🇰🇼', full: 'Kuwait' }, '966': { name: 'SA', flag: '🇸🇦', full: 'Saudi Arabia' },
    '967': { name: 'YE', flag: '🇾🇪', full: 'Yemen' }, '968': { name: 'OM', flag: '🇴🇲', full: 'Oman' }, '970': { name: 'PS', flag: '🇵🇸', full: 'Palestine' },
    '971': { name: 'AE', flag: '🇦🇪', full: 'UAE' }, '972': { name: 'IL', flag: '🇮🇱', full: 'Israel' }, '973': { name: 'BH', flag: '🇧🇭', full: 'Bahrain' },
    '974': { name: 'QA', flag: '🇶🇦', full: 'Qatar' }, '975': { name: 'BT', flag: '🇧🇹', full: 'Bhutan' }, '976': { name: 'MN', flag: '🇲🇳', full: 'Mongolia' },
    '977': { name: 'NP', flag: '🇳🇵', full: 'Nepal' }, '992': { name: 'TJ', flag: '🇹🇯', full: 'Tajikistan' }, '993': { name: 'TM', flag: '🇹🇲', full: 'Turkmenistan' },
    '994': { name: 'AZ', flag: '🇦🇿', full: 'Azerbaijan' }, '995': { name: 'GE', flag: '🇬🇪', full: 'Georgia' }, '996': { name: 'KG', flag: '🇰🇬', full: 'Kyrgyzstan' },
    '998': { name: 'UZ', flag: '🇺🇿', full: 'Uzbekistan' }
};

const countryOf = (num) => {
    const digits = String(num || '').replace(/\D/g, '');
    for (const len of [3, 2, 1]) {
        const info = COUNTRY_CODES[digits.slice(0, len)];
        if (info) return info;
    }
    return null;
};

const extractPrefixAndSuffix = (num) => {
    const d = String(num || '').replace(/\D/g, '');
    if (!d) return { prefix: '', suffix: '' };
    const info = countryOf(d);
    const ccLen = info ? String(Object.keys(COUNTRY_CODES).find((k) => COUNTRY_CODES[k] === info && d.startsWith(k)) || '').length : 0;
    const prefixLen = Math.min(d.length, Math.max(ccLen + 2, 4));
    const suffixLen = d.length > prefixLen + 2 ? Math.min(4, d.length - prefixLen) : 0;
    return {
        prefix: d.slice(0, prefixLen),
        suffix: suffixLen > 0 ? d.slice(-suffixLen) : ''
    };
};

const maskNumberSparkle = (num) => {
    const d = String(num || '').replace(/\D/g, '');
    if (!d) return '-';
    if (d.length <= 7) return '+' + d;
    const { prefix, suffix } = extractPrefixAndSuffix(d);
    return '+' + prefix + '✨' + suffix;
};

const maskNumberSpoilerRich = (num) => {
    const d = String(num || '').replace(/\D/g, '');
    if (!d) return '-';
    if (d.length <= 6) return `<tg-spoiler>+${esc(d)}</tg-spoiler>`;
    const { prefix, suffix } = extractPrefixAndSuffix(d);
    return `+${esc(prefix)}𝚈𝙰𝙼𝚉𝚉${esc(suffix)}`;
};

const getString = (map, key) => {
    if (!map) return null;
    const value = map[key];
    if (value === null || value === undefined) return null;
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
};

const parseAuthor = (raw) => {
    if (!raw) return 'Unknown Artist';
    if (typeof raw === 'string') return raw;
    if (typeof raw === 'object') {
        if (raw.name) return raw.name;
        if (raw.title) return raw.title;
        try { return JSON.stringify(raw); } catch (e) { return 'Unknown Artist'; }
    }
    return String(raw);
};

const potong = (teks, maks) => {
    const s = String(teks || '');
    return s.length > maks ? s.slice(0, maks - 1) + '…' : s;
};

const SERVICE_TAGS = {
    whatsapp: 'Whatsapp', wa: 'Whatsapp', whatsappbusiness: 'Whatsapp Business',
    facebook: '#FB', fb: '#FB', messenger: '#MSG',
    telegram: '#Telegram', instagram: '#Instagram', ig: '#Instagram',
    google: '#Google', gmail: '#Gmail', gplay: '#GooglePlay',
    tiktok: '#TikTok', twitter: '#Twitter', twitterx: '#Twitter',
    shopee: '#Shopee', tokopedia: '#Tokopedia', lazada: '#Lazada',
    gojek: '#Gojek', grab: '#Grab', ovo: '#OVO', dana: '#DANA', gopay: '#GoPay',
    binance: '#Binance', discord: '#Discord', line: '#LINE', wechat: '#WeChat',
    netflix: '#Netflix', uber: '#Uber', amazon: '#Amazon', linkedin: '#LinkedIn',
    snapchat: '#Snapchat', pinterest: '#Pinterest', reddit: '#Reddit',
    signal: '#Signal', viber: '#Viber', zalo: '#Zalo', imo: '#IMO',
    openai: '#OpenAI', microsoft: '#Microsoft', azure: '#Azure'
};

const serviceTag = (service) => {
    const key = String(service || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!key) return '#English';
    for (const [k, tag] of Object.entries(SERVICE_TAGS)) {
        if (key.includes(k)) return tag;
    }
    const clean = String(service || '').replace(/[^a-zA-Z0-9]/g, '');
    return clean ? '#' + clean.slice(0, 14) : '#English';
};

const formatServiceLabel = (service) => {
    const s = String(service || '').trim();
    if (!s || s.toLowerCase() === 'unknown') return 'WhatsApp';
    if (/^wa$/i.test(s) || /whatsapp/i.test(s)) return 'WhatsApp';
    return s.charAt(0).toUpperCase() + s.slice(1);
};

async function fetchJson(url) {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    const text = await response.text();
    try {
        return { statusCode: response.status, data: JSON.parse(text) };
    } catch (parseError) {
        throw new Error('Respons upstream bukan JSON valid');
    }
}

async function fetchTraffic() {
    const url = `${VISIONSMS_API_BASE}/traffic?api_key=${encodeURIComponent(getVisionApiKey())}&limit=${VISIONSMS_TRAFFIC_LIMIT}`;
    const { statusCode, data } = await fetchJson(url);
    if (statusCode === 401 || statusCode === 403) throw new Error('Akses upstream ditolak');
    if (statusCode === 429) throw new Error('Batas request tercapai');
    if (statusCode !== 200) throw new Error('Upstream error, status ' + statusCode);
    if (data && data.status === false) throw new Error('Upstream menolak permintaan');
    const items = Array.isArray(data?.items)
        ? data.items
        : Array.isArray(data?.data)
            ? data.data
            : Array.isArray(data?.result)
                ? data.result
                : [];
    return items.slice(0, VISIONSMS_TRAFFIC_LIMIT).map((item, index) => ({
        index: index + 1,
        sender: getString(item, 'sender_id') || getString(item, 'service') || getString(item, 'app') || 'Unknown',
        rangeName: getString(item, 'range_name') || getString(item, 'country') || '-',
        number: getString(item, 'number') || getString(item, 'phone') || getString(item, 'msisdn') || '-',
        sms: getString(item, 'sms') || getString(item, 'message') || getString(item, 'text') || getString(item, 'code') || '',
        receivedAt: getString(item, 'received_at') || getString(item, 'created_at') || getString(item, 'time') || '-'
    }));
}

let trafficPanel = null;
let trafficRowsCache = [];
let trafficRefreshing = false;

const renderTraffic = (rows, live = true) => {
    const layanan = [...new Set(rows.map(r => String(r.sender || '').trim()).filter(s => s && s !== 'Unknown'))];
    let html = richTable(`📊 ${tb('TRAFFIC LIVE')}`, [
        ['🟢', 'Status', live ? `<b>🟢 ${tb('LIVE')}</b>` : `<b>🔴 ${tb('OFFLINE')}</b>`],
        ['🔄', 'Auto Refresh', `<b>${Math.round(TRAFFIC_REFRESH_MS / 30000)} menit</b>`],
        ['🔑', 'API Key Aktif', `<b>${getActiveVisionKeyLabel()}</b>`],
        ['📈', 'Total Transaksi', `<b><code>${rows.length}</code></b>`],
        ['🏷️', 'Layanan Aktif', `<b>${layanan.map(l => esc(l)).join(', ') || '-'}</b>`],
        ['🕐', 'Update', formatWaktu()]
    ]);
    if (rows.length) {
        let tabel = `<h3><b>📡 ${tb('LAYANAN TERAKHIR')} (${rows.length})</b></h3>\n<hr/>\n<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;text-align:left;">\n<tr><th style="padding:6px;text-align:center;">#</th><th style="padding:6px;">${tb('Layanan')}</th><th style="padding:6px;">${tb('Range')}</th><th style="padding:6px;">${tb('Waktu')}</th></tr>\n`;
        for (const r of rows) {
            tabel += `<tr><td style="padding:6px;text-align:center;"><code>${r.index}</code></td><td style="padding:6px;">${esc(r.sender)}</td><td style="padding:6px;">${esc(r.rangeName)}</td><td style="padding:6px;">${esc(r.receivedAt)}</td></tr>\n`;
        }
        tabel += `</table>\n<hr/>\n`;
        html += tabel;
    } else {
        html += richTable(`📭 ${tb('TRAFFIC KOSONG')}`, [
            ['📭', 'Data', tb(`Belum ada transaksi pada limit ${VISIONSMS_TRAFFIC_LIMIT}`)],
            ['💡', 'Saran', tb('Beli nomor dulu lalu cek lagi')]
        ]);
    }
    html += richTable(`📡 ${tb('STATISTIK BOT')}`, [
        ['👤', 'Total Users', `<b>${Object.keys(db.users || {}).length}</b>`],
        ['📢', 'OTP Groups', `<b>${(db.otp_groups || []).length}</b>`],
        ['📥', 'OTP Cache', `<b>${(db.otp_cache || []).length}</b>`],
        ['📚', 'OTP History', `<b>${(db.otp_sent_history || []).length}</b>`],
        ['🔔', 'Bot Muted', db.config.is_muted ? '🔴 Yes' : '🟢 No']
    ]);
    html += tgRowsStyle([
        ['🔄 REFRESH SEKARANG', 'traffic', 'primary'],
        ['🏠 KEMBALI KE MENU', 'back_to_menu', 'primary']
    ]);
    return html + footer();
};

const renderTrafficError = (pesan) => richTable(`⚠️ ${tb('TRAFFIC GAGAL DIMUAT')}`, [
    ['❌', 'Error', esc(potong(pesan, 60))],
    ['💡', 'Cek', tb('Koneksi dan saldo layanan')],
    ['🕐', 'Waktu', formatWaktu()]
]) + tgRowsStyle([
    ['🔄 COBA LAGI', 'traffic', 'primary'],
    ['🏠 KEMBALI KE MENU', 'back_to_menu', 'primary']
]) + footer();

const tampilkanPanelTraffic = async (chatId, pesanLamaId, html) => {
    await hapusPesanAman(chatId, pesanLamaId);
    const sent = await kirimRich(chatId, html);
    trafficPanel = sent && sent.message_id ? { chatId, messageId: sent.message_id } : null;
    return sent;
};

const refreshTrafficPanel = async () => {
    if (!trafficPanel || db.config.is_muted || trafficRefreshing) return;
    trafficRefreshing = true;
    const { chatId, messageId } = trafficPanel;
    try {
        let html;
        try {
            trafficRowsCache = await fetchTraffic();
            html = renderTraffic(trafficRowsCache, true);
        } catch (e) {
            html = renderTraffic(trafficRowsCache, false);
        }
        await tampilkanPanelTraffic(chatId, messageId, html);
    } finally {
        trafficRefreshing = false;
    }
};

const clearUserState = (uid) => {
    sesiInput.delete(uid);
    sesiHasil.delete(uid);
    const u = db.users[uid];
    if (u && (u.state || u.waiting_otp)) {
        delete u.state;
        delete u.waiting_otp;
        saveDB();
    }
};

const bersihkanSesi = () => {
    const sekarang = Date.now();
    for (const [kunci, nilai] of sesiInput.entries()) {
        if (nilai.kedaluwarsa < sekarang) sesiInput.delete(kunci);
    }
    for (const [kunci, nilai] of sesiHasil.entries()) {
        if (nilai.kedaluwarsa < sekarang) sesiHasil.delete(kunci);
    }
};

const setSesiInput = (uid) => {
    sesiInput.set(uid, { kedaluwarsa: Date.now() + SESI_TTL_MS });
    bersihkanSesi();
};

const safeAnswer = async (ctx, text, extra = {}) => {
    try { await ctx.answerCbQuery(text, extra); } catch (e) {}
};

const isOwner = (ctx) => Boolean(ctx.from) && String(ctx.from.id) === OWNER_ID;

const notifTargets = () => uniqStr([...db.config.notification_group_ids, ...db.config.verification_group_ids]);

const getOtpTargets = () => uniqStr([...db.otp_groups, ...db.config.notification_group_ids]);

const rejectIfNotPrivate = async (ctx) => {
    if (ctx.chat.type === 'private') return false;
    await kirimRich(ctx.chat.id, richTable(`⚠️ ${tb('AKSES DITOLAK')}`, [
        ['🚫', 'Status', tb('Hanya di Private Chat')],
        ['🕐', 'Waktu', formatWaktu()]
    ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
    return true;
};

bot.use(async (ctx, next) => {
    if (isOwner(ctx) || !db.config.is_muted) return next();
    if (ctx.callbackQuery) return safeAnswer(ctx, '⚠️ Bot sedang dimute oleh Owner!', { show_alert: true });
    if (ctx.chat && ctx.chat.type === 'private') {
        await kirimRich(ctx.chat.id, richTable(`🔕 ${tb('BOT DIMUTE')}`, [
            ['🔕', 'Status', tb('Bot dimute Owner')],
            ['🕐', 'Waktu', formatWaktu()]
        ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
    }
});

bot.command('mute', async (ctx) => {
    if (!isOwner(ctx)) return;
    db.config.is_muted = true;
    saveDB();
    await kirimRich(ctx.chat.id, richTable(`🔕 ${tb('BOT BERHASIL DIMUTE')}`, [
        ['🔕', 'Status', tb('Terkunci — khusus Owner')],
        ['👑', 'Owner', `<code>${esc(OWNER_ID)}</code>`],
        ['🕐', 'Waktu', formatWaktu()]
    ]) + tgRows([['🔔 UNMUTE', 'do_unmute', 'primary']]));
});

bot.command('unmute', async (ctx) => {
    if (!isOwner(ctx)) return;
    db.config.is_muted = false;
    saveDB();
    await kirimRich(ctx.chat.id, richTable(`🔔 ${tb('BOT BERHASIL DIUNMUTE')}`, [
        ['🔔', 'Status', tb('Semua user bisa akses')],
        ['🕐', 'Waktu', formatWaktu()]
    ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
});

bot.action('do_unmute', async (ctx) => {
    if (!isOwner(ctx)) return safeAnswer(ctx, '❌ Khusus Owner!', { show_alert: true });
    db.config.is_muted = false;
    saveDB();
    await safeAnswer(ctx, '🔔 Bot diunmute!');
    await editRichTG(ctx.chat.id, ctx.callbackQuery.message.message_id, richTable(`🔔 ${tb('BOT BERHASIL DIUNMUTE')}`, [
        ['🔔', 'Status', tb('Semua user bisa akses')],
        ['🕐', 'Waktu', formatWaktu()]
    ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
});

const renderStartMenu = (uid, nama) => {
    let html = richTable(`💎 ${BOT_NAME} • MAIN MENU 💎`, [
        ['👑', 'Status', tb('Active & Secured')],
        ['🆔', 'ID User', `<code>${esc(uid)}</code>`],
        ['👤', 'Nama', esc(nama)],
        ['🕐', 'Waktu', formatWaktu()]
    ]);
    html += richTable(`📋 ${tb('DAFTAR FITUR')}`, [
        ['🆔', 'Fitur 1', tb('Get ID User')],
        ['🎵', 'Fitur 2', tb('Play Music')],
        ['📊', 'Fitur 3', tb('Traffic Cek Layanan')],
        ['🔔', 'Fitur 4', tb('Auto Forward OTP ke GB OTP')]
    ], tb('Fitur'));
    html += `<audio src="${escHtml(START_AUDIO_URL)}"></audio>\n`;
    html += tgRowsStyle([
        ['🆔 GET ID USER', 'get_id', 'primary'],
        ['🎵 PLAY MUSIC', 'menu_play_music', 'primary'],
        ['📊 TRAFFIC CEK', 'traffic', 'primary']
    ]);
    if (String(uid) === OWNER_ID) {
        html += tgRowsStyle([
            ['📢 LIST GB OTP', 'list_gbotp', 'primary'],
            ['🧪 TEST FORWARD', 'test_forward', 'primary']
        ]);
    }
    return html + footer();
};

bot.command('start', async (ctx) => {
    const uid = String(ctx.from.id);
    if (!db.users[uid]) {
        db.users[uid] = { name: ctx.from.first_name, username: ctx.from.username, joined: new Date(), id: uid };
        saveDB();
        const notifHtml = richTable(`✨ ${tb('USER BARU MEMULAI BOT')}`, [
            ['👤', 'Nama', esc(ctx.from.first_name)],
            ['🆔', 'ID', `<code>${esc(ctx.from.id)}</code>`],
            ['🔗', 'Username', '@' + (ctx.from.username || '-')],
            ['🕐', 'Waktu', formatWaktu()]
        ]);
        for (const gid of notifTargets()) {
            await kirimRich(gid, notifHtml);
        }
    }
    if (ctx.chat.type === 'private') await sendRichMessageDraftSafe(ctx.chat.id, 'Memuat Menu Utama');
    await bot.telegram.sendChatAction(ctx.chat.id, 'typing').catch(() => {});
    await jeda(1500);
    await kirimRichWithMedia(ctx.chat.id, renderStartMenu(uid, ctx.from.first_name));
});

bot.action('back_to_menu', async (ctx) => {
    await safeAnswer(ctx);
    const uid = String(ctx.from.id);
    const pesanId = ctx.callbackQuery.message.message_id;
    if (trafficPanel && trafficPanel.messageId === pesanId) trafficPanel = null;
    clearUserState(uid);
    await hapusPesanAman(ctx.chat.id, pesanId);
    await kirimRichWithMedia(ctx.chat.id, renderStartMenu(uid, ctx.from.first_name));
});

bot.action('get_id', async (ctx) => {
    await safeAnswer(ctx, `ID Anda: ${ctx.from.id}`);
    const html = richTable(`🆔 ${tb('GET ID USER')}`, [
        ['🆔', 'ID User', `<code>${esc(ctx.from.id)}</code>`],
        ['👤', 'Nama', esc(ctx.from.first_name)],
        ['🔗', 'Username', '@' + (ctx.from.username || '-')],
        ['💎', 'Bot', BOT_NAME],
        ['🕐', 'Waktu', formatWaktu()]
    ], tb('Informasi User')) + tgRowsCopy([
        [`📋 COPY ID: ${ctx.from.id}`, `🆔 ID Kamu: ${ctx.from.id}`]
    ]) + tgRows([['🏠 KEMBALI KE MENU', 'back_to_menu', 'primary']]) + footer();
    await editRichTG(ctx.chat.id, ctx.callbackQuery.message.message_id, html);
});

bot.action('traffic', async (ctx) => {
    await safeAnswer(ctx, '📡 Mengambil traffic live...');
    const chatId = ctx.chat.id;
    const pesanId = ctx.callbackQuery.message.message_id;
    if (trafficPanel) {
        await hapusPesanAman(trafficPanel.chatId, trafficPanel.messageId);
        trafficPanel = null;
    }
    await sendRichMessageDraftSafe(chatId, 'Memuat Traffic Layanan');
    let html;
    try {
        trafficRowsCache = await fetchTraffic();
        html = renderTraffic(trafficRowsCache, true);
    } catch (err) {
        html = renderTrafficError(err.message || 'Gagal menghubungi layanan');
    }
    await tampilkanPanelTraffic(chatId, pesanId, html);
});

const renderPlayPrompt = () => richTable(`🎵 ${tb('PLAY MUSIC')}`, [
    ['🎧', 'Mode', tb('YouTube Player')],
    ['📝', 'Cara', tb('Ketik judul lagu di chat')],
    ['⌛', 'Sesi', '15 menit'],
    ['🚫', 'Batal', 'Ketik /cancel'],
    ['🕐', 'Waktu', formatWaktu()]
]) + tgRowsStyle([
    ['🚫 CANCEL SESI', 'do_cancel', 'primary'],
    ['🏠 MENU', 'back_to_menu', 'primary']
]) + footer();

bot.action('menu_play_music', async (ctx) => {
    await safeAnswer(ctx);
    setSesiInput(String(ctx.from.id));
    await hapusLaluKirim(ctx.chat.id, ctx.callbackQuery.message.message_id, renderPlayPrompt());
});

bot.command(['play', 'ytplay', 'ytmp3'], async (ctx) => {
    if (await rejectIfNotPrivate(ctx)) return;
    const kueri = String(ctx.message.text || '').trim().split(/\s+/).slice(1).join(' ').trim();
    if (!kueri) {
        setSesiInput(String(ctx.from.id));
        return kirimRich(ctx.chat.id, renderPlayPrompt());
    }
    await prosesPencarian(ctx, kueri);
});

bot.on('text', async (ctx, next) => {
    const uid = String(ctx.from.id);
    const menunggu = sesiInput.get(uid);
    if (!menunggu) return next();
    const teks = String(ctx.message.text || '').trim();
    if (!teks || teks.startsWith('/')) return next();
    if (menunggu.kedaluwarsa < Date.now()) {
        sesiInput.delete(uid);
        return next();
    }
    await prosesPencarian(ctx, teks);
});

const searchMusic = async (query) => {
    const bersih = String(query || '').trim();
    if (!bersih) throw new Error('Query pencarian tidak boleh kosong');
    const { statusCode, data } = await fetchJson(MUSIC_API_BASE + '/youtube?q=' + encodeURIComponent(bersih));
    if (statusCode !== 200) throw new Error('Gagal mencari musik. Status: ' + statusCode);
    if (!data || data.status !== true || !Array.isArray(data.result)) throw new Error('Tidak ada hasil atau format respons tidak valid');
    return data.result.slice(0, MAKS_HASIL).map((item, index) => ({
        index: index + 1,
        title: getString(item, 'title') || 'Unknown Title',
        channel: parseAuthor(item.channel) || parseAuthor(item.author) || 'Unknown Artist',
        duration: getString(item, 'duration') || '0:00',
        thumbnail: getString(item, 'imageUrl') || getString(item, 'thumbnail') || '',
        link: getString(item, 'link') || getString(item, 'url') || '',
        mp3: null,
        views: getString(item, 'views') || '-'
    })).filter(item => item.link);
};

const getAudioRaw = async (videoUrl) => {
    const { statusCode, data } = await fetchJson(MUSIC_API_BASE + '/ytmp3?url=' + encodeURIComponent(String(videoUrl || '').trim()));
    if (statusCode !== 200) throw new Error('Gagal mengunduh. Status: ' + statusCode);
    if (!data || data.status !== true || !data.result) throw new Error('Gagal mengunduh musik: ' + (data?.message || 'Unknown error'));
    const mp3 = getString(data.result, 'mp3') || getString(data.result, 'url');
    if (!mp3) throw new Error('URL audio tidak ditemukan');
    return {
        title: getString(data.result, 'title'),
        author: parseAuthor(data.result.author) || parseAuthor(data.result.channel),
        mp3,
        duration: getString(data.result, 'duration'),
        thumbnail: getString(data.result, 'thumbnail') || getString(data.result, 'imageUrl')
    };
};

const renderNowPlayingRich = (item, query, isPaused = false) => {
    let html = '';
    if (item.thumbnail) html += `<img src="${escHtml(item.thumbnail)}"/>\n`;
    html += richTable(`${isPaused ? '⏸' : '🎶'} ${tb('NOW PLAYING')}`, [
        ['🎵', 'Judul', `<b>${esc(item.title)}</b>`],
        ['🎤', 'Artist', esc(item.channel)],
        ['⏱️', 'Durasi', `<code>${esc(item.duration || '0:00')}</code>`],
        ['🔍', 'Query', esc(potong(query, 40))],
        ['👁️', 'Views', esc(item.views || '-')],
        ['⏯️', 'Status', `${isPaused ? '⏸️' : '▶️'} ${isPaused ? tb('Paused') : tb('Playing')}`]
    ]);
    if (item.mp3) html += `<audio src="${escHtml(item.mp3)}"/>\n`;
    html += tgRowsStyle([
        ['↻ RELOAD', 'play_reload', 'primary'],
        ['◃◃ PREV', 'play_prev', 'primary'],
        [isPaused ? '▶ PLAY' : '⏸ PAUSE', isPaused ? 'play_play' : 'play_pause', 'primary'],
        ['▹▹ NEXT', 'play_next', 'primary'],
        ['⇄ SHUFFLE', 'play_shuffle', 'primary']
    ]);
    html += tgRowsStyle([['🏠 MENU', 'back_to_menu', 'primary']]);
    return html + footer();
};

const putarLagu = async (ctx, sesi, indexLagu, isPaused = false) => {
    const chatId = ctx.chat.id;
    const pesanId = ctx.callbackQuery ? ctx.callbackQuery.message.message_id : null;
    const item = sesi.hasil[indexLagu];
    if (!item) {
        if (ctx.callbackQuery) await safeAnswer(ctx, '❌ Lagu tidak ditemukan.', { show_alert: true });
        return;
    }
    if (ctx.callbackQuery) await safeAnswer(ctx, `⏳ Memuat: ${potong(item.title, 30)}…`);
    let loading = null;
    try {
        if (!item.mp3) {
            await sendRichMessageDraftSafe(chatId, 'Memuat Player Music');
            loading = await kirimRich(chatId, richTable(`⏳ ${tb('MENGAMBIL AUDIO')}`, [
                ['🎵', 'Lagu', esc(potong(item.title, 40))],
                ['⏳', 'Status', tb('Converting ke MP3...')],
                ['🕐', 'Waktu', formatWaktu()]
            ]));
            const resolved = await getAudioRaw(item.link);
            item.mp3 = resolved.mp3;
            item.title = resolved.title || item.title;
            item.channel = resolved.author || item.channel;
            item.duration = resolved.duration || item.duration;
            item.thumbnail = resolved.thumbnail || item.thumbnail;
            await hapusPesanAman(chatId, loading && loading.message_id);
            loading = null;
        }
        await hapusPesanAman(chatId, pesanId);
        const richMsg = await kirimRich(chatId, renderNowPlayingRich(item, sesi.query, isPaused));
        sesi.indexAktif = indexLagu;
        sesi.isPaused = isPaused;
        sesi.richMsgId = richMsg && richMsg.message_id;
    } catch (err) {
        await hapusPesanAman(chatId, loading && loading.message_id);
        await hapusPesanAman(chatId, pesanId);
        await kirimRich(chatId, richTable(`⚠️ ${tb('GAGAL MEMUTAR')}`, [
            ['❌', 'Error', esc(potong(err.message, 40))],
            ['🔍', 'Query', esc(potong(sesi.query, 40))],
            ['🕐', 'Waktu', formatWaktu()]
        ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
    }
};

const prosesPencarian = async (ctx, query) => {
    const chatId = ctx.chat.id;
    const userId = String(ctx.from.id);
    await sendRichMessageDraftSafe(chatId, 'Memuat Player Music');
    const proses = await kirimRich(chatId, richTable(`🔍 ${tb('MEMPROSES PERMINTAAN')}`, [
        ['🔎', 'Mencari', esc(potong(query, 40))],
        ['📺', 'Sumber', 'YouTube'],
        ['⏳', 'Status', tb('Mengambil data...')],
        ['🕐', 'Waktu', formatWaktu()]
    ]));
    let hasil;
    try {
        hasil = await searchMusic(query);
    } catch (err) {
        await hapusPesanAman(chatId, proses && proses.message_id);
        return kirimRich(chatId, richTable(`⚠️ ${tb('PLAY GAGAL')}`, [
            ['❌', 'Error', esc(potong(err.message || 'Server lagu sedang tidak merespons.', 40))],
            ['🔍', 'Query', esc(potong(query, 40))],
            ['🕐', 'Waktu', formatWaktu()]
        ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
    }
    await hapusPesanAman(chatId, proses && proses.message_id);
    if (!hasil.length) {
        return kirimRich(chatId, richTable(`⚠️ ${tb('PLAY GAGAL')}`, [
            ['❌', 'Hasil', tb('Tidak ada lagu cocok')],
            ['🔍', 'Query', esc(potong(query, 40))],
            ['🕐', 'Waktu', formatWaktu()]
        ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
    }
    sesiHasil.set(userId, { query, hasil, indexAktif: 0, isPaused: false, kedaluwarsa: Date.now() + SESI_TTL_MS });
    bersihkanSesi();
    await putarLagu(ctx, sesiHasil.get(userId), 0);
};

const getSesiAktif = async (ctx) => {
    const sesi = sesiHasil.get(String(ctx.from.id));
    if (!sesi) {
        await safeAnswer(ctx, '⌛ Sesi habis, cari lagu lagi ya!', { show_alert: true });
        return null;
    }
    return sesi;
};

const editNowPlaying = async (ctx, sesi, isPaused) => {
    sesi.isPaused = isPaused;
    if (sesi.richMsgId) {
        await editRichTG(ctx.chat.id, sesi.richMsgId, renderNowPlayingRich(sesi.hasil[sesi.indexAktif], sesi.query, isPaused));
    }
};

bot.action('play_pause', async (ctx) => {
    const sesi = await getSesiAktif(ctx);
    if (!sesi) return;
    await safeAnswer(ctx, '⏸ Paused');
    await editNowPlaying(ctx, sesi, true);
});

bot.action('play_play', async (ctx) => {
    const sesi = await getSesiAktif(ctx);
    if (!sesi) return;
    await safeAnswer(ctx, '▶ Playing');
    await editNowPlaying(ctx, sesi, false);
});

bot.action('play_reload', async (ctx) => {
    const sesi = await getSesiAktif(ctx);
    if (!sesi) return;
    await putarLagu(ctx, sesi, sesi.indexAktif, false);
});

bot.action('play_prev', async (ctx) => {
    const sesi = await getSesiAktif(ctx);
    if (!sesi) return;
    const prevIndex = sesi.indexAktif - 1 < 0 ? sesi.hasil.length - 1 : sesi.indexAktif - 1;
    await putarLagu(ctx, sesi, prevIndex, false);
});

bot.action('play_next', async (ctx) => {
    const sesi = await getSesiAktif(ctx);
    if (!sesi) return;
    const nextIndex = sesi.indexAktif + 1 >= sesi.hasil.length ? 0 : sesi.indexAktif + 1;
    await putarLagu(ctx, sesi, nextIndex, false);
});

bot.action('play_shuffle', async (ctx) => {
    const sesi = await getSesiAktif(ctx);
    if (!sesi) return;
    let randomIndex = sesi.indexAktif;
    while (randomIndex === sesi.indexAktif && sesi.hasil.length > 1) {
        randomIndex = Math.floor(Math.random() * sesi.hasil.length);
    }
    await putarLagu(ctx, sesi, randomIndex, false);
});

const renderCancelled = () => richTable(`✅ ${tb('SESI DIBATALKAN')}`, [
    ['🗑️', 'Status', tb('Semua sesi dihapus')],
    ['🕐', 'Waktu', formatWaktu()]
]) + tgRows([['🏠 KEMBALI KE MENU', 'back_to_menu', 'primary']]);

bot.action('do_cancel', async (ctx) => {
    await safeAnswer(ctx);
    clearUserState(String(ctx.from.id));
    await editRichTG(ctx.chat.id, ctx.callbackQuery.message.message_id, renderCancelled());
});

bot.command('cancel', async (ctx) => {
    clearUserState(String(ctx.from.id));
    await kirimRich(ctx.chat.id, renderCancelled());
});

const otpSeenCheck = (key) => {
    const now = Date.now();
    for (const [k, t] of otpSeen.entries()) {
        if (now - t > OTP_SEEN_TTL) otpSeen.delete(k);
    }
    if (otpSeen.has(key)) return false;
    otpSeen.set(key, now);
    if (otpSeen.size > OTP_SEEN_MAX) otpSeen.delete(otpSeen.keys().next().value);
    return true;
};

const normalizeDigits = (v) => String(v || '').replace(/\D/g, '');

const parseReceivedTimestamp = (rawTime) => {
    if (typeof rawTime === 'number' && Number.isFinite(rawTime)) return rawTime;
    const s = String(rawTime || '').trim();
    if (!s || s === '-') return null;
    if (/^\d{13}$/.test(s)) return Number(s);
    if (/^\d{10}$/.test(s)) return Number(s) * 1000;
    const isoCandidate = s.includes('T') ? s : s.replace(' ', 'T');
    const parsed = Date.parse(isoCandidate);
    if (Number.isFinite(parsed)) return parsed;
    const parsedOrig = Date.parse(s);
    return Number.isFinite(parsedOrig) ? parsedOrig : null;
};

const isFreshOtpRecord = ({ receivedAt, detectedAt, allowUndated = true }) => {
    const now = Date.now();
    const ts = parseReceivedTimestamp(receivedAt);
    if (ts !== null) {
        if (ts > now + 60 * 1000) return false;
        return (now - ts) <= OTP_FRESH_MAX_AGE_MS;
    }
    if (!allowUndated) return false;
    const base = typeof detectedAt === 'number' && Number.isFinite(detectedAt) ? detectedAt : now;
    return (now - base) <= OTP_FRESH_MAX_AGE_MS;
};

const isAlreadyInHistory = (number, code, raw) => {
    const digits = normalizeDigits(number);
    const normCode = String(code || '').replace(/\s+/g, '').toLowerCase();
    const normRaw = String(raw || '').trim();
    return (db.otp_sent_history || []).some(h => {
        const sameCode = normCode && String(h.code || '').replace(/\s+/g, '').toLowerCase() === normCode;
        const sameNum = digits && normalizeDigits(h.number) === digits;
        const sameRaw = normRaw && String(h.raw || '').trim() === normRaw;
        return (sameNum && sameCode) || (sameRaw && sameCode);
    });
};

const extractOtpFromText = (txt) => {
    const s = String(txt || '');
    const patterns = [
        /(?:code|kode|otp|pin|verifikasi|verification)[^\d]{0,20}(\d{3,4}-\d{3,4}|\d{4,8})/i,
        /(\d{3,4}-\d{3,4}|\d{4,8})[^\d]{0,20}(?:is your|adalah|merupakan)/i,
        /\bG-(\d{6})\b/i,
        /\b(\d{3}-\d{3})\b/,
        /\b(\d{4,8})\b/
    ];
    for (const re of patterns) {
        const m = s.match(re);
        if (m && m[1]) return m[1];
    }
    return null;
};

const extractNumberFromText = (txt) => {
    const s = String(txt || '');
    const m = s.match(/\+\d{8,15}\b/) || s.match(/\b\d{10,15}\b/);
    return m ? m[0] : null;
};

const extractServiceFromText = (txt) => {
    const s = String(txt || '');
    const m = s.match(/Your (\w+) code/i)
        || s.match(/(\w+) verification code/i)
        || s.match(/(?:kode|code) (\w+)/i)
        || s.match(/\[(\w+)\]/)
        || s.match(/\((\w+)\)\s*(?:code|kode|otp)/i);
    if (m && m[1]) return m[1];
    const low = s.toLowerCase();
    for (const k of Object.keys(SERVICE_TAGS)) {
        if (low.includes(k)) return k;
    }
    return 'WhatsApp';
};

const buildOtpTextAndMarkup = ({ number, code, service, d, text }) => {
    const info = countryOf(number);
    const flag = info ? info.flag : '🌐';
    const negaraLabel = info ? info.full : 'International';
    const tag = serviceTag(service);
    const svcLabel = formatServiceLabel(service);
    const digits = normalizeDigits(number);
    const prefix= sensorNomor(number);
    const maskedSpoiler = digits ? maskNumberSpoilerRich(digits) : `<tg-spoiler>${esc(String(number || '-'))}</tg-spoiler>`;
    const cleanCodeCopy = code ? String(code).replace(/\s+/g, '') : '';
    const smsBody = esc(potong(String(text || '').trim() || `Your ${svcLabel} code: ${cleanCodeCopy || '-'}`, 300));
    const totalTransaksi = (db.otp_sent_history || []).filter(h =>
        normalizeDigits(h.number) === digits
    ).length;

    const teksPesan = totalTransaksi === 0
        ? 'ANJAY RCV BOS AWAS TEMPO'
        : `ANJAY K${totalTransaksi + 1} RCV BOS AWAS TEMPO`;
    
    let html = `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;text-align:left;">\n`;

html += `<tr>
    <td colspan="2" style="padding:12px;text-align:center;">
        <b>❄️ ${BOT_NAME} ❄️</b>
    </td>
</tr>\n`;

html += `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;text-align:left;">\n`;

html += `<tr>
    <td colspan="2" style="
        padding:10px;
        text-align:center;
        background:#304154;
        color:#FFFFFF;
        border:1px solid #405366;
    ">
        <b>Detail Number</b>
    </td>
</tr>\n`;

html += `<tr><td style="padding:6px 8px;white-space:nowrap;"><b>Negara</b></td><td style="padding:6px 8px;word-break:break-word;"><code>${flag} ${esc(negaraLabel)}</code></td></tr>\n`;

html += `<tr><td style="padding:6px 8px;white-space:nowrap;"><b>Nomor</b></td><td style="padding:6px 8px;word-break:break-word;"><code>${maskedSpoiler}</code></td></tr>\n`;

html += `<tr><td style="padding:6px 8px;white-space:nowrap;"><b>Prefix</b></td><td style="padding:6px 8px;word-break:break-word;"><tg-spoiler>${prefix}</tg-spoiler></td></tr>\n`;

html += `<tr><td style="padding:6px 8px;white-space:nowrap;"><b>Layanan</b></td><td style="padding:6px 8px;word-break:break-word;"><b>${esc(tag)}</b></td></tr>\n`;

if (cleanCodeCopy) {
    html += `<tr><td style="padding:6px 8px;white-space:nowrap;"><b>Pesan</b></td><td style="padding:6px 8px;word-break:break-word;">😎<b>${teksPesan}</b></td></tr>\n`;
}

html += `</table>\n<hr/>\n` + footer();

// PROSES SEMUA EMOJI PREMIUM
html = injectPremiumEmojis(html);

    const buttons = [];

if (cleanCodeCopy) {
    // Baris pertama: COPY OTP
    buttons.push([
        {
            text: `💤 ${cleanCodeCopy}`,
            copy_text: { text: cleanCodeCopy },
            style: 'success'
        }
    ]);

    // Baris kedua: GET FILE dan METODE sejajar
    buttons.push(
        [
            {
                text: '📁 GET FILE',
                url: 'https://t.me/allfileyamzz',
                style: 'primary'
            },
            {
                text: '🥵 METODE',
                callback_data: 'popup_wkwk',
                style: 'danger'
            }
        ]
    );

} else if (digits) {
    buttons.push([
        {
            text: `📱 +${digits}`,
            copy_text: { text: `+${digits}` },
            style: 'primary'
        }
    ]);
}

return {
    html,
    replyMarkup: buttons.length
        ? { inline_keyboard: buttons }
        : null
};
};


const recordSentOtpHistory = (entry) => {
    const digits = normalizeDigits(entry.number);
    const normCode = String(entry.code || '').replace(/\s+/g, '');
    const exists = (db.otp_sent_history || []).some(h =>
        normalizeDigits(h.number) === digits &&
        String(h.code || '').replace(/\s+/g, '') === normCode &&
        String(h.raw || '').trim() === String(entry.raw || '').trim()
    );
    if (!exists) {
        db.otp_sent_history.unshift({
            ...entry,
            number: digits,
            code: normCode || entry.code || null
        });
    }
};

const flushOtpBatch = async () => {
    if (!db.otp_cache.length) return { ok: false, reason: 'cache kosong', flushed: 0 };
    const targets = getOtpTargets();
    if (!targets.length) return { ok: false, reason: NO_GB_REASON, flushed: 0 };
    const batch = db.otp_cache.slice(0, OTP_BATCH_SIZE);
    let totalSent = 0;
    const failedGroups = new Set();
    for (const item of batch) {
        if (!isFreshOtpRecord({
            receivedAt: item.receivedAt,
            detectedAt: item.time,
            allowUndated: true
        })) {
            continue;
        }
        if (isAlreadyInHistory(item.number, item.code, item.raw)) {
            continue;
        }
        const { html, replyMarkup } = buildOtpTextAndMarkup({
            number: item.number,
            code: item.code,
            service: item.service,
            text: item.raw
        });
        let itemSent = 0;
        for (const gid of targets) {
            const sent = await kirimOtpHtml(gid, html, replyMarkup);
            if (sent && sent.message_id) itemSent++;
            else failedGroups.add(gid);
        }
        if (itemSent > 0) {
            totalSent++;
            recordSentOtpHistory({
                number: item.number,
                code: item.code,
                service: item.service,
                raw: item.raw,
                source: item.source,
                receivedAt: item.receivedAt || null,
                time: item.time || Date.now(),
                sentAt: Date.now()
            });
        }
        await jeda(100);
    }
    db.otp_cache = db.otp_cache.slice(batch.length);
    saveDB();
    return {
        ok: totalSent > 0,
        flushed: totalSent,
        batchSize: batch.length,
        failed: [...failedGroups],
        totalTargets: targets.length
    };
};

const forwardOtpCard = async ({ number, code, service, text, source, receivedAt = null, immediate = false }) => {
    const digits = normalizeDigits(number);
    if (!digits || digits.length < 8) return { ok: false, reason: 'nomor tidak valid' };
    if (!isFreshOtpRecord({ receivedAt, detectedAt: Date.now(), allowUndated: true })) {
        return { ok: false, reason: 'otp lama / kedaluwarsa' };
    }
    if (isAlreadyInHistory(digits, code, text)) {
        return { ok: false, reason: 'sudah pernah dikirim' };
    }
    const lockKey = `${digits}|${String(code || 'pending').replace(/\s+/g, '')}|${source}`;
    if (otpLocks.has(lockKey)) return { ok: false, reason: 'sedang diproses' };
    if (!otpSeenCheck(lockKey)) return { ok: false, reason: 'duplikat' };
    otpLocks.add(lockKey);
    try {
        db.otp_cache.unshift({
            number: digits,
            code: code || null,
            service: service || 'WhatsApp',
            time: Date.now(),
            receivedAt: receivedAt || null,
            raw: text || '',
            source
        });
        if (db.otp_cache.length > OTP_CACHE_MAX) {
            db.otp_cache.length = OTP_CACHE_MAX;
        }
        saveDB();
        const targets = getOtpTargets();
        if (!targets.length) return { ok: false, reason: NO_GB_REASON };
        if (immediate || db.otp_cache.length >= OTP_BATCH_SIZE) {
            return await flushOtpBatch();
        }
        return { ok: true, queued: db.otp_cache.length, targetBatch: OTP_BATCH_SIZE };
    } finally {
        otpLocks.delete(lockKey);
    }
};

const pollVisionOtp = async () => {
    if (db.config.is_muted) return;
    try {
        const rows = await fetchTraffic();
        const currentIds = new Set();
        let newItems = [];

        for (const r of rows) {
            const code = extractOtpFromText(r.sms);
            const digits = normalizeDigits(r.number);
            const uniqueId = `${digits}|${code || 'nocode'}|${r.receivedAt}`;
            currentIds.add(uniqueId);

            if (!baselineInitialized) continue;

            if (!lastKnownTrafficIds.has(uniqueId)) {
                if (code && digits && digits.length >= 8) {
                    newItems.push({ ...r, code, digits });
                }
            }
        }

        if (!baselineInitialized) {
            baselineInitialized = true;
            lastKnownTrafficIds = currentIds;
            for (const r of rows) {
                const digits = normalizeDigits(r.number);
                const code = extractOtpFromText(r.sms);
                if (digits && code) {
                    otpSeenCheck(`${digits}|${String(code).replace(/\s+/g, '')}|VisionSMS API`);
                }
            }
            return;
        }

        lastKnownTrafficIds = currentIds;

        if (newItems.length > 0) {
            for (const item of newItems) {
                const lockKey = `${item.digits}|${String(item.code).replace(/\s+/g, '')}|VisionSMS API`;
                if (!otpSeenCheck(lockKey)) continue;
                if (isAlreadyInHistory(item.digits, item.code, item.sms)) continue;

                db.otp_cache.unshift({
                    number: item.digits,
                    code: item.code,
                    service: item.sender && item.sender !== 'Unknown' ? item.sender : extractServiceFromText(item.sms),
                    time: Date.now(),
                    receivedAt: item.receivedAt || null,
                    raw: item.sms || '',
                    source: 'VisionSMS API'
                });
                if (db.otp_cache.length > OTP_CACHE_MAX) {
                    db.otp_cache.length = OTP_CACHE_MAX;
                }
                await notifyWaitingUsers(item.digits, item.code, item.sender);
            }
            saveDB();
            await flushOtpBatch();
        }
    } catch (e) {
        console.error('Poll Vision OTP Error:', e.message);
    }
};

const notifyWaitingUsers = async (number, code, service) => {
    const numDigits = normalizeDigits(number);
    for (const [uid, u] of Object.entries(db.users)) {
        const waitNum = normalizeDigits(u && u.waiting_otp && u.waiting_otp.number);
        if (!waitNum || !numDigits.includes(waitNum)) continue;
        await kirimRich(u.id || uid, richTable(`✅ ${tb('OTP RECEIVED')}`, [
            ['📱', 'Number', `<code>${maskNumberSpoilerRich(number)}</code>`],
            ['🔑', 'Code', `<b style="color:#56d364;font-size:16px;">${code ? esc(code) : 'N/A'}</b>`],
            ['🏢', 'Service', esc(service)],
            ['🕐', 'Time', formatWaktu()]
        ]) + tgRowsCopy([
            code ? [`💤 ${code}`, code] : ['📱 NOMOR', number]
        ]));
        delete u.waiting_otp;
        saveDB();
    }
};

bot.command(['cariotp', 'searchotp', 'cekotp'], async (ctx) => {
    const q = String(ctx.message.text || '').trim().split(/\s+/).slice(1).join(' ').trim().toLowerCase();
    const list = db.otp_sent_history || [];
    if (!list.length) {
        return kirimRich(ctx.chat.id, richTable(`📭 ${tb('RIWAYAT OTP KOSONG')}`, [
            ['📚', 'Total', '<b>0</b>'],
            ['🔑', 'API Key Aktif', `<b>${getActiveVisionKeyLabel()}</b>`],
            ['💡', 'Info', tb('Belum ada hasil OTP yang dikirim')],
            ['🕐', 'Waktu', formatWaktu()]
        ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
    }
    const matched = q
        ? list.filter(h =>
            String(h.number || '').toLowerCase().includes(q) ||
            String(h.code || '').toLowerCase().includes(q) ||
            String(h.service || '').toLowerCase().includes(q) ||
            String(h.raw || '').toLowerCase().includes(q)
        )
        : list;
    const top = matched.slice(0, 10);
    if (!top.length) {
        return kirimRich(ctx.chat.id, richTable(`🔍 ${tb('OTP TIDAK DITEMUKAN')}`, [
            ['🔎', 'Query', esc(potong(q, 40))],
            ['🔑', 'API Key Aktif', `<b>${getActiveVisionKeyLabel()}</b>`],
            ['📚', 'Tersimpan', `<b>${list.length}</b>`],
            ['🕐', 'Waktu', formatWaktu()]
        ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
    }
    const rows = top.map((h, i) => [
        '🔑',
        `${i + 1}. ${formatServiceLabel(h.service)}`,
        `<code>${maskNumberSpoilerRich(h.number)}</code> • <b><code>${esc(h.code || '-')}</code></b>`
    ]);
    rows.push(['📚', 'Total Tersimpan', `<b>${list.length}</b>`],
        ['🔑', 'API Key Aktif', `<b>${getActiveVisionKeyLabel()}</b>`]);
    rows.push(['🕐', 'Waktu', formatWaktu()]);
    await kirimRich(ctx.chat.id, richTable(`🔍 ${tb('HASIL PENCARIAN OTP')}`, rows, tb('Search Result')) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]) + footer());
});

bot.command('flushotp', async (ctx) => {
    if (!isOwner(ctx)) return;
    const res = await flushOtpBatch();
    await kirimRich(ctx.chat.id, richTable(`📤 ${tb('FLUSH OTP CACHE')}`, [
        ['📦', 'Terkirim', `<b>${res.flushed || 0}</b>`],
        ['🔑', 'API Key Aktif', `<b>${getActiveVisionKeyLabel()}</b>`],
        ['📥', 'Sisa Cache', `<b>${db.otp_cache.length}</b>`],
        ['📚', 'History Permanen', `<b>${db.otp_sent_history.length}</b>`],
        ['🕐', 'Waktu', formatWaktu()]
    ]) + tgRows([['🏠 MENU', 'back_to_menu', 'primary']]));
});

bot.on('message', async (ctx, next) => {
    const msgDateMs = ctx.message && typeof ctx.message.date === 'number' ? ctx.message.date * 1000 : Date.now();
    if ((Date.now() - msgDateMs) > OTP_FRESH_MAX_AGE_MS || msgDateMs < (BOOT_TIME_MS - 10 * 1000)) {
        return next();
    }
    const txt = String(ctx.message.text || ctx.message.caption || '');
    if (!txt || txt.startsWith('/')) return next();
    const code = extractOtpFromText(txt);
    const number = extractNumberFromText(txt);
    if (!code && !number) return next();
    const service = extractServiceFromText(txt);
    const result = await forwardOtpCard({
        number: number || 'Unknown',
        code,
        service,
        text: txt,
        source: 'Chat Forward',
        receivedAt: msgDateMs,
        immediate: false
    });
    if (number) await notifyWaitingUsers(number, code, service);
    if (result.reason === NO_GB_REASON && isOwner(ctx) && ctx.chat.type === 'private') {
        await kirimRich(ctx.chat.id, richTable(`⚠️ ${tb('OTP TERDETEKSI TAPI BELUM ADA GB OTP')}`, [
            ['📢', 'Status', tb('Belum ada group OTP terdaftar')],
            ['💡', 'Solusi', tb('Tambahkan bot ke group lalu ketik /addgbotp di group itu')],
            ['🕐', 'Waktu', formatWaktu()]
        ]));
    }
    return next();
});

bot.command('addgbotp', async (ctx) => {
    if (!isOwner(ctx)) return;
    if (ctx.chat.type === 'private') {
        return kirimRich(ctx.chat.id, richTable(`❌ ${tb('PERINTAH SALAH')}`, [
            ['📢', 'Tempat', tb('Gunakan di GROUP')],
            ['💡', 'Cara', tb('Tambahkan bot ke group, lalu ketik /addgbotp di group')],
            ['🕐', 'Waktu', formatWaktu()]
        ]));
    }
    const gid = String(ctx.chat.id);
    const sudahAda = db.otp_groups.includes(gid);
    if (!sudahAda) {
        db.otp_groups.push(gid);
        saveDB();
    }
    await kirimRich(ctx.chat.id, richTable(sudahAda ? `ℹ️ ${tb('INFO GROUP')}` : `✅ ${tb('GROUP VERIFIED')}`, [
        ['📢', 'Group ID', `<code>${esc(gid)}</code>`],
        ['📛', 'Nama Group', esc(ctx.chat.title || '-')],
        ['📝', 'Status', sudahAda ? tb('Sudah terdaftar sebelumnya') : tb('Terdaftar sebagai GB OTP — semua OTP akan diforward ke sini')],
        ['📊', 'Total GB OTP', `<b>${db.otp_groups.length}</b>`],
        ['🕐', 'Waktu', formatWaktu()]
    ]) + tgRowsStyle([['🧪 TEST FORWARD KE GROUP INI', 'test_forward_here', 'primary']]));
});

bot.command('delgbotp', async (ctx) => {
    if (!isOwner(ctx)) return;
    if (ctx.chat.type === 'private') {
        return kirimRich(ctx.chat.id, richTable(`❌ ${tb('PERINTAH SALAH')}`, [
            ['📢', 'Tempat', tb('Gunakan di GROUP yang mau dihapus')],
            ['🕐', 'Waktu', formatWaktu()]
        ]));
    }
    const gid = String(ctx.chat.id);
    const before = db.otp_groups.length;
    db.otp_groups = db.otp_groups.filter(g => g !== gid);
    saveDB();
    const removed = before !== db.otp_groups.length;
    await kirimRich(ctx.chat.id, richTable(removed ? `🗑️ ${tb('GROUP DIHAPUS DARI GB OTP')}` : `ℹ️ ${tb('GROUP TIDAK TERDAFTAR')}`, [
        ['📢', 'Group ID', `<code>${esc(gid)}</code>`],
        ['📝', 'Status', removed ? tb('Berhasil dihapus') : tb('Memang belum terdaftar')],
        ['📊', 'Total GB OTP', `<b>${db.otp_groups.length}</b>`],
        ['🕐', 'Waktu', formatWaktu()]
    ]));
});

const renderListGb = (withCache) => {
    const targets = getOtpTargets();
    const rows = targets.length
        ? targets.map((gid, i) => ['📢', `GB ${i + 1}`, `<code>${esc(gid)}</code>`])
        : [['📭', 'Kosong', tb('Belum ada group, ketik /addgbotp di group')]];
    rows.push(['📊', 'Total', `<b>${targets.length}</b>`]);
    if (withCache) {
        rows.push(['📥', 'OTP Cache', `<b>${db.otp_cache.length}/${OTP_BATCH_SIZE}</b>`]);
        rows.push(['📚', 'OTP History', `<b>${db.otp_sent_history.length}</b>`]);
    }
    rows.push(['🕐', 'Waktu', formatWaktu()]);
    return richTable(`📢 ${tb('DAFTAR GB OTP')}`, rows, tb('GB OTP List')) + tgRowsStyle([
        ['🧪 TEST FORWARD', 'test_forward', 'primary'],
        ['🏠 MENU', 'back_to_menu', 'primary']
    ]) + footer();
};

bot.command('listgbotp', async (ctx) => {
    if (!isOwner(ctx)) return;
    await kirimRich(ctx.chat.id, renderListGb(true));
});

bot.action('list_gbotp', async (ctx) => {
    if (!isOwner(ctx)) return safeAnswer(ctx, '❌ Khusus Owner!', { show_alert: true });
    await safeAnswer(ctx);
    await editRichTG(ctx.chat.id, ctx.callbackQuery.message.message_id, renderListGb(false));
});

const runRealTestForward = async (reportChatId) => {
    const targets = getOtpTargets();
    if (!targets.length) {
        return kirimRich(reportChatId, richTable(`⚠️ ${tb('TEST GAGAL')}`, [
            ['📢', 'Alasan', tb('Belum ada GB OTP terdaftar')],
            ['💡', 'Solusi', tb('Ketik /addgbotp di group target')],
            ['🕐', 'Waktu', formatWaktu()]
        ]));
    }

    let latestItem = null;
    try {
        const rows = await fetchTraffic();
        for (const r of rows) {
            const code = extractOtpFromText(r.sms);
            const digits = normalizeDigits(r.number);
            if (code && digits && digits.length >= 8) {
                latestItem = { ...r, code, digits };
                break;
            }
        }
    } catch (e) {}

    if (!latestItem) {
        return kirimRich(reportChatId, richTable(`⚠️ ${tb('TEST GAGAL')}`, [
            ['📢', 'Alasan', tb('Tidak ada OTP baru di Vision API saat ini')],
            ['💡', 'Info', tb('Coba lagi nanti ketika ada traffic masuk')],
            ['🕐', 'Waktu', formatWaktu()]
        ]));
    }

    const { html, replyMarkup } = buildOtpTextAndMarkup({
        number: latestItem.digits,
        code: latestItem.code,
        service: latestItem.sender && latestItem.sender !== 'Unknown' ? latestItem.sender : extractServiceFromText(latestItem.sms),
        text: latestItem.sms
    });

    let sukses = 0;
    const gagal = [];
    for (const gid of targets) {
        const sent = await kirimOtpHtml(gid, html, replyMarkup);
        if (sent && sent.message_id) sukses++;
        else gagal.push(gid);
    }

    if (sukses > 0) {
        recordSentOtpHistory({
            number: latestItem.digits,
            code: latestItem.code,
            service: latestItem.sender,
            raw: latestItem.sms,
            source: 'Real Test Forward',
            receivedAt: latestItem.receivedAt,
            time: Date.now(),
            sentAt: Date.now()
        });
        saveDB();
    }

    const rows = [
        ['🧪', 'Kode Real', `<code>${latestItem.code}</code>`],
        ['📱', 'Nomor', `<code>${maskNumberSpoilerRich(latestItem.digits)}</code>`],
        ['✅', 'Terkirim', `<b>${sukses}/${targets.length}</b>`],
        ['🕐', 'Waktu', formatWaktu()]
    ];
    if (gagal.length) {
        rows.push(['❌', 'Gagal', `<code>${esc(gagal.join(', '))}</code>`]);
    }
    return kirimRich(reportChatId, richTable(sukses === targets.length ? `✅ ${tb('TEST REAL SUKSES')}` : `⚠️ ${tb('TEST REAL SEBAGIAN GAGAL')}`, rows, tb('Test Report')) + tgRowsStyle([
        ['🧪 TEST LAGI', 'test_forward', 'primary'],
        ['🏠 MENU', 'back_to_menu', 'primary']
    ]) + footer());
};

bot.command('testforward', async (ctx) => {
    if (!isOwner(ctx)) return;
    await runRealTestForward(ctx.chat.id);
});

bot.action('test_forward', async (ctx) => {
    if (!isOwner(ctx)) return safeAnswer(ctx, '❌ Khusus Owner!', { show_alert: true });
    await safeAnswer(ctx, '🧪 Mengambil OTP terbaru dari Vision API...');
    await runRealTestForward(ctx.chat.id);
});

bot.command('cekpack', async (ctx) => {
    try {
        const pack = await ctx.telegram.getStickerSet(
            'IconsEmoji_JABA'
        );

        const stickers = pack.stickers.filter(
            s => s.type === 'custom_emoji'
        );

        await ctx.reply(
            `📦 <b>${pack.title}</b>\n` +
            `Total: ${stickers.length} emoji`,
            { parse_mode: 'HTML' }
        );

        // Kirim dalam kelompok 10 emoji
        for (let i = 0; i < stickers.length; i += 10) {
            const batch = stickers.slice(i, i + 10);

            let html = '🔍 <b>DAFTAR EMOJI PACK</b>\n\n';

            batch.forEach((s, index) => {
                html += `${i + index + 1}. `;

                html += `<tg-emoji emoji-id="${s.custom_emoji_id}">${s.emoji || '😀'}</tg-emoji> `;

                html += `<code>${s.custom_emoji_id}</code>\n`;
            });

            await ctx.reply(html, {
                parse_mode: 'HTML'
            });
        }

    } catch (err) {
        console.error('Gagal membaca pack:', err.message);

        await ctx.reply(
            `❌ Gagal membaca pack:\n${err.message}`
        );
    }
});

bot.action('popup_wkwk', async (ctx) => {
    await ctx.answerCbQuery(
        'NGULIK SENDIRI PLER JANGAN DIKIT" MT DIKIT" MT🗿',
        {
            show_alert: true
        }
    );
});

bot.action('test_forward_here', async (ctx) => {
    if (!isOwner(ctx)) return safeAnswer(ctx, '❌ Khusus Owner!', { show_alert: true });
    await safeAnswer(ctx, '🧪 Test forward real...');

    let latestItem = null;
    try {
        const rows = await fetchTraffic();
        for (const r of rows) {
            const code = extractOtpFromText(r.sms);
            const digits = normalizeDigits(r.number);
            if (code && digits && digits.length >= 8) {
                latestItem = { ...r, code, digits };
                break;
            }
        }
    } catch (e) {}

    if (!latestItem) {
        return kirimRich(ctx.chat.id, richTable(`❌ ${tb('TEST GAGAL')}`, [
            ['💡', 'Info', tb('Tidak ada OTP di Vision API')],
            ['🕐', 'Waktu', formatWaktu()]
        ]));
    }

    const { html, replyMarkup } = buildOtpTextAndMarkup({
        number: latestItem.digits,
        code: latestItem.code,
        service: latestItem.sender,
        text: latestItem.sms
    });

    const sent = await kirimOtpHtml(ctx.chat.id, html, replyMarkup);
    if (sent) {
        recordSentOtpHistory({
            number: latestItem.digits,
            code: latestItem.code,
            service: latestItem.sender,
            raw: latestItem.sms,
            source: 'Real Test Here',
            receivedAt: latestItem.receivedAt,
            time: Date.now(),
            sentAt: Date.now()
        });
        saveDB();
    } else {
        await kirimRich(ctx.chat.id, richTable(`❌ ${tb('TEST GAGAL')}`, [
            ['💡', 'Cek', tb('Permission bot di group ini')],
            ['🕐', 'Waktu', formatWaktu()]
        ]));
    }
});

bot.catch((err) => {
    console.error('Bot Error:', err?.message || err);
});

setInterval(refreshTrafficPanel, TRAFFIC_REFRESH_MS);
setInterval(pollVisionOtp, OTP_POLL_MS);

const stopBot = (signal) => {
    saveDB();
    bot.stop(signal);
};
process.once('SIGINT', () => stopBot('SIGINT'));
process.once('SIGTERM', () => stopBot('SIGTERM'));

bot.launch().then(() => {
    console.log(`${BOT_NAME} ONLINE | GB OTP: ${getOtpTargets().length} | Traffic Refresh: ${TRAFFIC_REFRESH_MS / 60000}M | OTP Poll: ${OTP_POLL_MS / 1000}s`);
    pollVisionOtp();
}).catch((err) => {
    console.error('Launch Error:', err?.message || err);
    process.exit(1);
});