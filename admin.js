(() => {
    'use strict';

    const S = window.CloudAssetsShared;

    // =========================================================================
    // 管理员账号配置（SHA-256 哈希校验，避免在源码中暴露明文密码）
    // 默认示例密码 "change_me_123" 的 SHA-256 如下；
    // 修改密码方法：登录后台点击「数据同步 -> 生成新密码 SHA-256 哈希」，
    // 或在浏览器控制台执行 await genAdminHash('你的新密码') 获取哈希并替换下方值。
    // =========================================================================
    const ADMIN_ACCOUNTS = [
        {
            username: 'admin',
            passwordHash: '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918', // 默认密码admin
        },
    ];
    const SESSION_AUTH_KEY = 'cloudAssetsAdminSession';

    // 纯 JS SHA-256 兜底实现（确保 file:// 或非 HTTPS 环境下同样可用）
    function sha256Fallback(str) {
        const bytes = new TextEncoder().encode(str);
        const K = [
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
            0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
            0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
            0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
            0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
            0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
            0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
        ];
        const H = [
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
            0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
        ];
        const bitLen = bytes.length * 8;
        const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
        const buf = new Uint8Array(paddedLen);
        buf.set(bytes);
        buf[bytes.length] = 0x80;
        const view = new DataView(buf.buffer);
        view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
        view.setUint32(paddedLen - 4, bitLen >>> 0, false);

        const W = new Uint32Array(64);
        const rotr = (x, n) => (x >>> n) | (x << (32 - n));

        for (let i = 0; i < paddedLen; i += 64) {
            for (let t = 0; t < 16; t++) W[t] = view.getUint32(i + t * 4, false);
            for (let t = 16; t < 64; t++) {
                const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
                const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
                W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
            }
            let [a, b, c, d, e, f, g, h] = H;
            for (let t = 0; t < 64; t++) {
                const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
                const ch = (e & f) ^ (~e & g);
                const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
                const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const temp2 = (S0 + maj) >>> 0;
                h = g; g = f; f = e; e = (d + temp1) >>> 0;
                d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
            }
            H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
            H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
        }
        return H.map(v => v.toString(16).padStart(8, '0')).join('');
    }

    async function sha256Hex(text) {
        if (window.crypto && window.crypto.subtle) {
            try {
                const data = new TextEncoder().encode(text);
                const hashBuf = await window.crypto.subtle.digest('SHA-256', data);
                return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
            } catch {
                // fallback below
            }
        }
        return sha256Fallback(text);
    }

    // 暴露给控制台，方便站长快速生成新密码哈希
    window.genAdminHash = sha256Hex;

    const DEFAULT_PROVIDER_GROUPS = [
        { label: '云厂商与域名', items: ['阿里云', '腾讯云', '华为云', 'Cloudflare', 'Godaddy', 'Namecheap', 'RackNerd', 'AWS', 'Vultr'] },
        { label: 'AI 与软件订阅', items: ['OpenAI', 'Anthropic', 'Cursor', 'Google', 'GitHub', 'JetBrains', 'Microsoft', 'Apple'] },
    ];

    let nextInternalId = 1;
    let assetStore = [];

    const state = {
        search: '',
        statusFilter: 'all',
        categoryFilter: 'all',
        providerFilter: 'all',
        cycleFilter: 'all',
        sortMode: 'default',
        isLocalModified: false,
    };

    // =========================================================================
    // 登录鉴权逻辑
    // =========================================================================
    function getAuthenticatedUser() {
        try {
            const raw = sessionStorage.getItem(SESSION_AUTH_KEY);
            if (!raw) return null;
            const data = JSON.parse(raw);
            if (data && data.username && ADMIN_ACCOUNTS.some(acc => acc.username === data.username)) {
                return data.username;
            }
        } catch {
            // ignore
        }
        return null;
    }

    function setAuthenticatedUser(username) {
        sessionStorage.setItem(SESSION_AUTH_KEY, JSON.stringify({ username, loginAt: Date.now() }));
    }

    function clearAuthenticatedUser() {
        sessionStorage.removeItem(SESSION_AUTH_KEY);
    }

    function switchAuthUI(username) {
        const loginView = document.getElementById('loginView');
        const workspace = document.getElementById('adminWorkspace');
        const userBadge = document.getElementById('adminUserBadge');

        if (username) {
            if (loginView) loginView.hidden = true;
            if (workspace) workspace.hidden = false;
            if (userBadge) userBadge.textContent = username;
            initWorkspace();
        } else {
            if (workspace) workspace.hidden = true;
            if (loginView) loginView.hidden = false;
        }
    }

    // =========================================================================
    // 数据管理
    // =========================================================================
    function normalizeAsset(raw) {
        const base = {
            _id: raw._id || `asset_${nextInternalId++}`,
            name: String(raw.name || '').trim(),
            category: String(raw.category || '').trim(),
            provider: String(raw.provider || '').trim(),
            renewalPrice: String(raw.renewalPrice || '免费').trim(),
            expirationDate: String(raw.expirationDate || '').trim(),
            nextRenewalDate: String(raw.nextRenewalDate || raw.expirationDate || '').trim(),
            notes: String(raw.notes || '').trim(),
            link: String(raw.link || '#').trim(),
        };
        if (!base.category) {
            base.category = S.getAssetCategory(base);
        }
        return base;
    }

    function persistLocalChanges(markModified = true) {
        try {
            localStorage.setItem(S.STORAGE_KEY, JSON.stringify(S.serializeCleanAssets(assetStore)));
            if (markModified) {
                localStorage.setItem(S.STORAGE_MODIFIED_KEY, 'true');
                state.isLocalModified = true;
            }
        } catch (e) {
            S.showToast('本地保存失败：' + e.message, 'error');
        }
    }

    function getBaseFilteredData() {
        const q = state.search.trim().toLowerCase();
        return assetStore.filter(a => {
            const cat = S.getAssetCategory(a);
            const matchSearch = !q ||
                a.name.toLowerCase().includes(q) ||
                cat.toLowerCase().includes(q) ||
                a.provider.toLowerCase().includes(q) ||
                a.notes.toLowerCase().includes(q);
            const matchCategory = state.categoryFilter === 'all' || cat === state.categoryFilter;
            const matchProvider = state.providerFilter === 'all' || a.provider === state.providerFilter;
            const matchCycle = state.cycleFilter === 'all' || S.parseBillingCycle(a.renewalPrice).cycleGroup === state.cycleFilter;
            return matchSearch && matchCategory && matchProvider && matchCycle;
        });
    }

    function getDisplayData() {
        let list = getBaseFilteredData();
        if (state.statusFilter !== 'all') {
            list = list.filter(a => S.getStatusInfo(S.calculateRemainingDays(a.expirationDate)).key === state.statusFilter);
        }
        const sorted = [...list];
        if (state.sortMode === 'cycle-asc' || state.sortMode === 'cycle-desc') {
            const dir = state.sortMode === 'cycle-asc' ? 1 : -1;
            sorted.sort((a, b) => {
                const ca = S.parsePrice(a.renewalPrice);
                const cb = S.parsePrice(b.renewalPrice);
                const diff = ca.cycleOrder - cb.cycleOrder;
                return diff !== 0 ? diff * dir : ca.value - cb.value;
            });
        } else if (state.sortMode === 'price-asc' || state.sortMode === 'price-desc') {
            const dir = state.sortMode === 'price-asc' ? 1 : -1;
            sorted.sort((a, b) => {
                const pa = S.parsePrice(a.renewalPrice);
                const pb = S.parsePrice(b.renewalPrice);
                if (pa.isFree && pb.isFree) return 0;
                if (pa.isFree) return -1 * dir;
                if (pb.isFree) return 1 * dir;
                return (pa.value - pb.value) * dir;
            });
        } else if (state.sortMode === 'exp-asc' || state.sortMode === 'exp-desc') {
            const dir = state.sortMode === 'exp-asc' ? 1 : -1;
            sorted.sort((a, b) => (new Date(a.expirationDate) - new Date(b.expirationDate)) * dir);
        } else {
            sorted.sort((a, b) => S.calculateRemainingDays(a.expirationDate) - S.calculateRemainingDays(b.expirationDate));
        }
        return sorted;
    }

    function populateProviderFilter() {
        const catSelect = document.getElementById('categoryFilter');
        const modalCatSelect = document.getElementById('assetCategorySelect');
        const categories = [...new Set(assetStore.map(a => S.getAssetCategory(a)))];

        if (catSelect) {
            const prev = state.categoryFilter;
            catSelect.innerHTML = '<option value="all">全部分类</option>' +
                categories.map(c => `<option value="${S.escapeHtml(c)}">${S.escapeHtml(c)}</option>`).join('');
            if (categories.includes(prev)) {
                catSelect.value = prev;
            } else {
                state.categoryFilter = 'all';
                catSelect.value = 'all';
            }
        }

        if (modalCatSelect) {
            const allCats = [...new Set([...S.DEFAULT_CATEGORIES, ...categories])];
            modalCatSelect.innerHTML =
                allCats.map(c => `<option value="${S.escapeHtml(c)}">${S.escapeHtml(c)}</option>`).join('') +
                '<option value="__custom__">+ 自定义分类...</option>';
        }

        const select = document.getElementById('providerFilter');
        const modalProviderSelect = document.getElementById('assetProviderSelect');
        const providers = [...new Set(assetStore.map(a => a.provider).filter(Boolean))].sort();

        if (select) {
            const prev = state.providerFilter;
            select.innerHTML = '<option value="all">全部提供商</option>' +
                providers.map(p => `<option value="${S.escapeHtml(p)}">${S.escapeHtml(p)}</option>`).join('');
            if (providers.includes(prev)) {
                select.value = prev;
            } else {
                state.providerFilter = 'all';
                select.value = 'all';
            }
        }

        if (modalProviderSelect) {
            const usedSet = new Set();
            let html = '<option value="__custom__">+ 自定义服务商...</option>';

            if (providers.length > 0) {
                html += `<optgroup label="已有服务商">` +
                    providers.map(p => {
                        usedSet.add(p);
                        return `<option value="${S.escapeHtml(p)}">${S.escapeHtml(p)}</option>`;
                    }).join('') +
                    `</optgroup>`;
            }

            DEFAULT_PROVIDER_GROUPS.forEach(group => {
                const rest = group.items.filter(p => !usedSet.has(p));
                if (rest.length > 0) {
                    html += `<optgroup label="${S.escapeHtml(group.label)}">` +
                        rest.map(p => {
                            usedSet.add(p);
                            return `<option value="${S.escapeHtml(p)}">${S.escapeHtml(p)}</option>`;
                        }).join('') +
                        `</optgroup>`;
                }
            });

            modalProviderSelect.innerHTML = html;
        }
    }

    // =========================================================================
    // 渲染函数
    // =========================================================================
    function renderStats(baseData) {
        const container = document.getElementById('statsCards');
        if (!container) return;

        const c = { total: baseData.length, normal: 0, warning: 0, danger: 0, expired: 0 };
        baseData.forEach(a => { c[S.getStatusInfo(S.calculateRemainingDays(a.expirationDate)).key]++; });

        const cards = [
            { key: 'all', label: '总资产数', value: c.total, sub: '全部云资源', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>` },
            { key: 'normal', label: '运行正常', value: c.normal, sub: '> 30 天', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>` },
            { key: 'warning', label: '即将到期', value: c.warning, sub: '7 ~ 30 天', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>` },
            { key: 'danger', label: '急需续费', value: c.danger, sub: '7 天内到期', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>` },
            { key: 'expired', label: '已过期', value: c.expired, sub: '需及时处理', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>` }
        ];

        container.innerHTML = cards.map(card => `
            <button type="button" class="stat-card ${state.statusFilter === card.key ? 'active' : ''}" data-status="${card.key}">
                <div class="stat-card-top">
                    <span class="stat-label">${card.label}</span>
                    <span class="stat-icon" aria-hidden="true">${card.icon}</span>
                </div>
                <div class="stat-bottom">
                    <span class="stat-number tabular-nums">${card.value}</span>
                    <span class="stat-sub">${card.sub}</span>
                </div>
            </button>
        `).join('');
    }

    function renderTable(displayData) {
        const tableContainer = document.getElementById('tableContainer');
        const tbody = document.querySelector('#assetsTable tbody');
        const emptyState = document.getElementById('emptyState');
        const resultCount = document.getElementById('resultCount');
        const syncBadge = document.getElementById('localSyncBadge');
        const ratesEl = document.getElementById('adminRatesInfo');

        if (ratesEl) ratesEl.textContent = S.getRatesSummaryText();
        if (resultCount) resultCount.textContent = `显示 ${displayData.length} 项`;
        if (syncBadge) syncBadge.hidden = !state.isLocalModified;

        if (displayData.length === 0) {
            if (tableContainer) tableContainer.hidden = true;
            if (emptyState) emptyState.hidden = false;
            return;
        }

        if (emptyState) emptyState.hidden = true;
        if (tableContainer) tableContainer.hidden = false;

        const extendIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/><line x1="12" x2="12" y1="14" y2="18"/><line x1="10" x2="14" y1="16" y2="16"/></svg>`;
        const editIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`;
        const deleteIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`;

        tbody.innerHTML = displayData.map(asset => {
            const days = S.calculateRemainingDays(asset.expirationDate);
            const st = S.getStatusInfo(days);
            const pct = S.getUrgencyPercent(days, asset.renewalPrice);
            const notes = asset.notes || '—';
            const id = S.escapeHtml(asset._id);

            return `
                <tr class="${st.rowClass}">
                    <td>
                        <div class="asset-name-cell">
                            <span class="asset-type-icon" title="${S.escapeHtml(S.getAssetCategory(asset))}">${S.getAssetIconSvg(asset)}</span>
                            <div>
                                <div class="asset-name">${S.escapeHtml(asset.name)}</div>
                                <div class="asset-cat-sub">${S.escapeHtml(S.getAssetCategory(asset))}</div>
                            </div>
                        </div>
                    </td>
                    <td><span class="provider-badge">${S.escapeHtml(asset.provider)}</span></td>
                    <td class="price-cell tabular-nums">
                        <div>${S.escapeHtml(asset.renewalPrice)}</div>
                        <div class="price-sub">${S.escapeHtml(S.formatCnySubLabel(asset.renewalPrice))}</div>
                    </td>
                    <td class="date-cell tabular-nums">${S.escapeHtml(asset.expirationDate)}</td>
                    <td class="date-cell tabular-nums">${S.escapeHtml(asset.nextRenewalDate)}</td>
                    <td>
                        <div class="days-wrap">
                            <span class="days-cell-text ${st.daysClass} tabular-nums">${S.formatRemainingDays(days)}</span>
                            <div class="urgency-track">
                                <div class="urgency-fill ${st.urgencyClass}" style="width: ${pct}%"></div>
                            </div>
                        </div>
                    </td>
                    <td><span class="status-badge ${st.badgeClass}"><span class="dot ${st.dotClass}"></span>${st.text}</span></td>
                    <td class="notes-cell" title="${S.escapeHtml(notes)}">${S.escapeHtml(notes)}</td>
                    <td class="col-action">
                        <div class="row-actions">
                            <button type="button" class="row-icon-btn btn-extend" data-action="extend" data-id="${id}" title="一键续费顺延一个计费周期">${extendIcon}</button>
                            <button type="button" class="row-icon-btn btn-edit" data-action="edit" data-id="${id}" title="编辑资产">${editIcon}</button>
                            <button type="button" class="row-icon-btn btn-delete" data-action="delete" data-id="${id}" title="删除资产">${deleteIcon}</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    function renderAll() {
        const baseData = getBaseFilteredData();
        const displayData = getDisplayData();
        renderStats(baseData);
        renderTable(displayData);
        document.querySelectorAll('#statusPills .pill').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.status === state.statusFilter);
        });
    }

    // =========================================================================
    // CRUD & 导出导入
    // =========================================================================
    function openAssetModal(asset = null) {
        const modal = document.getElementById('assetModal');
        const title = document.getElementById('modalTitle');
        const idInput = document.getElementById('assetIdInput');
        const nameInput = document.getElementById('assetNameInput');
        const categorySelect = document.getElementById('assetCategorySelect');
        const customCatInput = document.getElementById('assetCategoryCustomInput');
        const providerSelect = document.getElementById('assetProviderSelect');
        const customProviderInput = document.getElementById('assetProviderCustomInput');
        const priceInput = document.getElementById('assetPriceInput');
        const linkInput = document.getElementById('assetLinkInput');
        const expInput = document.getElementById('assetExpInput');
        const nextInput = document.getElementById('assetNextInput');
        const notesInput = document.getElementById('assetNotesInput');

        if (!modal) return;

        if (customCatInput) {
            customCatInput.hidden = true;
            customCatInput.required = false;
            customCatInput.value = '';
        }
        if (customProviderInput) {
            customProviderInput.hidden = true;
            customProviderInput.required = false;
            customProviderInput.value = '';
        }

        if (asset) {
            title.textContent = '编辑云资产';
            idInput.value = asset._id;
            nameInput.value = asset.name;
            const cat = S.getAssetCategory(asset);
            if (categorySelect) {
                const hasOpt = [...categorySelect.options].some(o => o.value === cat);
                if (hasOpt) {
                    categorySelect.value = cat;
                } else {
                    categorySelect.value = '__custom__';
                    if (customCatInput) {
                        customCatInput.hidden = false;
                        customCatInput.required = true;
                        customCatInput.value = cat;
                    }
                }
            }
            if (providerSelect) {
                const hasProv = [...providerSelect.options].some(o => o.value === asset.provider);
                if (hasProv) {
                    providerSelect.value = asset.provider;
                } else {
                    providerSelect.value = '__custom__';
                    if (customProviderInput) {
                        customProviderInput.hidden = false;
                        customProviderInput.required = true;
                        customProviderInput.value = asset.provider;
                    }
                }
            }
            priceInput.value = asset.renewalPrice;
            linkInput.value = asset.link === '#' ? '' : asset.link;
            expInput.value = asset.expirationDate;
            nextInput.value = asset.nextRenewalDate;
            notesInput.value = asset.notes;
        } else {
            title.textContent = '添加云资产';
            idInput.value = '';
            nameInput.value = '';
            if (categorySelect) categorySelect.value = '服务器';
            if (providerSelect) {
                providerSelect.value = '__custom__';
                if (customProviderInput) {
                    customProviderInput.hidden = false;
                    customProviderInput.required = true;
                    customProviderInput.value = '';
                }
            }
            priceInput.value = '';
            linkInput.value = '';
            const nextYear = new Date();
            nextYear.setFullYear(nextYear.getFullYear() + 1);
            const defaultDate = S.formatDateYMD(nextYear);
            expInput.value = defaultDate;
            nextInput.value = defaultDate;
            notesInput.value = '';
        }

        modal.hidden = false;
        setTimeout(() => nameInput?.focus(), 30);
    }

    function closeAssetModal() {
        closeDatePicker();
        const modal = document.getElementById('assetModal');
        if (modal) modal.hidden = true;
    }

    // =========================================================================
    // 自定义美化日期选择器
    // =========================================================================
    const dpState = {
        targetInput: null,
        viewYear: new Date().getFullYear(),
        viewMonth: new Date().getMonth(),
        selectedYMD: '',
    };

    function parseYMD(str) {
        const m = String(str || '').trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
        if (!m) return null;
        const y = Number(m[1]), mo = Number(m[2]) - 1, d = Number(m[3]);
        const dt = new Date(y, mo, d);
        if (dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d) return dt;
        return null;
    }

    function closeDatePicker() {
        const pop = document.getElementById('customDatePicker');
        if (pop) pop.hidden = true;
        dpState.targetInput = null;
    }

    function positionDatePicker(anchorEl) {
        const pop = document.getElementById('customDatePicker');
        if (!pop || !anchorEl) return;
        const rect = anchorEl.getBoundingClientRect();
        const popW = 288;
        const popH = pop.offsetHeight || 336;
        const margin = 8;

        let left = rect.left;
        if (left + popW > window.innerWidth - margin) {
            left = Math.max(margin, window.innerWidth - popW - margin);
        }

        let top = rect.bottom + 6;
        if (top + popH > window.innerHeight - margin && rect.top - popH - 6 >= margin) {
            top = rect.top - popH - 6;
        }

        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;
    }

    function selectDateValue(ymd) {
        if (!dpState.targetInput) return;
        dpState.targetInput.value = ymd;
        dpState.targetInput.dispatchEvent(new Event('change', { bubbles: true }));
        closeDatePicker();
    }

    function renderDatePicker() {
        const pop = document.getElementById('customDatePicker');
        if (!pop) return;

        const year = dpState.viewYear;
        const month = dpState.viewMonth;
        const todayYMD = S.formatDateYMD(new Date());

        const minYear = Math.min(year - 5, new Date().getFullYear() - 5);
        const maxYear = Math.max(year + 12, new Date().getFullYear() + 15);
        let yearOptions = '';
        for (let y = minYear; y <= maxYear; y++) {
            yearOptions += `<option value="${y}" ${y === year ? 'selected' : ''}>${y}年</option>`;
        }

        let monthOptions = '';
        for (let m = 0; m < 12; m++) {
            monthOptions += `<option value="${m}" ${m === month ? 'selected' : ''}>${m + 1}月</option>`;
        }

        // 周一为每周第一天
        const firstDayOfMonth = new Date(year, month, 1);
        const startWeekday = (firstDayOfMonth.getDay() + 6) % 7; // 0=Mon ... 6=Sun
        const startDate = new Date(year, month, 1 - startWeekday);

        let daysHtml = '';
        for (let i = 0; i < 42; i++) {
            const cellDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
            const ymd = S.formatDateYMD(cellDate);
            const classes = ['dp-day'];
            if (cellDate.getMonth() !== month) classes.push('is-outside');
            if (ymd === todayYMD) classes.push('is-today');
            if (ymd === dpState.selectedYMD) classes.push('is-selected');
            daysHtml += `<button type="button" class="${classes.join(' ')}" data-dp-date="${ymd}">${cellDate.getDate()}</button>`;
        }

        pop.innerHTML = `
            <div class="dp-header">
                <button type="button" class="dp-nav-btn" data-dp-nav="-1" title="上个月" aria-label="上个月">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                </button>
                <div class="dp-selects">
                    <select class="dp-select" id="dpYearSelect" aria-label="选择年份">${yearOptions}</select>
                    <select class="dp-select" id="dpMonthSelect" aria-label="选择月份">${monthOptions}</select>
                </div>
                <button type="button" class="dp-nav-btn" data-dp-nav="1" title="下个月" aria-label="下个月">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                </button>
            </div>
            <div class="dp-weekdays">
                <span class="dp-weekday">一</span><span class="dp-weekday">二</span><span class="dp-weekday">三</span>
                <span class="dp-weekday">四</span><span class="dp-weekday">五</span><span class="dp-weekday">六</span><span class="dp-weekday">日</span>
            </div>
            <div class="dp-days">${daysHtml}</div>
            <div class="dp-footer">
                <button type="button" class="dp-preset-btn" data-dp-preset="today">今天</button>
                <button type="button" class="dp-preset-btn" data-dp-preset="1m">+1月</button>
                <button type="button" class="dp-preset-btn" data-dp-preset="1y">+1年</button>
                <button type="button" class="dp-preset-btn" data-dp-preset="3y">+3年</button>
            </div>
        `;
    }

    function openDatePicker(inputEl) {
        const pop = document.getElementById('customDatePicker');
        if (!pop || !inputEl) return;

        dpState.targetInput = inputEl;
        const parsed = parseYMD(inputEl.value) || new Date();
        dpState.viewYear = parsed.getFullYear();
        dpState.viewMonth = parsed.getMonth();
        dpState.selectedYMD = parseYMD(inputEl.value) ? S.formatDateYMD(parsed) : '';

        renderDatePicker();
        pop.hidden = false;
        positionDatePicker(inputEl);
    }

    function handleAssetFormSubmit(e) {
        e.preventDefault();
        const id = document.getElementById('assetIdInput').value;
        const name = document.getElementById('assetNameInput').value.trim();
        const categorySelectVal = document.getElementById('assetCategorySelect')?.value || '其他';
        const customCatVal = (document.getElementById('assetCategoryCustomInput')?.value || '').trim();
        const category = categorySelectVal === '__custom__' ? (customCatVal || '其他') : categorySelectVal;
        const providerSelectVal = document.getElementById('assetProviderSelect')?.value || '';
        const customProviderVal = (document.getElementById('assetProviderCustomInput')?.value || '').trim();
        const provider = providerSelectVal === '__custom__' ? customProviderVal : providerSelectVal;
        const renewalPrice = document.getElementById('assetPriceInput').value.trim() || '免费';
        const link = document.getElementById('assetLinkInput').value.trim() || '#';
        const expirationDate = document.getElementById('assetExpInput').value;
        const nextRenewalDate = document.getElementById('assetNextInput').value || expirationDate;
        const notes = document.getElementById('assetNotesInput').value.trim();

        if (!name || !provider || !expirationDate) {
            S.showToast('请填写必填字段（名称、服务商、到期时间）', 'warning');
            return;
        }

        if (id) {
            const idx = assetStore.findIndex(a => a._id === id);
            if (idx !== -1) {
                assetStore[idx] = { ...assetStore[idx], name, category, provider, renewalPrice, expirationDate, nextRenewalDate, notes, link };
                S.showToast(`已更新「${name}」`, 'success');
            }
        } else {
            assetStore.unshift(normalizeAsset({ name, category, provider, renewalPrice, expirationDate, nextRenewalDate, notes, link }));
            S.showToast(`已添加「${name}」`, 'success');
        }

        persistLocalChanges(true);
        populateProviderFilter();
        closeAssetModal();
        renderAll();
    }

    function quickExtendAsset(id) {
        const asset = assetStore.find(a => a._id === id);
        if (!asset) return;

        const cycle = S.parseBillingCycle(asset.renewalPrice);
        if (cycle.isFreeOrLifetime || !cycle.months) {
            S.showToast(`「${asset.name}」为${cycle.cycleLabel}类型，无需按周期顺延`, 'info');
            return;
        }

        const months = cycle.months;
        const now = new Date();
        const currentExp = new Date(asset.expirationDate);
        const baseDate = (!Number.isNaN(currentExp.getTime()) && currentExp > now) ? currentExp : now;
        const nextExp = new Date(baseDate);
        nextExp.setMonth(nextExp.getMonth() + months);

        const formatted = S.formatDateYMD(nextExp);
        asset.expirationDate = formatted;
        asset.nextRenewalDate = formatted;

        persistLocalChanges(true);
        renderAll();
        S.showToast(`「${asset.name}」已顺延 ${cycle.cycleLabel}，新到期日：${formatted}`, 'success');
    }

    function deleteAsset(id) {
        const asset = assetStore.find(a => a._id === id);
        if (!asset) return;
        if (!confirm(`确定要删除资产「${asset.name}」吗？`)) return;

        assetStore = assetStore.filter(a => a._id !== id);
        persistLocalChanges(true);
        populateProviderFilter();
        renderAll();
        S.showToast(`已删除「${asset.name}」`, 'info');
    }

    function exportToDataJs() {
        const clean = S.serializeCleanAssets(assetStore);
        const jsContent = `const assets = ${JSON.stringify(clean, null, 4)};\n`;
        S.downloadFile(jsContent, 'data.js', 'application/javascript;charset=utf-8;');
        S.showToast('已导出 data.js，可直接覆盖项目同名文件', 'success');
    }

    function exportToCSV() {
        const headers = ['名称', '分类', '提供商', '续费价格', '到期时间', '下次续费时间', '剩余天数', '状态', '备注', '续费链接'];
        const rows = assetStore.map(a => {
            const d = S.calculateRemainingDays(a.expirationDate);
            const s = S.getStatusInfo(d).text;
            return [a.name, S.getAssetCategory(a), a.provider, a.renewalPrice, a.expirationDate, a.nextRenewalDate, d, s, a.notes || '', a.link];
        });
        const csv = [headers, ...rows]
            .map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
            .join('\n');
        S.downloadFile('\uFEFF' + csv, `云资产_${S.formatDateYMD(new Date())}.csv`, 'text/csv;charset=utf-8;');
        S.showToast(`已导出 ${assetStore.length} 条 CSV 记录`, 'success');
    }

    function exportToICS() {
        const { content, count } = S.generateICSContent(assetStore);
        if (count === 0) {
            S.showToast('当前没有需要按期续费的资产可导出', 'warning');
            return;
        }
        S.downloadFile(content, `云资产到期提醒_${S.formatDateYMD(new Date())}.ics`, 'text/calendar;charset=utf-8;');
        S.showToast(`已导出 ${count} 条日历提醒（含提前 7 天 / 1 天提醒）`, 'success');
    }

    function exportToJSON() {
        const json = JSON.stringify(S.serializeCleanAssets(assetStore), null, 2);
        S.downloadFile(json, `云资产备份_${S.formatDateYMD(new Date())}.json`, 'application/json;charset=utf-8;');
        S.showToast(`已导出 ${assetStore.length} 条 JSON 备份`, 'success');
    }

    function handleImportJSON(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const parsed = JSON.parse(String(reader.result));
                if (!Array.isArray(parsed)) {
                    S.showToast('JSON 格式不正确：根节点必须为数组', 'error');
                    return;
                }
                if (!confirm(`即将导入 ${parsed.length} 条资产记录并覆盖当前列表，是否继续？`)) return;
                assetStore = parsed.map(normalizeAsset);
                persistLocalChanges(true);
                populateProviderFilter();
                renderAll();
                S.showToast(`成功导入 ${assetStore.length} 条云资产`, 'success');
            } catch (e) {
                S.showToast('解析 JSON 失败：' + e.message, 'error');
            }
        };
        reader.readAsText(file, 'utf-8');
    }

    // =========================================================================
    // 工作台初始化
    // =========================================================================
    let workspaceInitialized = false;

    function closeDataDropdown() {
        const dropdown = document.getElementById('dataDropdown');
        const menu = document.getElementById('dataDropdownMenu');
        const btn = document.getElementById('dataMenuBtn');
        if (dropdown) dropdown.classList.remove('open');
        if (menu) menu.hidden = true;
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }

    async function initWorkspace() {
        const loaded = S.loadAssetsFromSource();
        assetStore = loaded.list.map(normalizeAsset);
        state.isLocalModified = loaded.isLocalModified;
        populateProviderFilter();
        renderAll();

        if (!workspaceInitialized) {
            workspaceInitialized = true;

            // 时钟（访问者本地时间）
            const timeEl = document.getElementById('currentTime');
            const tzTag = document.getElementById('timezoneTag');
            const clockPill = document.getElementById('clockPill');
            const { utcStr, tzName } = S.getVisitorTimezoneLabel();
            if (tzTag) tzTag.textContent = utcStr;
            if (clockPill && tzName) clockPill.title = `访问者本地时间（${tzName} / ${utcStr}）`;
            const tick = () => { if (timeEl) timeEl.textContent = S.formatVisitorClock(new Date()); };
            tick();
            setInterval(tick, 1000);

            // 绑定工作台事件
            const searchInput = document.getElementById('searchInput');
            const clearSearchBtn = document.getElementById('clearSearchBtn');
            const searchKbd = document.getElementById('searchKbd');
            const syncSearchUI = () => {
                const hasText = Boolean(state.search);
                if (clearSearchBtn) clearSearchBtn.hidden = !hasText;
                if (searchKbd) searchKbd.hidden = hasText;
            };

            searchInput?.addEventListener('input', () => {
                state.search = searchInput.value;
                syncSearchUI();
                renderAll();
            });
            clearSearchBtn?.addEventListener('click', () => {
                state.search = '';
                if (searchInput) { searchInput.value = ''; searchInput.focus(); }
                syncSearchUI();
                renderAll();
            });

            document.getElementById('categoryFilter')?.addEventListener('change', e => {
                state.categoryFilter = e.target.value;
                renderAll();
            });

            document.getElementById('providerFilter')?.addEventListener('change', e => {
                state.providerFilter = e.target.value;
                renderAll();
            });

            document.getElementById('cycleFilter')?.addEventListener('change', e => {
                state.cycleFilter = e.target.value;
                renderAll();
            });

            document.getElementById('sortSelect')?.addEventListener('change', e => {
                state.sortMode = e.target.value;
                renderAll();
            });

            document.getElementById('statsCards')?.addEventListener('click', e => {
                const card = e.target.closest('.stat-card');
                if (card && card.dataset.status) {
                    const key = card.dataset.status;
                    state.statusFilter = (state.statusFilter === key && key !== 'all') ? 'all' : key;
                    renderAll();
                }
            });

            document.getElementById('statusPills')?.addEventListener('click', e => {
                const pill = e.target.closest('.pill');
                if (pill && pill.dataset.status) {
                    state.statusFilter = pill.dataset.status;
                    renderAll();
                }
            });

            document.getElementById('tableContainer')?.addEventListener('click', e => {
                const btn = e.target.closest('[data-action]');
                if (!btn) return;
                const { action, id } = btn.dataset;
                if (action === 'extend') quickExtendAsset(id);
                else if (action === 'edit') {
                    const target = assetStore.find(a => a._id === id);
                    if (target) openAssetModal(target);
                } else if (action === 'delete') deleteAsset(id);
            });

            document.getElementById('addAssetBtn')?.addEventListener('click', () => openAssetModal(null));
            document.getElementById('emptyAddBtn')?.addEventListener('click', () => openAssetModal(null));
            document.getElementById('resetFiltersBtn')?.addEventListener('click', () => {
                state.search = '';
                state.statusFilter = 'all';
                state.categoryFilter = 'all';
                state.providerFilter = 'all';
                state.cycleFilter = 'all';
                state.sortMode = 'default';
                if (searchInput) searchInput.value = '';
                const catF = document.getElementById('categoryFilter');
                if (catF) catF.value = 'all';
                const pf = document.getElementById('providerFilter');
                if (pf) pf.value = 'all';
                const cf = document.getElementById('cycleFilter');
                if (cf) cf.value = 'all';
                const ss = document.getElementById('sortSelect');
                if (ss) ss.value = 'default';
                syncSearchUI();
                renderAll();
            });

            document.getElementById('closeModalBtn')?.addEventListener('click', closeAssetModal);
            document.getElementById('cancelModalBtn')?.addEventListener('click', closeAssetModal);
            document.getElementById('assetModal')?.addEventListener('click', e => {
                if (e.target.id === 'assetModal') closeAssetModal();
            });
            document.getElementById('assetForm')?.addEventListener('submit', handleAssetFormSubmit);
            document.getElementById('assetCategorySelect')?.addEventListener('change', e => {
                const customInput = document.getElementById('assetCategoryCustomInput');
                if (!customInput) return;
                const isCustom = e.target.value === '__custom__';
                customInput.hidden = !isCustom;
                customInput.required = isCustom;
                if (isCustom) customInput.focus();
            });
            document.getElementById('assetProviderSelect')?.addEventListener('change', e => {
                const customInput = document.getElementById('assetProviderCustomInput');
                if (!customInput) return;
                const isCustom = e.target.value === '__custom__';
                customInput.hidden = !isCustom;
                customInput.required = isCustom;
                if (isCustom) customInput.focus();
            });
            document.getElementById('assetExpInput')?.addEventListener('change', e => {
                const nextInput = document.getElementById('assetNextInput');
                if (nextInput && !nextInput.value) nextInput.value = e.target.value;
            });

            // 绑定自定义日期选择器交互
            ['assetExpInput', 'assetNextInput'].forEach(id => {
                const inp = document.getElementById(id);
                inp?.addEventListener('click', e => {
                    e.stopPropagation();
                    openDatePicker(inp);
                });
            });
            document.querySelectorAll('.date-trigger-btn').forEach(btn => {
                btn.addEventListener('click', e => {
                    e.stopPropagation();
                    const target = document.getElementById(btn.dataset.dateTarget);
                    if (target) openDatePicker(target);
                });
            });

            const datePickerPop = document.getElementById('customDatePicker');
            datePickerPop?.addEventListener('click', e => {
                e.stopPropagation();
                const dayBtn = e.target.closest('[data-dp-date]');
                if (dayBtn) {
                    selectDateValue(dayBtn.dataset.dpDate);
                    return;
                }
                const navBtn = e.target.closest('[data-dp-nav]');
                if (navBtn) {
                    const delta = Number(navBtn.dataset.dpNav);
                    const next = new Date(dpState.viewYear, dpState.viewMonth + delta, 1);
                    dpState.viewYear = next.getFullYear();
                    dpState.viewMonth = next.getMonth();
                    renderDatePicker();
                    return;
                }
                const presetBtn = e.target.closest('[data-dp-preset]');
                if (presetBtn) {
                    const base = new Date();
                    const preset = presetBtn.dataset.dpPreset;
                    if (preset === '1m') base.setMonth(base.getMonth() + 1);
                    else if (preset === '1y') base.setFullYear(base.getFullYear() + 1);
                    else if (preset === '3y') base.setFullYear(base.getFullYear() + 3);
                    selectDateValue(S.formatDateYMD(base));
                }
            });
            datePickerPop?.addEventListener('change', e => {
                if (e.target.id === 'dpYearSelect') {
                    dpState.viewYear = Number(e.target.value);
                    renderDatePicker();
                } else if (e.target.id === 'dpMonthSelect') {
                    dpState.viewMonth = Number(e.target.value);
                    renderDatePicker();
                }
            });
            document.addEventListener('click', e => {
                if (datePickerPop && !datePickerPop.hidden && !datePickerPop.contains(e.target) && !e.target.closest('.date-input-wrap')) {
                    closeDatePicker();
                }
            });

            const dataMenuBtn = document.getElementById('dataMenuBtn');
            const dataDropdown = document.getElementById('dataDropdown');
            const dataDropdownMenu = document.getElementById('dataDropdownMenu');
            dataMenuBtn?.addEventListener('click', e => {
                e.stopPropagation();
                const willOpen = dataDropdownMenu.hidden;
                dataDropdownMenu.hidden = !willOpen;
                dataDropdown.classList.toggle('open', willOpen);
                dataMenuBtn.setAttribute('aria-expanded', String(willOpen));
            });
            document.addEventListener('click', e => {
                if (dataDropdown && !dataDropdown.contains(e.target)) closeDataDropdown();
            });

            document.getElementById('exportJsBtn')?.addEventListener('click', () => { closeDataDropdown(); exportToDataJs(); });
            document.getElementById('exportCsvBtn')?.addEventListener('click', () => { closeDataDropdown(); exportToCSV(); });
            document.getElementById('exportIcsBtn')?.addEventListener('click', () => { closeDataDropdown(); exportToICS(); });
            document.getElementById('exportJsonBtn')?.addEventListener('click', () => { closeDataDropdown(); exportToJSON(); });
            document.getElementById('saveLocalBtn')?.addEventListener('click', () => {
                closeDataDropdown();
                persistLocalChanges(true);
                renderAll();
                S.showToast('已保存到浏览器本地存储', 'success');
            });
            document.getElementById('loadLocalBtn')?.addEventListener('click', () => {
                closeDataDropdown();
                const saved = localStorage.getItem(S.STORAGE_KEY);
                if (!saved) { S.showToast('未找到本地保存的数据', 'warning'); return; }
                if (!confirm('加载本地存储将覆盖当前编辑列表，是否继续？')) return;
                try {
                    const parsed = JSON.parse(saved);
                    if (!Array.isArray(parsed)) throw new Error('格式无效');
                    assetStore = parsed.map(normalizeAsset);
                    state.isLocalModified = true;
                    localStorage.setItem(S.STORAGE_MODIFIED_KEY, 'true');
                    populateProviderFilter();
                    renderAll();
                    S.showToast(`已加载 ${assetStore.length} 条本地数据`, 'success');
                } catch (err) {
                    S.showToast('加载失败：' + err.message, 'error');
                }
            });
            document.getElementById('resetDefaultBtn')?.addEventListener('click', () => {
                closeDataDropdown();
                if (!confirm('确定要清除本地修改，恢复为 data.js 默认数据吗？')) return;
                localStorage.removeItem(S.STORAGE_MODIFIED_KEY);
                assetStore = S.initialAssetsSnapshot.map(normalizeAsset);
                state.isLocalModified = false;
                populateProviderFilter();
                renderAll();
                S.showToast('已恢复为 data.js 默认数据', 'info');
            });

            document.getElementById('genHashBtn')?.addEventListener('click', async () => {
                closeDataDropdown();
                const rawPwd = prompt('请输入要设置的新管理员密码（将生成 SHA-256 哈希，不会明文保存）：');
                if (!rawPwd) return;
                const hash = await sha256Hex(rawPwd);
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    try {
                        await navigator.clipboard.writeText(hash);
                        S.showToast('SHA-256 哈希已复制到剪贴板，请替换 admin.js 中的 passwordHash', 'success');
                        return;
                    } catch {
                        // fallback to prompt
                    }
                }
                prompt('请复制以下 SHA-256 哈希，替换 admin.js 中的 passwordHash：', hash);
            });

            const jsonFileInput = document.getElementById('jsonFileInput');
            document.getElementById('importJsonBtn')?.addEventListener('click', () => {
                closeDataDropdown();
                if (jsonFileInput) { jsonFileInput.value = ''; jsonFileInput.click(); }
            });
            jsonFileInput?.addEventListener('change', e => {
                const file = e.target.files && e.target.files[0];
                if (file) handleImportJSON(file);
            });

            document.getElementById('logoutBtn')?.addEventListener('click', () => {
                clearAuthenticatedUser();
                switchAuthUI(null);
                S.showToast('已退出管理员登录', 'info');
            });

            document.getElementById('themeToggleBtn')?.addEventListener('click', () => S.toggleTheme());

            document.addEventListener('keydown', e => {
                const tag = document.activeElement?.tagName;
                const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
                if (e.key === '/' && !isTyping) {
                    e.preventDefault();
                    searchInput?.focus();
                } else if (e.key === 'Escape') {
                    const dp = document.getElementById('customDatePicker');
                    if (dp && !dp.hidden) {
                        closeDatePicker();
                    } else {
                        closeAssetModal();
                        closeDataDropdown();
                    }
                }
            });
        }

        await S.fetchLiveRates(false);
        renderAll();
    }

    // =========================================================================
    // 登录页事件与入口
    // =========================================================================
    function initLoginEvents() {
        const loginForm = document.getElementById('loginForm');
        const loginError = document.getElementById('loginError');
        const userInput = document.getElementById('loginUsername');
        const pwdInput = document.getElementById('loginPassword');
        const togglePwdBtn = document.getElementById('togglePwdBtn');

        togglePwdBtn?.addEventListener('click', () => {
            if (!pwdInput) return;
            pwdInput.type = pwdInput.type === 'password' ? 'text' : 'password';
        });

        document.getElementById('loginThemeBtn')?.addEventListener('click', () => S.toggleTheme());

        loginForm?.addEventListener('submit', async e => {
            e.preventDefault();
            const username = (userInput?.value || '').trim();
            const password = pwdInput?.value || '';
            const inputHash = await sha256Hex(password);

            const matched = ADMIN_ACCOUNTS.find(acc => acc.username === username && acc.passwordHash === inputHash);
            if (!matched) {
                if (loginError) {
                    loginError.textContent = '账号或密码不正确，请重试';
                    loginError.hidden = false;
                }
                pwdInput?.focus();
                return;
            }

            if (loginError) loginError.hidden = true;
            setAuthenticatedUser(matched.username);
            if (pwdInput) pwdInput.value = '';
            switchAuthUI(matched.username);
            S.showToast(`欢迎回来，${matched.username}`, 'success');
        });
    }

    function init() {
        initLoginEvents();
        const user = getAuthenticatedUser();
        switchAuthUI(user);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
