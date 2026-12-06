# 职芽 JobSprout · 第一版原型

依据用户提供的 PRD 实现的本地 Next.js 原型。主线：PDF、图片或文字简历 → 自然语言求职偏好 → 公开岗位搜索 → 三维度分析 → 岗位详情 → 针对岗位的简历改写草稿。需求基线见 [PRD v1.1](docs/PRD-v1.1.md)，详细取舍见 [PRD 实现分析](docs/PRD-IMPLEMENTATION.md)。

## 启动

在此目录执行 `npm install`，复制 `.env.example` 为 `.env.local`，设置 `GEMINI_API_KEY`，再执行 `npm run dev`。浏览器访问 `http://localhost:3000`。已有 `.env.local` 的用户不要覆盖它；原有 `APP_ACCESS_CODE` 现在不会使用。请勿将 `.env.local` 提交到 Git。

没有 API Key 时，可点击“先看虚构演示”预览页面。演示岗位、公司与分数均为虚构；不会调用模型。真实匹配使用 `GEMINI_SEARCH_MODEL=gemini-4-live` 的 Live API 搜索公开岗位，再用 `GEMINI_MODEL=gemini-4-hydrogen` 整理结构化结果；简历优化也使用后者。Live 模型不支持结构化输出，因此两个步骤需要分别配置。

### 切换到 DeepSeek

1. 在 [DeepSeek 开放平台](https://platform.deepseek.com/)创建 API Key，确认账户有可用余额。
2. 打开已有的 `.env.local`，保留原来的 Gemini 配置，在末尾加入：

   ```env
   AI_PROVIDER=deepseek
   DEEPSEEK_API_KEY=你的密钥
   DEEPSEEK_MODEL=deepseek-flash
   ```

3. 重启 `npm run dev`，再从页面上传简历、填写偏好并点击匹配。密钥只写在服务器端的 `.env.local`，不要放进页面或提交到 Git。若切回 Gemini，把 `AI_PROVIDER=deepseek` 删除或改为 `AI_PROVIDER=gemini`。

DeepSeek 路径先用模型把偏好转为短搜索词，再调用 DeepSeek Search API 获取真实页面链接，最后用模型生成匹配分析；简历改写也走 DeepSeek。搜索结果只使用带公开链接的页面。Search API 按成功请求计费，模型按 token 计费；本机若设置了 `HTTPS_PROXY`，这条路径也会通过代理访问。

### 本机连接与搜索额度

若浏览器能访问 Google，但 Node.js 请求 Gemini 报连接错误，检查本机是否通过代理访问外网。可在 `.env.local` 设置 `HTTPS_PROXY=http://127.0.0.1:7890`（端口以你电脑的系统代理为准），然后重启 `npm run dev`。普通请求和 Live WebSocket 都在服务器端使用此变量；云端部署不应沿用本机代理地址。

Google 官方将 Gemini 4 Live 的 Google Search Grounding 列为免费层支持，但实际可用额度取决于密钥所属项目。定价页所写的“每月 5,000 次免费搜索请求”位于付费层一栏，免费层没有公布相同的固定月额度。在当前本机密钥上，Live 会话测试在建立阶段返回额度不足。若页面显示此错误，请到 Google AI Studio 查看该项目的 Gemini 4 Live 实际额度。修改求职偏好无法解决额度问题；虚构演示仍可使用。

## 数据与限制

- PDF 最多 10 MB、12 页；单张 PNG、JPG/JPEG 图片最多 10 MB，使用本地中文和英文 OCR 识别。识别后请核对输入框中的文字；扫描版 PDF 如无法提取文字，可上传对应图片或直接粘贴。
- 公开岗位搜索会使用简历与偏好。请先去除不需要发送给 Gemini 的个人信息。
- DeepSeek 使用两组互补搜索词扩大岗位覆盖，最多展示 8 个；只返回带可追溯搜索来源、且简历原文证据通过核对的岗位，因此可能不足 8 个，甚至为 0。
- 推荐潜力分会适度计入可迁移能力，并对模型评分作最多 10 分的温和上调；这是模型估计，不能当作录用概率。来源页可能变化，投递前请核实完整 JD、薪资与招聘状态。
- 历史记录只有用户点击“保存本次结果”才写入本机 `localStorage`，包含简历文字，不跨设备同步；可在页面中清空。
- 页面和接口均不要求访问码。PDF 解析和虚构演示不需要模型密钥；真实检索与改写需要所选服务的服务器端密钥，即 `GEMINI_API_KEY` 或 `DEEPSEEK_API_KEY`。
- 当前没有账号、跨用户限流和全站预算熔断。公开部署前须在服务端增加限流与预算保护，并在模型项目中设置额度监控；不要把访问码重新放回普通用户流程。

验证命令：`npm run typecheck`、`npm run build`。

## 线上部署

生产站点：[https://job-sprout-mvp.vercel.app](https://job-sprout-mvp.vercel.app)。Vercel 项目使用 Next.js 框架，生产环境配置 `AI_PROVIDER=deepseek`、`DEEPSEEK_MODEL=deepseek-flash` 和服务器端密钥 `DEEPSEEK_API_KEY`。本机 `.env.local` 和 `.vercel` 目录不会提交到 Git。

目前由 Vercel CLI 手动部署：在项目目录运行 `vercel deploy --prod`。Vercel 账号尚未连接 GitHub 登录，因此推送 GitHub 后不会自动部署；要开启自动部署，先在 Vercel 账号添加 GitHub 连接，再将项目关联到 `yuxi9734-star/Job-Sprout-mvp`。
