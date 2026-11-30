/* ==========================================================================
   Cloud Assets Monitor - 公共工具与实时汇率模块 (shared.js)
   ========================================================================== */
window.CloudAssetsShared = (() => {
    'use strict';

    const STORAGE_KEY = 'cloudAssets';
    const STORAGE_MODIFIED_KEY = 'cloudAssetsModified';
    const STORAGE_RATES_KEY = 'cloudAssetsRatesCache';
    const STORAGE_THEME_KEY = 'cloudAssetsTheme';
    const STORAGE_VIEW_KEY = 'cloudAssetsViewMode';

    // 公开页隐私脱敏配置（如需对外公开展示且不想暴露敏感信息，将对应项改为 true）
    const PUBLIC_PRIVACY_CONFIG = {
        hidePrice: false, // 隐藏续费价格、年化预算与预测金额
        hideNotes: false, // 隐藏备注内容
        hideLinks: false, // 隐藏控制台/续费跳转链接
    };

    // 默认兜底汇率（当离线或接口不可用时使用，单位：1 外币 = ? CNY）
    const DEFAULT_RATES = {
        CNY: 1,
        USD: 7.25,
        EUR: 7.85,
        GBP: 9.20,
    };

    let currentRates = { ...DEFAULT_RATES };
    let ratesMeta = {
        date: '',
        source: '默认参考汇率',
        isLive: false,
    };

    // 保存原始 data.js 快照
    const initialAssetsSnapshot = (typeof assets !== 'undefined' && Array.isArray(assets))
        ? assets.map(item => ({ ...item }))
        : [];

    // =========================================================================
    // 基础工具
    // =========================================================================
    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatDateYMD(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function getVisitorTimezoneLabel() {
        try {
            const offsetMin = -new Date().getTimezoneOffset();
            const sign = offsetMin >= 0 ? '+' : '-';
            const absMin = Math.abs(offsetMin);
            const h = Math.floor(absMin / 60);
            const m = absMin % 60;
            const utcStr = m ? `UTC${sign}${h}:${String(m).padStart(2, '0')}` : `UTC${sign}${h}`;
            const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
            return { utcStr, tzName };
        } catch {
            return { utcStr: '本地时间', tzName: '' };
        }
    }

    function formatVisitorClock(now = new Date()) {
        const y = now.getFullYear();
        const mo = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const h = String(now.getHours()).padStart(2, '0');
        const mi = String(now.getMinutes()).padStart(2, '0');
        const s = String(now.getSeconds()).padStart(2, '0');
        return `${y}/${mo}/${d} ${h}:${mi}:${s}`;
    }

    function calculateRemainingDays(expirationDate) {
        if (!expirationDate) return 0;
        const now = new Date();
        // 按访问者本地日期零点对齐，避免跨时区偏差
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const parts = String(expirationDate).split('-').map(Number);
        let expDate;
        if (parts.length === 3 && !parts.some(Number.isNaN)) {
            expDate = new Date(parts[0], parts[1] - 1, parts[2]);
        } else {
            expDate = new Date(expirationDate);
        }
        if (Number.isNaN(expDate.getTime())) return 0;
        const diffTime = expDate - todayStart;
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    function getStatusInfo(daysRemaining) {
        if (daysRemaining < 0) {
            return { key: 'expired', text: '已过期', badgeClass: 'status-expired', rowClass: 'row-expired', daysClass: 'days-expired', dotClass: 'dot-expired', urgencyClass: 'urgency-expired' };
        }
        if (daysRemaining < 7) {
            return { key: 'danger', text: '急需续费', badgeClass: 'status-danger', rowClass: 'row-danger', daysClass: 'days-danger', dotClass: 'dot-danger', urgencyClass: 'urgency-danger' };
        }
        if (daysRemaining <= 30) {
            return { key: 'warning', text: '即将到期', badgeClass: 'status-warning', rowClass: 'row-warning', daysClass: 'days-warning', dotClass: 'dot-warning', urgencyClass: 'urgency-warning' };
        }
        return { key: 'normal', text: '正常', badgeClass: 'status-normal', rowClass: 'row-normal', daysClass: 'days-normal', dotClass: 'dot-normal', urgencyClass: 'urgency-normal' };
    }

    function formatRemainingDays(days) {
        if (days < 0) return `已过期 ${Math.abs(days)} 天`;
        if (days === 0) return '今日到期';
        return `剩余 ${days} 天`;
    }

    function parseChineseOrArabicNum(token) {
        if (!token) return NaN;
        const trimmed = String(token).trim();
        if (/^\d+(?:\.\d+)?$/.test(trimmed)) return parseFloat(trimmed);

        const map = { '零': 0, '一': 1, '二': 2, '两': 2, '俩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
        if (trimmed === '半') return 0.5;
        if (map[trimmed] !== undefined) return map[trimmed];

        // 处理 十几 / 几十 / 几十几（如 十二、二十、二十四）
        if (trimmed.includes('十')) {
            const [left, right] = trimmed.split('十');
            const tens = left ? (map[left] ?? NaN) : 1;
            const ones = right ? (map[right] ?? NaN) : 0;
            if (!Number.isNaN(tens) && !Number.isNaN(ones)) return tens * 10 + ones;
        }
        return NaN;
    }

    function parseBillingCycle(priceStr) {
        const raw = String(priceStr || '').trim();
        const lower = raw.toLowerCase();

        // 1. 免费 / 长久 / 永久 / 终身 / 一次性 / 买断
        const isFree = !raw || lower === 'free' || /免费/.test(raw);
        const isLifetime = /长久|永久|终身|买断|一次性|lifetime|forever|permanent|one-?time/i.test(raw);
        if (isFree || isLifetime) {
            return {
                months: null,
                cycleOrder: isFree ? 9998 : 9999,
                cycleGroup: 'free',
                cycleLabel: isLifetime ? (/一次性|买断/i.test(raw) ? '一次性' : '长久') : '免费',
                isFreeOrLifetime: true,
            };
        }

        // 优先检查斜杠后的周期部分，否则检查整个字符串
        const unitPart = raw.includes('/') ? raw.split('/').slice(1).join('/').trim() : raw;

        // 2. 半年
        if (/半年|half[\s-]?year/i.test(unitPart)) {
            return { months: 6, cycleOrder: 6, cycleGroup: 'half_year', cycleLabel: '半年', isFreeOrLifetime: false };
        }

        // 3. 明确数字/中文数字 + 年（如 两年、2年、三年、3年、十年、10年、一年、1年）
        const yearMatch = unitPart.match(/(\d+|[一二两俩三四五六七八九十]+)\s*(?:年|yr|yrs|year|years)/i);
        if (yearMatch) {
            const n = parseChineseOrArabicNum(yearMatch[1]);
            if (n > 0) {
                const months = Math.round(n * 12);
                return {
                    months,
                    cycleOrder: months,
                    cycleGroup: n === 1 ? 'year' : 'multi_year',
                    cycleLabel: n === 1 ? '1年' : `${n}年`,
                    isFreeOrLifetime: false,
                };
            }
        }

        // 4. 明确数字/中文数字 + 月（如 1个月、3个月、6个月、12个月、24个月）
        const monthMatch = unitPart.match(/(\d+|[一二两俩三四五六七八九十]+)\s*(?:个?月|mo|mos|month|months)/i);
        if (monthMatch) {
            const n = parseChineseOrArabicNum(monthMatch[1]);
            if (n > 0) {
                const months = Math.round(n);
                let group = 'multi_year';
                let label = `${months}个月`;
                if (months === 1) { group = 'month'; label = '每月'; }
                else if (months === 3) { group = 'quarter'; label = '每季'; }
                else if (months === 6) { group = 'half_year'; label = '半年'; }
                else if (months === 12) { group = 'year'; label = '1年'; }
                else if (months % 12 === 0) { group = 'multi_year'; label = `${months / 12}年`; }
                else if (months < 12) { group = 'quarter'; }
                return { months, cycleOrder: months, cycleGroup: group, cycleLabel: label, isFreeOrLifetime: false };
            }
        }

        // 5. 每季 / 季 / 季度
        if (/每?季|季度|^q$|quarter/i.test(unitPart)) {
            return { months: 3, cycleOrder: 3, cycleGroup: 'quarter', cycleLabel: '每季', isFreeOrLifetime: false };
        }

        // 6. 每月 / 月
        if (/每?月|^mo$|month/i.test(unitPart)) {
            return { months: 1, cycleOrder: 1, cycleGroup: 'month', cycleLabel: '每月', isFreeOrLifetime: false };
        }

        // 7. 每年 / 年（或默认按年）
        return { months: 12, cycleOrder: 12, cycleGroup: 'year', cycleLabel: '1年', isFreeOrLifetime: false };
    }

    function getBillingCycleMonths(priceStr) {
        const info = parseBillingCycle(priceStr);
        return info.months;
    }

    function getUrgencyPercent(days, priceStr) {
        if (days <= 0) return 100;
        const months = getBillingCycleMonths(priceStr) || 12;
        const cycleDays = months * 30;
        const clamped = Math.min(Math.max(days / cycleDays, 0.04), 1);
        return Math.round(clamped * 100);
    }

    // =========================================================================
    // 实时 / 每日汇率获取（支持 USD / EUR / GBP -> CNY）
    // =========================================================================
    function detectCurrency(rawStr) {
        const s = String(rawStr || '').trim();
        if (/£|GBP/i.test(s)) return 'GBP';
        if (/€|EUR/i.test(s)) return 'EUR';
        if (/\$|USD/i.test(s)) return 'USD';
        return 'CNY';
    }

    function parsePrice(str) {
        const raw = String(str || '').trim();
        const cycle = parseBillingCycle(raw);
        const currency = detectCurrency(raw);

        if (cycle.isFreeOrLifetime) {
            return {
                value: 0,
                periodCny: 0,
                isFree: true,
                currency,
                original: raw || '免费',
                ...cycle,
            };
        }

        const pricePart = raw.includes('/') ? raw.split('/')[0] : raw;
        const numMatch = pricePart.match(/([\d]+(?:\.[\d]+)?)/);
        if (!numMatch) {
            return {
                value: Infinity,
                periodCny: Infinity,
                isFree: false,
                currency,
                original: raw,
                ...cycle,
            };
        }

        const num = parseFloat(numMatch[1]);
        if (Number.isNaN(num)) {
            return {
                value: Infinity,
                periodCny: Infinity,
                isFree: false,
                currency,
                original: raw,
                ...cycle,
            };
        }

        const rate = currentRates[currency] || 1;
        const periodCny = num * rate;
        const months = cycle.months || 12;
        const yearly = periodCny * (12 / months);

        return {
            value: yearly,
            periodCny,
            isFree: false,
            currency,
            original: raw,
            ...cycle,
        };
    }

    function formatCnySubLabel(priceStr) {
        const p = parsePrice(priceStr);
        if (p.isFree) {
            return `${p.cycleLabel} · 无需续费`;
        }
        if (!Number.isFinite(p.value)) {
            return p.cycleLabel;
        }
        const yearlyFormatted = p.value >= 100
            ? Math.round(p.value).toLocaleString('zh-CN')
            : p.value.toFixed(1).replace(/\.0$/, '');
        return `${p.cycleLabel} · ≈¥${yearlyFormatted}/年`;
    }

    // 计算未来 12 个月（从访问者当前月份起）每个月的预计续费支出（CNY）与明细
    function compute12MonthForecast(list, baseDate = new Date()) {
        const startYear = baseDate.getFullYear();
        const startMonth = baseDate.getMonth(); // 0-11
        const buckets = [];
        const bucketMap = new Map();

        for (let i = 0; i < 12; i++) {
            const d = new Date(startYear, startMonth + i, 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const label = `${d.getFullYear().toString().slice(2)}/${String(d.getMonth() + 1).padStart(2, '0')}`;
            const bucket = { key, label, totalCny: 0, items: [] };
            buckets.push(bucket);
            bucketMap.set(key, bucket);
        }

        const windowStart = new Date(startYear, startMonth, 1);
        const windowEnd = new Date(startYear, startMonth + 12, 1);

        list.forEach(asset => {
            const p = parsePrice(asset.renewalPrice);
            if (p.isFree || !p.months || !Number.isFinite(p.periodCny) || p.periodCny <= 0) return;

            const parts = String(asset.expirationDate || '').split('-').map(Number);
            let cursor;
            if (parts.length === 3 && !parts.some(Number.isNaN)) {
                cursor = new Date(parts[0], parts[1] - 1, parts[2]);
            } else {
                cursor = new Date(asset.expirationDate);
            }
            if (Number.isNaN(cursor.getTime())) return;

            // 如果已过期，按周期推进至进入或超过当前窗口起始月
            let guard = 0;
            while (cursor < windowStart && guard < 240) {
                cursor = new Date(cursor.getFullYear(), cursor.getMonth() + p.months, cursor.getDate());
                guard++;
            }

            while (cursor < windowEnd && guard < 360) {
                const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
                const bucket = bucketMap.get(key);
                if (bucket) {
                    bucket.totalCny += p.periodCny;
                    bucket.items.push({ name: asset.name, amountCny: p.periodCny, original: asset.renewalPrice });
                }
                cursor = new Date(cursor.getFullYear(), cursor.getMonth() + p.months, cursor.getDate());
                guard++;
            }
        });

        return buckets;
    }

    async function fetchLiveRates(forceRefresh = false) {
        const today = formatDateYMD(new Date());

        // 优先使用当日缓存，避免重复请求
        if (!forceRefresh) {
            try {
                const cachedRaw = localStorage.getItem(STORAGE_RATES_KEY);
                if (cachedRaw) {
                    const cached = JSON.parse(cachedRaw);
                    if (cached && cached.date === today && cached.rates && cached.rates.USD && cached.rates.EUR && cached.rates.GBP) {
                        currentRates = { CNY: 1, ...cached.rates };
                        ratesMeta = { date: cached.date, source: cached.source || '每日实时汇率', isLive: true };
                        return { rates: currentRates, meta: ratesMeta };
                    }
                }
            } catch {
                // ignore cache errors
            }
        }

        // 接口 1: open.er-api.com (免费、每日更新、支持 CORS)
        try {
            const resp = await fetch('https://open.er-api.com/v6/latest/CNY', { cache: 'no-store' });
            if (resp.ok) {
                const data = await resp.json();
                if (data && data.result === 'success' && data.rates) {
                    const usd = data.rates.USD ? +(1 / data.rates.USD).toFixed(4) : DEFAULT_RATES.USD;
                    const eur = data.rates.EUR ? +(1 / data.rates.EUR).toFixed(4) : DEFAULT_RATES.EUR;
                    const gbp = data.rates.GBP ? +(1 / data.rates.GBP).toFixed(4) : DEFAULT_RATES.GBP;
                    currentRates = { CNY: 1, USD: usd, EUR: eur, GBP: gbp };
                    ratesMeta = { date: today, source: 'ExchangeRate-API', isLive: true };
                    localStorage.setItem(STORAGE_RATES_KEY, JSON.stringify({ date: today, rates: currentRates, source: ratesMeta.source }));
                    return { rates: currentRates, meta: ratesMeta };
                }
            }
        } catch {
            // fallback to secondary API
        }

        // 接口 2: frankfurter.app (欧洲央行每日汇率、支持 CORS)
        try {
            const resp = await fetch('https://api.frankfurter.app/latest?from=CNY&to=USD,EUR,GBP', { cache: 'no-store' });
            if (resp.ok) {
                const data = await resp.json();
                if (data && data.rates) {
                    const usd = data.rates.USD ? +(1 / data.rates.USD).toFixed(4) : DEFAULT_RATES.USD;
                    const eur = data.rates.EUR ? +(1 / data.rates.EUR).toFixed(4) : DEFAULT_RATES.EUR;
                    const gbp = data.rates.GBP ? +(1 / data.rates.GBP).toFixed(4) : DEFAULT_RATES.GBP;
                    currentRates = { CNY: 1, USD: usd, EUR: eur, GBP: gbp };
                    ratesMeta = { date: data.date || today, source: 'Frankfurter (ECB)', isLive: true };
                    localStorage.setItem(STORAGE_RATES_KEY, JSON.stringify({ date: today, rates: currentRates, source: ratesMeta.source }));
                    return { rates: currentRates, meta: ratesMeta };
                }
            }
        } catch {
            // fallback to default rates
        }

        return { rates: currentRates, meta: ratesMeta };
    }

    function getRatesSummaryText() {
        const u = currentRates.USD.toFixed(2);
        const e = currentRates.EUR.toFixed(2);
        const g = currentRates.GBP.toFixed(2);
        const tag = ratesMeta.isLive ? `每日实时 (${ratesMeta.date})` : '离线参考汇率';
        return `1 USD ≈ ¥${u} · 1 EUR ≈ ¥${e} · 1 GBP ≈ ¥${g} · ${tag}`;
    }

    // =========================================================================
    // 资产类型与数据读取
    // =========================================================================
    const DEFAULT_CATEGORIES = ['服务器', '域名', 'AI订阅', '软件订阅', '云服务', '会员订阅', '其他'];

    function getAssetCategory(asset) {
        if (asset && asset.category && String(asset.category).trim()) {
            return String(asset.category).trim();
        }
        const text = `${asset?.name || ''} ${asset?.notes || ''} ${asset?.provider || ''}`.toLowerCase();
        if (/域名|domain|\.(com|cn|net|org|top|cc|io|dev|app|me|xyz|co)\b/.test(text)) {
            return '域名';
        }
        if (/chatgpt|openai|claude|anthropic|cursor|copilot|gemini|midjourney|deepseek|perplexity|poe|ai订阅|\bai\b/.test(text)) {
            return 'AI订阅';
        }
        if (/jetbrains|adobe|office|365|icloud|notion|1password|bitwarden|软件|app|ide/.test(text)) {
            return '软件订阅';
        }
        if (/spotify|netflix|youtube|bilibili|会员|vip|订阅/.test(text)) {
            return '会员订阅';
        }
        if (/oss|s3|cdn|rds|数据库|ssl|证书|对象存储|云服务/.test(text)) {
            return '云服务';
        }
        if (/服务器|vps|ecs|esc|主机|轻量|独服|server|节点/.test(text)) {
            return '服务器';
        }
        return '其他';
    }

    function isDomainAsset(asset) {
        return getAssetCategory(asset) === '域名';
    }

    function getAssetIconSvg(asset) {
        const cat = getAssetCategory(asset);
        if (cat === '域名') {
            return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10"/>
                <path d="M2 12h20"/>
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
            </svg>`;
        }
        if (cat === '服务器') {
            return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect width="20" height="8" x="2" y="2" rx="2" ry="2"/>
                <rect width="20" height="8" x="2" y="14" rx="2" ry="2"/>
                <line x1="6" x2="6.01" y1="6" y2="6"/>
                <line x1="6" x2="6.01" y1="18" y2="18"/>
            </svg>`;
        }
        if (cat === 'AI订阅' || /ai/i.test(cat)) {
            return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>
            </svg>`;
        }
        if (cat === '软件订阅' || /软件/.test(cat)) {
            return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect width="7" height="7" x="3" y="3" rx="1"/>
                <rect width="7" height="7" x="14" y="3" rx="1"/>
                <rect width="7" height="7" x="14" y="14" rx="1"/>
                <rect width="7" height="7" x="3" y="14" rx="1"/>
            </svg>`;
        }
        if (cat === '云服务' || /云/.test(cat)) {
            return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>
            </svg>`;
        }
        if (cat === '会员订阅' || /会员/.test(cat)) {
            return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
            </svg>`;
        }
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
        </svg>`;
    }

    function loadAssetsFromSource() {
        try {
            const isModified = localStorage.getItem(STORAGE_MODIFIED_KEY) === 'true';
            const saved = localStorage.getItem(STORAGE_KEY);
            if (isModified && saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) {
                    return { list: parsed, isLocalModified: true };
                }
            }
        } catch {
            // ignore
        }
        return { list: initialAssetsSnapshot.map(item => ({ ...item })), isLocalModified: false };
    }

    function serializeCleanAssets(list) {
        return list.map(item => {
            const out = {
                name: item.name,
                category: getAssetCategory(item),
                provider: item.provider,
                renewalPrice: item.renewalPrice,
                expirationDate: item.expirationDate,
                nextRenewalDate: item.nextRenewalDate,
                notes: item.notes,
                link: item.link,
            };
            return out;
        });
    }

    function escapeIcsText(str) {
        return String(str || '')
            .replace(/\\/g, '\\\\')
            .replace(/\n/g, '\\n')
            .replace(/,/g, '\\,')
            .replace(/;/g, '\\;');
    }

    function generateICSContent(list, privacy = { hidePrice: false, hideNotes: false, hideLinks: false }) {
        const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
        const lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//Cloud Assets Monitor//CN',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH',
            'X-WR-CALNAME:云资产到期提醒',
        ];

        let eventCount = 0;
        list.forEach((asset, idx) => {
            const cycle = parseBillingCycle(asset.renewalPrice);
            if (cycle.isFreeOrLifetime) return;

            const parts = String(asset.expirationDate || '').split('-').map(Number);
            if (parts.length !== 3 || parts.some(Number.isNaN)) return;

            const startDate = new Date(parts[0], parts[1] - 1, parts[2]);
            if (Number.isNaN(startDate.getTime())) return;
            const endDate = new Date(parts[0], parts[1] - 1, parts[2] + 1);

            const dtStart = formatDateYMD(startDate).replace(/-/g, '');
            const dtEnd = formatDateYMD(endDate).replace(/-/g, '');
            const cat = getAssetCategory(asset);
            const summary = `[云资产到期] ${asset.name} (${asset.provider || cat})`;
            const descParts = [
                `分类: ${cat}`,
                `服务商: ${asset.provider || '未知'}`,
                `续费价格: ${privacy.hidePrice ? '***' : (asset.renewalPrice || '未填写')}`,
            ];
            if (!privacy.hideNotes && asset.notes) descParts.push(`备注: ${asset.notes}`);
            if (!privacy.hideLinks && asset.link && asset.link !== '#') descParts.push(`续费链接: ${asset.link}`);

            const uid = `cloud-asset-${idx}-${dtStart}@cloud-assets-monitor`;
            lines.push(
                'BEGIN:VEVENT',
                `UID:${uid}`,
                `DTSTAMP:${nowStamp}`,
                `DTSTART;VALUE=DATE:${dtStart}`,
                `DTEND;VALUE=DATE:${dtEnd}`,
                `SUMMARY:${escapeIcsText(summary)}`,
                `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
                'BEGIN:VALARM',
                'TRIGGER:-P7D',
                'ACTION:DISPLAY',
                `DESCRIPTION:${escapeIcsText(`${asset.name} 将在 7 天后到期，请及时续费`)}`,
                'END:VALARM',
                'BEGIN:VALARM',
                'TRIGGER:-P1D',
                'ACTION:DISPLAY',
                `DESCRIPTION:${escapeIcsText(`${asset.name} 明天到期，请立即续费`)}`,
                'END:VALARM',
                'END:VEVENT'
            );
            eventCount++;
        });

        lines.push('END:VCALENDAR');
        return { content: lines.join('\r\n') + '\r\n', count: eventCount };
    }

    function downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    function showToast(message, type = 'info') {
        const container = document.getElementById('toastContainer');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('toast-out');
            toast.addEventListener('animationend', () => toast.remove(), { once: true });
        }, 3000);
    }

    function toggleTheme(onAfterToggle) {
        const root = document.documentElement;
        const isDark = root.getAttribute('data-theme') === 'dark';
        const nextTheme = isDark ? 'light' : 'dark';
        root.setAttribute('data-theme', nextTheme);
        localStorage.setItem(STORAGE_THEME_KEY, nextTheme);
        if (typeof onAfterToggle === 'function') onAfterToggle(nextTheme);
    }

    return {
        STORAGE_KEY,
        STORAGE_MODIFIED_KEY,
        STORAGE_VIEW_KEY,
        PUBLIC_PRIVACY_CONFIG,
        initialAssetsSnapshot,
        escapeHtml,
        formatDateYMD,
        getVisitorTimezoneLabel,
        formatVisitorClock,
        calculateRemainingDays,
        getStatusInfo,
        formatRemainingDays,
        parseBillingCycle,
        getBillingCycleMonths,
        getUrgencyPercent,
        parsePrice,
        formatCnySubLabel,
        compute12MonthForecast,
        fetchLiveRates,
        getRatesSummaryText,
        DEFAULT_CATEGORIES,
        getAssetCategory,
        isDomainAsset,
        getAssetIconSvg,
        loadAssetsFromSource,
        serializeCleanAssets,
        generateICSContent,
        downloadFile,
        showToast,
        toggleTheme,
    };
})();
