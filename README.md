# Cloud Assets Monitor – 云资产到期监控面板

[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

一个**纯静态、零构建、响应式**的云服务器与域名资产监控仪表盘，支持**公开只读展示**与**独立密码保护管理后台**，可直接部署至 GitHub Pages、Cloudflare Pages、Vercel 或任意静态服务器。

---

## 核心特性

- **读写分离架构**：
  - `index.html`：公开监控面板（访客只读，防止恶意篡改）。
  - `admin.html`：独立管理后台（SHA-256 密码哈希校验，支持增删改、一键顺延周期、JSON 导入导出、导出 `data.js`）。
- **每日实时汇率自动换算**：
  - 自动拉取 **美元（USD）、欧元（EUR）、英镑（GBP）** 对人民币的每日汇率（双免费接口自动兜底 + 当日缓存 + 离线参考汇率）。
- **全周期价格解析与区间排序**：
  - 支持 **每月、每季、半年、一年、两年、三年、十年**（兼容阿拉伯数字与中文数字）以及 **免费、长久、永久、一次性**。
  - 自动折算为人民币年化价格，支持按付费周期区间筛选与按周期/年化价格/到期时间排序。
- **多维可视化洞察**：
  - 资产状态环形分布图 + 主要服务商年化成本占比条。
  - **未来 12 个月续费支出预测柱状图**（悬停可查看各月预计续费明细）。
  - 表格视图 / 卡片视图一键切换，带到期紧迫度进度条。
- **访问者本地时间 & 双主题 & PWA**：
  - 实时读取访问者本地时间与时区，按本地日期对齐计算剩余天数。
  - 浅色 / 深色双主题自由切换，支持手机浏览器「添加到主屏幕」（`manifest.json`）。
  - 内置 `robots.txt` 与 `noindex` 防爬虫配置，以及可选的**公开页隐私脱敏模式**。

---

## 文件结构

```text
├── index.html       # 公开监控面板（只读）
├── admin.html       # 管理员登录与资产编辑后台
├── data.js          # 云资产数据文件
├── shared.js        # 公共工具、实时汇率、多周期解析、隐私配置与 12 个月预测
├── script.js        # 主页逻辑
├── admin.js         # 管理后台鉴权（SHA-256）与 CRUD 逻辑
├── style.css        # 浅色/深色主题与响应式样式
├── manifest.json    # PWA 配置
├── robots.txt       # 禁止搜索引擎收录
└── assets/          # 图标等静态资源
```

---

## 快速开始与公网部署前配置

### 1. 修改管理员密码（必做）

管理员账号与密码哈希配置在 `admin.js` 顶部的 `ADMIN_ACCOUNTS` 中（默认占位账号为 `admin`，密码为 `change_me_123`）：

1. 打开 `admin.html` 并登录；
2. 点击右上角 **「数据同步 → 生成新密码 SHA-256 哈希」**（或在浏览器控制台运行 `await genAdminHash('你的新密码')`）；
3. 将生成的哈希值替换 `admin.js` 中的 `passwordHash` 即可。

> 提示：若部署在 Cloudflare Pages，建议额外开启免费的 **Cloudflare Access** 对 `/admin.html` 增加服务端级访问保护。

### 2. 编辑资产数据

方式一：直接编辑 `data.js`：

```js
const assets = [
    {
        name: '香港轻量服务器',
        category: '服务器',             // 可选：服务器 / 域名 / AI订阅 / 软件订阅 / 云服务 / 会员订阅 / 自定义分类
        provider: '阿里云',
        renewalPrice: '¥99/年',        // 支持 ¥ / $ / € / £ 及 每月/每季/半年/2年/3年/10年/免费/长久
        expirationDate: '2027-06-30',
        nextRenewalDate: '2027-06-30',
        notes: '主站服务器',
        link: 'https://account.aliyun.com'
    }
];
```

方式二：登录 `admin.html` 可视化增删改或点击「一键顺延」，然后点击 **「数据同步 → 导出 data.js」** 覆盖仓库中的 `data.js` 并提交部署。

### 3. 开启公开页隐私脱敏（可选）

如果公网页面需要对外展示但不希望暴露金额、备注或控制台链接，打开 `shared.js` 修改顶部的 `PUBLIC_PRIVACY_CONFIG`：

```js
const PUBLIC_PRIVACY_CONFIG = {
    hidePrice: true, // 公开页隐藏价格、预算与 12 个月财务预测
    hideNotes: true, // 公开页隐藏备注
    hideLinks: true, // 公开页隐藏续费链接
};
```

---

## License

[MIT License](./LICENSE)
