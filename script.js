(() => {
    'use strict';

    const S = window.CloudAssetsShared;
    const PRIVACY = S.PUBLIC_PRIVACY_CONFIG || { hidePrice: false, hideNotes: false, hideLinks: false };

    let assetStore = [];
    let chartInstance = null;
    let forecastChartInstance = null;

    function getInitialViewMode() {
        const saved = localStorage.getItem(S.STORAGE_VIEW_KEY);
        if (saved === 'cards' || saved === 'table') return saved;
        return window.innerWidth <= 768 ? 'cards' : 'table';
    }

    const state = {
        search: '',
        statusFilter: 'all',
        categoryFilter: 'all',
        providerFilter: 'all',
        cycleFilter: 'all',
        sortKey: null,
        sortDir: 0,
        viewMode: getInitialViewMode(),
    };

    // =========================================================================
    // 数据过滤与排序
    // =========================================================================
    function getBaseFilteredData() {
        const q = state.search.trim().toLowerCase();
        return assetStore.filter(a => {
            const cat = S.getAssetCategory(a);
            const matchSearch = !q ||
                (a.name && a.name.toLowerCase().includes(q)) ||
                cat.toLowerCase().includes(q) ||
                (a.provider && a.provider.toLowerCase().includes(q)) ||
                (a.notes && a.notes.toLowerCase().includes(q));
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
        if (!state.sortKey || state.sortDir === 0) {
            sorted.sort((a, b) => S.calculateRemainingDays(a.expirationDate) - S.calculateRemainingDays(b.expirationDate));
        } else if (state.sortKey === 'cycle') {
            sorted.sort((a, b) => {
                const ca = S.parsePrice(a.renewalPrice);
                const cb = S.parsePrice(b.renewalPrice);
                const diff = ca.cycleOrder - cb.cycleOrder;
                if (diff !== 0) return state.sortDir === 1 ? diff : -diff;
                return ca.value - cb.value;
            });
        } else if (state.sortKey === 'price') {
            sorted.sort((a, b) => {
                const pa = S.parsePrice(a.renewalPrice);
                const pb = S.parsePrice(b.renewalPrice);
                if (pa.isFree && pb.isFree) return 0;
                if (pa.isFree) return state.sortDir === 1 ? -1 : 1;
                if (pb.isFree) return state.sortDir === 1 ? 1 : -1;
                return state.sortDir === 1 ? pa.value - pb.value : pb.value - pa.value;
            });
        } else if (state.sortKey === 'exp') {
            sorted.sort((a, b) => {
                const da = new Date(a.expirationDate) - new Date(b.expirationDate);
                return state.sortDir === 1 ? da : -da;
            });
        } else if (state.sortKey === 'next') {
            sorted.sort((a, b) => {
                const da = new Date(a.nextRenewalDate) - new Date(b.nextRenewalDate);
                return state.sortDir === 1 ? da : -da;
            });
        } else if (state.sortKey === 'remain') {
            sorted.sort((a, b) => {
                const da = S.calculateRemainingDays(a.expirationDate) - S.calculateRemainingDays(b.expirationDate);
                return state.sortDir === 1 ? da : -da;
            });
        }

        return sorted;
    }

    function countStatuses(data) {
        const counts = { total: data.length, normal: 0, warning: 0, danger: 0, expired: 0 };
        data.forEach(a => {
            const st = S.getStatusInfo(S.calculateRemainingDays(a.expirationDate)).key;
            counts[st]++;
        });
        return counts;
    }

    // =========================================================================
    // 渲染函数
    // =========================================================================
    function populateFilterSelects() {
        const catSelect = document.getElementById('categoryFilter');
        if (catSelect) {
            const categories = [...new Set(assetStore.map(a => S.getAssetCategory(a)))];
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

        const select = document.getElementById('providerFilter');
        if (!select) return;
        const providers = [...new Set(assetStore.map(a => a.provider).filter(Boolean))].sort();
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

    function renderStats(baseData) {
        const container = document.getElementById('statsCards');
        if (!container) return;

        const c = countStatuses(baseData);
        const cards = [
            {
                key: 'all',
                label: '总资产数',
                value: c.total,
                sub: '全部云资源',
                icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>`
            },
            {
                key: 'normal',
                label: '运行正常',
                value: c.normal,
                sub: '> 30 天',
                icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`
            },
            {
                key: 'warning',
                label: '即将到期',
                value: c.warning,
                sub: '7 ~ 30 天',
                icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`
            },
            {
                key: 'danger',
                label: '急需续费',
                value: c.danger,
                sub: '7 天内到期',
                icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`
            },
            {
                key: 'expired',
                label: '已过期',
                value: c.expired,
                sub: '需及时处理',
                icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`
            }
        ];

        container.innerHTML = cards.map(card => `
            <button type="button" class="stat-card ${state.statusFilter === card.key ? 'active' : ''}" data-status="${card.key}" aria-pressed="${state.statusFilter === card.key}">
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

    function renderChartAndBreakdown(baseData) {
        const c = countStatuses(baseData);
        const centerNum = document.querySelector('#chartCenterLabel .chart-center-num');
        if (centerNum) centerNum.textContent = c.total;

        // 资产类型摘要（按实际分类动态统计，点击可切换筛选）
        const typeSummaryEl = document.getElementById('typeSummary');
        if (typeSummaryEl) {
            const catMap = new Map();
            assetStore.forEach(a => {
                const cat = S.getAssetCategory(a);
                catMap.set(cat, (catMap.get(cat) || 0) + 1);
            });
            const entries = [...catMap.entries()].sort((a, b) => b[1] - a[1]);
            typeSummaryEl.innerHTML = entries.map(([cat, count]) => `
                <button type="button" class="type-chip tabular-nums ${state.categoryFilter === cat ? 'active' : ''}" data-category="${S.escapeHtml(cat)}" title="点击筛选「${S.escapeHtml(cat)}」">
                    ${S.escapeHtml(cat)} ${count}
                </button>
            `).join('');
        }

        // 自定义图例
        const legendEl = document.getElementById('chartLegend');
        if (legendEl) {
            const items = [
                { key: 'normal', label: '正常', count: c.normal, dot: 'dot-normal' },
                { key: 'warning', label: '即将到期', count: c.warning, dot: 'dot-warning' },
                { key: 'danger', label: '急需续费', count: c.danger, dot: 'dot-danger' },
                { key: 'expired', label: '已过期', count: c.expired, dot: 'dot-expired' }
            ];
            legendEl.innerHTML = items.map(item => {
                const pct = c.total > 0 ? Math.round((item.count / c.total) * 100) : 0;
                return `
                    <div class="legend-item" data-status="${item.key}" title="点击筛选「${item.label}」">
                        <span class="legend-left"><span class="dot ${item.dot}"></span>${item.label}</span>
                        <span class="legend-right">
                            <span class="legend-count tabular-nums">${item.count}</span>
                            <span class="legend-pct tabular-nums">${pct}%</span>
                        </span>
                    </div>
                `;
            }).join('');
        }

        // 服务商费用/数量分布条
        const breakdownEl = document.getElementById('providerBreakdown');
        if (breakdownEl) {
            const map = new Map();
            let totalYearly = 0;
            baseData.forEach(a => {
                const key = a.provider || '未分类';
                const p = S.parsePrice(a.renewalPrice);
                const cost = Number.isFinite(p.value) ? p.value : 0;
                totalYearly += cost;
                const entry = map.get(key) || { count: 0, yearly: 0 };
                entry.count++;
                entry.yearly += cost;
                map.set(key, entry);
            });

            const topProviders = [...map.entries()]
                .sort((a, b) => (b[1].yearly - a[1].yearly) || (b[1].count - a[1].count))
                .slice(0, 4);

            if (topProviders.length === 0) {
                breakdownEl.innerHTML = '';
            } else {
                const rowsHtml = topProviders.map(([name, info]) => {
                    const pct = (!PRIVACY.hidePrice && totalYearly > 0)
                        ? Math.max(Math.round((info.yearly / totalYearly) * 100), 4)
                        : Math.max(Math.round((info.count / baseData.length) * 100), 6);
                    const valText = PRIVACY.hidePrice
                        ? `${info.count} 项`
                        : `${info.count} 项 · ¥${Math.round(info.yearly).toLocaleString('zh-CN')}/年`;
                    return `
                        <div class="provider-bar-row">
                            <span class="provider-bar-name" title="${S.escapeHtml(name)}">${S.escapeHtml(name)}</span>
                            <div class="provider-bar-track">
                                <div class="provider-bar-fill" style="width: ${pct}%"></div>
                            </div>
                            <span class="provider-bar-val tabular-nums">${valText}</span>
                        </div>
                    `;
                }).join('');

                breakdownEl.innerHTML = `
                    <div class="provider-breakdown-title">
                        <span>${PRIVACY.hidePrice ? '主要服务商资产分布' : '主要服务商年化成本占比'}</span>
                        <span class="tabular-nums">Top ${topProviders.length}</span>
                    </div>
                    <div class="provider-bars">${rowsHtml}</div>
                `;
            }
        }

        // Chart.js 环形图
        const canvas = document.getElementById('statusChart');
        if (!canvas || typeof window.Chart === 'undefined') return;

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const surfaceColor = isDark ? '#111827' : '#ffffff';
        const hasData = c.total > 0;
        const chartData = hasData ? [c.normal, c.warning, c.danger, c.expired] : [1];
        const chartColors = hasData
            ? ['#10b981', '#f59e0b', '#ef4444', '#64748b']
            : [isDark ? '#1f2937' : '#e2e8f0'];

        if (chartInstance) chartInstance.destroy();

        chartInstance = new window.Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: hasData ? ['正常', '即将到期', '急需续费', '已过期'] : ['暂无数据'],
                datasets: [{
                    data: chartData,
                    backgroundColor: chartColors,
                    borderColor: surfaceColor,
                    borderWidth: 3,
                    hoverOffset: hasData ? 5 : 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '72%',
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        enabled: hasData,
                        backgroundColor: isDark ? '#1e293b' : '#0f172a',
                        titleColor: '#f8fafc',
                        bodyColor: '#e2e8f0',
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: {
                            label: ctx => ` ${ctx.label}: ${ctx.raw} 项`
                        }
                    }
                }
            }
        });
    }

    function renderInsights(baseData) {
        const metricsEl = document.getElementById('costMetrics');
        const listEl = document.getElementById('priorityList');
        const countEl = document.getElementById('priorityCount');
        const ratesInfoEl = document.getElementById('ratesInfo');

        if (ratesInfoEl) {
            ratesInfoEl.textContent = S.getRatesSummaryText();
        }

        if (!metricsEl || !listEl) return;

        let yearlyTotal = 0;
        let activeCount = 0;
        baseData.forEach(a => {
            const p = S.parsePrice(a.renewalPrice);
            if (Number.isFinite(p.value)) yearlyTotal += p.value;
            if (S.calculateRemainingDays(a.expirationDate) >= 0) activeCount++;
        });

        const monthlyAvg = yearlyTotal / 12;

        metricsEl.innerHTML = `
            <div class="cost-box">
                <div class="cost-box-label">预估年均续费</div>
                <div class="cost-box-value tabular-nums">${PRIVACY.hidePrice ? '***' : `¥${yearlyTotal.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}`}</div>
            </div>
            <div class="cost-box">
                <div class="cost-box-label">折合月均支出</div>
                <div class="cost-box-value tabular-nums">${PRIVACY.hidePrice ? '***' : `¥${monthlyAvg.toLocaleString('zh-CN', { maximumFractionDigits: 1 })}`}</div>
            </div>
            <div class="cost-box">
                <div class="cost-box-label">有效运行中</div>
                <div class="cost-box-value tabular-nums">${activeCount} / ${baseData.length}</div>
            </div>
        `;

        const attentionItems = baseData
            .map(a => ({ asset: a, days: S.calculateRemainingDays(a.expirationDate) }))
            .filter(item => item.days <= 30)
            .sort((a, b) => a.days - b.days);

        if (countEl) {
            countEl.textContent = attentionItems.length > 0 ? `共 ${attentionItems.length} 项需关注` : '状态良好';
        }

        if (attentionItems.length === 0) {
            listEl.innerHTML = `<div class="priority-empty">所有资产均在安全有效期内，暂无紧急续费项</div>`;
            return;
        }

        listEl.innerHTML = attentionItems.slice(0, 4).map(({ asset, days }) => {
            const st = S.getStatusInfo(days);
            const pricePart = PRIVACY.hidePrice ? '价格已隐藏' : S.escapeHtml(asset.renewalPrice);
            const linkHtml = PRIVACY.hideLinks
                ? `<span class="link-hidden-tag">已隐藏</span>`
                : `<a href="${S.escapeHtml(asset.link || '#')}" target="_blank" rel="noopener noreferrer" class="priority-link">前往续费</a>`;
            return `
                <div class="priority-item">
                    <div class="priority-info">
                        <span class="dot ${st.dotClass}"></span>
                        <div style="min-width: 0;">
                            <div class="priority-name" title="${S.escapeHtml(asset.name)}">${S.escapeHtml(asset.name)}</div>
                            <div class="priority-meta">${S.escapeHtml(asset.provider)} · ${pricePart}</div>
                        </div>
                    </div>
                    <div class="priority-right">
                        <span class="priority-days ${st.daysClass} tabular-nums">${S.formatRemainingDays(days)}</span>
                        ${linkHtml}
                    </div>
                </div>
            `;
        }).join('');
    }

    function renderForecastChart(baseData) {
        const canvas = document.getElementById('forecastChart');
        const canvasWrap = document.getElementById('forecastCanvasWrap');
        const privacyNote = document.getElementById('forecastPrivacyNote');
        const totalBadge = document.getElementById('forecastTotalBadge');

        if (PRIVACY.hidePrice) {
            if (canvasWrap) canvasWrap.hidden = true;
            if (privacyNote) privacyNote.hidden = false;
            if (totalBadge) totalBadge.textContent = '已脱敏';
            if (forecastChartInstance) { forecastChartInstance.destroy(); forecastChartInstance = null; }
            return;
        }

        if (canvasWrap) canvasWrap.hidden = false;
        if (privacyNote) privacyNote.hidden = true;

        const buckets = S.compute12MonthForecast(baseData);
        const total12m = buckets.reduce((sum, b) => sum + b.totalCny, 0);
        if (totalBadge) {
            totalBadge.textContent = `未来 12 个月合计 ≈ ¥${Math.round(total12m).toLocaleString('zh-CN')}`;
        }

        if (!canvas || typeof window.Chart === 'undefined') return;

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.07)';
        const tickColor = isDark ? '#94a3b8' : '#64748b';
        const barColor = isDark ? 'rgba(99, 102, 241, 0.85)' : 'rgba(79, 70, 229, 0.85)';
        const barHover = isDark ? '#818cf8' : '#4338ca';

        if (forecastChartInstance) forecastChartInstance.destroy();

        forecastChartInstance = new window.Chart(canvas, {
            type: 'bar',
            data: {
                labels: buckets.map(b => b.label),
                datasets: [{
                    label: '预计续费 (CNY)',
                    data: buckets.map(b => Math.round(b.totalCny)),
                    backgroundColor: barColor,
                    hoverBackgroundColor: barHover,
                    borderRadius: 6,
                    maxBarThickness: 36,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: tickColor, font: { size: 12 } }
                    },
                    y: {
                        beginAtZero: true,
                        grid: { color: gridColor },
                        ticks: {
                            color: tickColor,
                            font: { size: 11 },
                            callback: v => `¥${v}`
                        }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: isDark ? '#1e293b' : '#0f172a',
                        titleColor: '#f8fafc',
                        bodyColor: '#e2e8f0',
                        padding: 12,
                        cornerRadius: 8,
                        callbacks: {
                            title: items => {
                                const idx = items[0]?.dataIndex ?? 0;
                                return `${buckets[idx].key} 预计续费`;
                            },
                            label: ctx => ` 合计：¥${Number(ctx.raw).toLocaleString('zh-CN')}`,
                            afterBody: items => {
                                const idx = items[0]?.dataIndex ?? 0;
                                const list = buckets[idx].items;
                                if (!list || list.length === 0) return [' 无计划续费资产'];
                                return list.slice(0, 6).map(it => ` • ${it.name} (${it.original})`);
                            }
                        }
                    }
                }
            }
        });
    }

    function renderList(displayData) {
        const tableContainer = document.getElementById('tableContainer');
        const tbody = document.querySelector('#assetsTable tbody');
        const cardsGrid = document.getElementById('cardsGrid');
        const emptyState = document.getElementById('emptyState');
        const resultCount = document.getElementById('resultCount');

        if (resultCount) resultCount.textContent = `显示 ${displayData.length} 项`;

        if (displayData.length === 0) {
            if (tableContainer) tableContainer.hidden = true;
            if (cardsGrid) cardsGrid.hidden = true;
            if (emptyState) emptyState.hidden = false;
            return;
        }

        if (emptyState) emptyState.hidden = true;

        const externalIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/></svg>`;

        if (state.viewMode === 'cards') {
            if (tableContainer) tableContainer.hidden = true;
            if (cardsGrid) {
                cardsGrid.hidden = false;
                cardsGrid.innerHTML = displayData.map(asset => {
                    const days = S.calculateRemainingDays(asset.expirationDate);
                    const st = S.getStatusInfo(days);
                    const pct = S.getUrgencyPercent(days, asset.renewalPrice);
                    const notes = PRIVACY.hideNotes ? '仅管理员可见' : (asset.notes || '暂无备注');
                    const priceMain = PRIVACY.hidePrice ? '***' : S.escapeHtml(asset.renewalPrice);
                    const priceSub = PRIVACY.hidePrice ? S.parseBillingCycle(asset.renewalPrice).cycleLabel : S.formatCnySubLabel(asset.renewalPrice);
                    const actionHtml = PRIVACY.hideLinks
                        ? `<span class="link-hidden-tag">链接已隐藏</span>`
                        : `<a href="${S.escapeHtml(asset.link || '#')}" target="_blank" rel="noopener noreferrer" class="action-btn"><span>前往续费</span>${externalIcon}</a>`;

                    return `
                        <article class="asset-card ${st.rowClass}">
                            <div class="asset-card-head">
                                <div class="asset-card-title-wrap">
                                    <span class="asset-type-icon">${S.getAssetIconSvg(asset)}</span>
                                    <div style="min-width: 0;">
                                        <div class="asset-card-name" title="${S.escapeHtml(asset.name)}">${S.escapeHtml(asset.name)}</div>
                                        <div class="asset-card-sub">
                                            <span>${S.escapeHtml(S.getAssetCategory(asset))}</span>
                                            <span>·</span>
                                            <span>${S.escapeHtml(asset.provider)}</span>
                                            <span>·</span>
                                            <span class="asset-card-price tabular-nums">${priceMain}</span>
                                        </div>
                                        <div class="price-sub tabular-nums">${S.escapeHtml(priceSub)}</div>
                                    </div>
                                </div>
                                <span class="status-badge ${st.badgeClass}">
                                    <span class="dot ${st.dotClass}"></span>${st.text}
                                </span>
                            </div>

                            <div class="asset-card-progress">
                                <div class="asset-card-progress-top">
                                    <span class="days-cell-text ${st.daysClass} tabular-nums">${S.formatRemainingDays(days)}</span>
                                    <span class="tabular-nums" style="color: var(--text-muted); font-size: 0.76rem;">到期 ${S.escapeHtml(asset.expirationDate)}</span>
                                </div>
                                <div class="urgency-track">
                                    <div class="urgency-fill ${st.urgencyClass}" style="width: ${pct}%"></div>
                                </div>
                                <div class="asset-card-dates">
                                    <span>下次续费：${S.escapeHtml(asset.nextRenewalDate || '—')}</span>
                                </div>
                            </div>

                            <div class="asset-card-notes" title="${S.escapeHtml(notes)}">备注：${S.escapeHtml(notes)}</div>

                            <div class="asset-card-footer">
                                <span class="provider-badge">${S.escapeHtml(asset.provider)}</span>
                                ${actionHtml}
                            </div>
                        </article>
                    `;
                }).join('');
            }
        } else {
            if (cardsGrid) cardsGrid.hidden = true;
            if (tableContainer) tableContainer.hidden = false;
            if (tbody) {
                tbody.innerHTML = displayData.map(asset => {
                    const days = S.calculateRemainingDays(asset.expirationDate);
                    const st = S.getStatusInfo(days);
                    const pct = S.getUrgencyPercent(days, asset.renewalPrice);
                    const notes = PRIVACY.hideNotes ? '仅管理员可见' : (asset.notes || '—');
                    const priceMain = PRIVACY.hidePrice ? '***' : S.escapeHtml(asset.renewalPrice);
                    const priceSub = PRIVACY.hidePrice ? S.parseBillingCycle(asset.renewalPrice).cycleLabel : S.formatCnySubLabel(asset.renewalPrice);
                    const actionHtml = PRIVACY.hideLinks
                        ? `<span class="link-hidden-tag">已隐藏</span>`
                        : `<a href="${S.escapeHtml(asset.link || '#')}" target="_blank" rel="noopener noreferrer" class="action-btn"><span>前往续费</span>${externalIcon}</a>`;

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
                                <div>${priceMain}</div>
                                <div class="price-sub">${S.escapeHtml(priceSub)}</div>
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
                            <td>
                                <span class="status-badge ${st.badgeClass}">
                                    <span class="dot ${st.dotClass}"></span>${st.text}
                                </span>
                            </td>
                            <td class="notes-cell" title="${S.escapeHtml(notes)}">${S.escapeHtml(notes)}</td>
                            <td class="col-action">${actionHtml}</td>
                        </tr>
                    `;
                }).join('');
            }
        }
    }

    function updateFilterPillsUI() {
        document.querySelectorAll('#statusPills .pill').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.status === state.statusFilter);
        });
    }

    function updateViewSwitcherUI() {
        document.querySelectorAll('.view-switcher .view-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.view === state.viewMode);
        });
    }

    function updateSortIndicatorsUI() {
        document.querySelectorAll('#assetsTable th.sortable').forEach(th => {
            const key = th.dataset.sort;
            const indicator = th.querySelector('.sort-indicator');
            const isActive = state.sortKey === key && state.sortDir !== 0;
            th.classList.toggle('sort-active', isActive);
            if (indicator) {
                indicator.textContent = isActive ? (state.sortDir === 1 ? '▲' : '▼') : '↕';
            }
        });

        const sortSelect = document.getElementById('sortSelect');
        if (sortSelect) {
            const val = (!state.sortKey || state.sortDir === 0)
                ? 'default'
                : `${state.sortKey}-${state.sortDir === 1 ? 'asc' : 'desc'}`;
            const hasOption = [...sortSelect.options].some(o => o.value === val);
            sortSelect.value = hasOption ? val : 'default';
        }
    }

    function renderAll() {
        const baseData = getBaseFilteredData();
        const displayData = getDisplayData();
        renderStats(baseData);
        renderChartAndBreakdown(baseData);
        renderInsights(baseData);
        renderForecastChart(baseData);
        renderList(displayData);
        updateFilterPillsUI();
        updateViewSwitcherUI();
        updateSortIndicatorsUI();
    }

    // =========================================================================
    // 访问者本地时钟 & 导出 CSV
    // =========================================================================
    function initClock() {
        const timeEl = document.getElementById('currentTime');
        const tzTag = document.getElementById('timezoneTag');
        const clockPill = document.getElementById('clockPill');
        const { utcStr, tzName } = S.getVisitorTimezoneLabel();

        if (tzTag) tzTag.textContent = utcStr;
        if (clockPill && tzName) clockPill.title = `访问者本地时间（${tzName} / ${utcStr}）`;

        const tick = () => {
            if (timeEl) timeEl.textContent = S.formatVisitorClock(new Date());
        };
        tick();
        setInterval(tick, 1000);
    }

    function exportToCSV() {
        const headers = ['名称', '分类', '提供商', '续费价格', '到期时间', '下次续费时间', '剩余天数', '状态', '备注', '续费链接'];
        const rows = assetStore.map(a => {
            const d = S.calculateRemainingDays(a.expirationDate);
            const s = S.getStatusInfo(d).text;
            return [
                a.name,
                S.getAssetCategory(a),
                a.provider,
                PRIVACY.hidePrice ? '***' : a.renewalPrice,
                a.expirationDate,
                a.nextRenewalDate,
                d,
                s,
                PRIVACY.hideNotes ? '' : (a.notes || ''),
                PRIVACY.hideLinks ? '' : a.link
            ];
        });
        const csv = [headers, ...rows]
            .map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
            .join('\n');

        S.downloadFile('\uFEFF' + csv, `云资产_${S.formatDateYMD(new Date())}.csv`, 'text/csv;charset=utf-8;');
        S.showToast(`已导出 ${assetStore.length} 条 CSV 记录`, 'success');
    }

    function exportToICS() {
        const { content, count } = S.generateICSContent(assetStore, PRIVACY);
        if (count === 0) {
            S.showToast('当前没有需要按期续费的资产可导出', 'warning');
            return;
        }
        S.downloadFile(content, `云资产到期提醒_${S.formatDateYMD(new Date())}.ics`, 'text/calendar;charset=utf-8;');
        S.showToast(`已导出 ${count} 条日历提醒（含提前 7 天 / 1 天提醒）`, 'success');
    }

    // =========================================================================
    // 事件绑定与初始化
    // =========================================================================
    function setStatusFilter(statusKey) {
        state.statusFilter = (state.statusFilter === statusKey && statusKey !== 'all') ? 'all' : statusKey;
        renderAll();
    }

    function bindEvents() {
        const searchInput = document.getElementById('searchInput');
        const clearSearchBtn = document.getElementById('clearSearchBtn');
        const searchKbd = document.getElementById('searchKbd');

        function syncSearchAccessoryUI() {
            const hasText = Boolean(state.search);
            if (clearSearchBtn) clearSearchBtn.hidden = !hasText;
            if (searchKbd) searchKbd.hidden = hasText;
        }

        searchInput?.addEventListener('input', () => {
            state.search = searchInput.value;
            syncSearchAccessoryUI();
            renderAll();
        });

        clearSearchBtn?.addEventListener('click', () => {
            state.search = '';
            if (searchInput) {
                searchInput.value = '';
                searchInput.focus();
            }
            syncSearchAccessoryUI();
            renderAll();
        });

        document.getElementById('categoryFilter')?.addEventListener('change', e => {
            state.categoryFilter = e.target.value;
            renderAll();
        });

        document.getElementById('typeSummary')?.addEventListener('click', e => {
            const chip = e.target.closest('.type-chip');
            if (chip && chip.dataset.category) {
                const cat = chip.dataset.category;
                state.categoryFilter = state.categoryFilter === cat ? 'all' : cat;
                const catSelect = document.getElementById('categoryFilter');
                if (catSelect) catSelect.value = state.categoryFilter;
                renderAll();
            }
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
            const val = e.target.value;
            if (val === 'default') {
                state.sortKey = null;
                state.sortDir = 0;
            } else {
                const [key, dir] = val.split('-');
                state.sortKey = key;
                state.sortDir = dir === 'asc' ? 1 : 2;
            }
            renderAll();
        });

        document.getElementById('statsCards')?.addEventListener('click', e => {
            const card = e.target.closest('.stat-card');
            if (card && card.dataset.status) setStatusFilter(card.dataset.status);
        });

        document.getElementById('statusPills')?.addEventListener('click', e => {
            const pill = e.target.closest('.pill');
            if (pill && pill.dataset.status) {
                state.statusFilter = pill.dataset.status;
                renderAll();
            }
        });

        document.getElementById('chartLegend')?.addEventListener('click', e => {
            const item = e.target.closest('.legend-item');
            if (item && item.dataset.status) setStatusFilter(item.dataset.status);
        });

        document.querySelectorAll('.view-switcher .view-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                state.viewMode = btn.dataset.view === 'cards' ? 'cards' : 'table';
                localStorage.setItem(S.STORAGE_VIEW_KEY, state.viewMode);
                renderAll();
            });
        });

        document.querySelectorAll('#assetsTable th.sortable').forEach(th => {
            th.addEventListener('click', () => {
                const key = th.dataset.sort;
                if (state.sortKey !== key) {
                    state.sortKey = key;
                    state.sortDir = 1;
                } else {
                    state.sortDir = (state.sortDir + 1) % 3;
                    if (state.sortDir === 0) state.sortKey = null;
                }
                renderAll();
            });
        });

        document.getElementById('resetFiltersBtn')?.addEventListener('click', () => {
            state.search = '';
            state.statusFilter = 'all';
            state.categoryFilter = 'all';
            state.providerFilter = 'all';
            state.cycleFilter = 'all';
            state.sortKey = null;
            state.sortDir = 0;
            if (searchInput) searchInput.value = '';
            const catF = document.getElementById('categoryFilter');
            if (catF) catF.value = 'all';
            const pf = document.getElementById('providerFilter');
            if (pf) pf.value = 'all';
            const cf = document.getElementById('cycleFilter');
            if (cf) cf.value = 'all';
            const ss = document.getElementById('sortSelect');
            if (ss) ss.value = 'default';
            syncSearchAccessoryUI();
            renderAll();
        });

        document.getElementById('exportCsvBtn')?.addEventListener('click', exportToCSV);
        document.getElementById('exportIcsBtn')?.addEventListener('click', exportToICS);

        // 仅当用户未手动锁定视图偏好时，在跨越移动端断点时自动切换最佳视图
        window.addEventListener('resize', () => {
            if (localStorage.getItem(S.STORAGE_VIEW_KEY)) return;
            const autoMode = window.innerWidth <= 768 ? 'cards' : 'table';
            if (state.viewMode !== autoMode) {
                state.viewMode = autoMode;
                renderAll();
            }
        });

        const manualRefreshBtn = document.getElementById('manualRefreshBtn');
        manualRefreshBtn?.addEventListener('click', async () => {
            manualRefreshBtn.classList.remove('spinning');
            void manualRefreshBtn.offsetWidth;
            manualRefreshBtn.classList.add('spinning');
            assetStore = S.loadAssetsFromSource().list;
            populateFilterSelects();
            await S.fetchLiveRates(true);
            renderAll();
            S.showToast('已刷新资产状态与实时汇率', 'info');
        });

        document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
            S.toggleTheme(() => {
                const base = getBaseFilteredData();
                renderChartAndBreakdown(base);
                renderForecastChart(base);
            });
        });

        window.addEventListener('chartjs:loaded', () => {
            const base = getBaseFilteredData();
            renderChartAndBreakdown(base);
            renderForecastChart(base);
        });

        document.addEventListener('keydown', e => {
            const tag = document.activeElement?.tagName;
            const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
            if (e.key === '/' && !isTyping) {
                e.preventDefault();
                searchInput?.focus();
            } else if (e.key === 'Escape' && document.activeElement === searchInput) {
                searchInput.blur();
            }
        });
    }

    async function init() {
        assetStore = S.loadAssetsFromSource().list;
        populateFilterSelects();
        bindEvents();
        initClock();
        renderAll();

        // 异步获取实时 / 每日汇率，获取完成后自动刷新预算与服务商占比
        await S.fetchLiveRates(false);
        renderAll();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
