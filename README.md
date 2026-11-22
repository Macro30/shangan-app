# 上岸 · 个人负债还款管理 App

一款**纯本地离线**的移动端负债还款管理工具。不需要登录注册、不依赖任何后端接口与云同步，所有数据仅保存在用户手机本地（AsyncStorage），隐私安全。

应用名称统一为「上岸」，目标平台为 **Android**，包名：`com.shangan.debttracker`。

---

## 功能列表

### 首页 · 数据总览
- 关键指标卡片：总负债、本月应还、本月已还、累计已付利息
- 图表（react-native-svg 轻量手绘）：负债余额逐月下降曲线、各笔债务占比
- 本月待还债务清单，按还款日排序

### 债务管理
- 新增 / 编辑 / 删除多笔负债
- 字段：债务名称、债务类型（信用卡 / 网贷 / 消费分期 / 房贷 / 车贷 / 亲友借款 / 其他）、当前剩余本金、年化利率、每期最低还款额、账单日、还款日、起始日期、备注
- 列表支持按剩余本金 / 利率 / 还款日排序，支持按类型筛选
- 表单输入校验：金额必须为正数、利率 0-100、日期合法

### 还款计划
- 根据全部债务自动生成按月还款计划表，展示每月应还总额、利息、本金
- 支持两种策略一键切换：
  - **雪球法**：优先结清余额最小的债务
  - **雪崩法**：优先偿还利率最高的债务
- 切换后重新计算并展示：预计总利息、预计全部结清时间、每月需还总额
- 可设置每月可用于还款的总预算，App 据此自动分配到各笔债务并给出建议还款顺序

### 还款记录
- 记录每次实际还款：日期、金额、对应债务、备注
- 保存后自动扣减对应债务的剩余本金，并刷新所有统计与进度
- 支持查看历史记录、补录、修改、删除

### 单笔债务详情页
- 展示已还本金、已付利息（估算）、还款进度条、按当前利率估算的剩余利息
- **提前还款模拟器**：输入一笔额外还款金额，测算可节省的利息与可提前结清的月数

### 还款日提醒
- 基于本地通知（expo-notifications），支持提前 1 天与当天提醒
- 每笔债务可单独开关

### 数据备份
- 一键导出全部数据为 JSON 文件保存到手机本地
- 支持导入恢复（粘贴 JSON 还原或用文件选择器导入），防止换机丢数据

### 通用体验
- 底部 Tab 导航：首页 / 债务 / 计划 / 记录 / 设置
- 卡片式布局，浅色为主 + 暗色模式适配
- 金额数字使用等宽字体突出显示
- 所有列表提供空状态引导文案
- 金额统一以「元」为单位并保留两位小数，全部计算在前端完成

---

## 技术栈

| 类别 | 技术 |
|------|------|
| 框架 | Expo 54 (React Native) + TypeScript |
| 导航 | expo-router（Stack + 底部 Tabs） |
| 持久化 | @react-native-async-storage/async-storage |
| 本地通知 | expo-notifications |
| 图表 | react-native-svg（轻量手绘，无重型图表库） |
| 文件备份 | expo-file-system / expo-document-picker / expo-sharing |
| 样式 | tailwindcss（Uniwind）+ 设计 tokens（client/global.css） |

项目为 pnpm monorepo，Expo 代码位于 `client/`，Express.js 代码位于 `server/`（本 App 纯本地，未使用后端接口）。

---

## 本地运行

```bash
# 1. 安装依赖（仓库根目录）
pnpm install

# 2. 安装 client 依赖
cd client
npm install   # 或使用 pnpm install
```

### Web 预览

```bash
cd client
npx expo start --web
```

### Android 真机 / 模拟器运行

```bash
cd client
npx expo run:android
```

> 需要本机配置好 Android SDK / 模拟器环境。也可使用 Expo Go 扫码体验：`npx expo start` 后使用 Expo Go 扫描二维码（本地通知等原生能力在 Expo Go 中受支持）。

---

## Android 打包

### 生成开发构建 / 本地预编译

```bash
cd client
npx expo run:android --variant release
```

### EAS Build（云打包）

```bash
# 首次使用需登录 EAS 账号
cd client
npx eas-cli login

# 生成 Android production 构建
npx eas build --platform android --profile production
```

构建配置在 `client/app.config.ts` 中：
- 应用名称：上岸
- Android 包名：`com.shangan.debttracker`
- versionCode：1，versionName：1.0.0

---

## 静态检查

```bash
# 客户端（TS + ESLint）
pnpm -w lint:client

# 全部（含 server）
pnpm -w lint:all
```

---

## 数据说明

- 所有数据保存在本机 AsyncStorage，键为 `debts`、`payments`、`settings` 等
- 导出备份文件为 JSON，可在设置页一键导出 / 导入
- 卸载 App 会清除本地数据，请提前导出备份