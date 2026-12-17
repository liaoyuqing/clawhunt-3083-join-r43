# 入会申请页（ClawHunt 3083）

三步式入会申请表单：企业信息 → 需求意向 → 联系人确认，提交后展示申请编号与招商顾问响应承诺。
技术栈 React 18 + TypeScript + TDesign React，接口层为可与真实后端对齐的 mock。

## 运行（从零复现）

交付物固定在本仓库的某一个 commit 上，用 commit-pinned 归档取树（分支后续变动不影响复现）：
先 `git ls-remote https://github.com/liaoyuqing/clawhunt-3083-join-r43 main` 拿到完整 sha，
再把它填进下面的 URL（codeload 同时接受 8 位以上的短 sha，解析回同一个 commit）。

```
# 需网络：只用于取树与装依赖；依赖版本由 package-lock.json 锁死（npm ci 缺 lock 会直接失败）
curl -sL -o repo.tgz https://codeload.github.com/liaoyuqing/clawhunt-3083-join-r43/tar.gz/<完整 sha>
tar -xzf repo.tgz && cd clawhunt-3083-join-r43-<短 sha>
npm ci                      # 需网络；版本由 lockfile 锁定
npx playwright install chromium   # 仅 E2E / 截图脚本需要浏览器与网络
npm run dev                 # 开发服务，127.0.0.1:4317
npm run build               # tsc -b 类型检查 + vite 产物构建
npm run preview             # 预览构建产物，127.0.0.1:4318
```

不联网也能核对的部分：`docs/checks/*.log`（提交那次实跑的原始输出）、`docs/screenshots/*.png`、
源码与测试文件本身，打开即可逐条比对，不需要安装任何依赖。
Node 版本由 `.nvmrc`（22）与 `package.json` 的 `engines.node`（`>=22 <23`）声明，按 Node 22 LTS + `npm ci` 复现。
实测：在空树副本上用 Node v22.22.2 / npm 11.12.1 执行 `npm ci`（224 包）与 `npx vitest run`（16 文件 119 用例全绿），
原始输出与退出码见 `docs/checks/node22.txt`；`tsc -b`、`vitest run`、`demo`、`vite build`、`prod-check`、`repro`
也在 Node v22.22.2 下逐条退出码 0（`docs/checks/repro.txt` 末行 `REPRO_EXIT=0`）。
截图脚本 `capture.mjs`、E2E 与上述命令都在同一个 Node v22.22.2 / npm 11.12.1 环境里实跑，生成 `docs/screenshots/` 与 `docs/checks/ac-states.log`。
`npm run demo` 与 `npx vitest run` 不需要浏览器，只有 Playwright 需要 `install chromium`。

## 测试

```
npm run typecheck           # tsc -b，0 错误
npm test                    # Vitest + React Testing Library，119 用例 / 16 文件（含 sessionStorage 白名单与恢复校验、原型污染防护、控制字符拦截、utm 净化、图形码 canvas 绘制与「答案不进 DOM」、XSS 文本节点、自由文本上限、PDF 文件头校验；确认摘要的完整字段与「未填写」占位由 tests/unit/summary-view.test.tsx 与 join-page.test.tsx 覆盖）
npm run test:e2e            # Playwright 6 用例：三步并断言成功页、duplicate 分支、PDF 上传、假时钟走完 60 秒倒计时边界、移动端溢出、非 /join 入口归一
npm run demo                # 纯 Node 离线跑核心逻辑（不启浏览器）23 条检查，含 jsdom 里真挂载 CaptchaBox 记录 canvas 绘制指令，输出 docs/checks/demo-output.txt，末行 DEMO_EXIT=0
npm run repro               # 一键复现：串行跑 tsc/vitest/demo/build/prod-check，逐条退出码写进 docs/checks/repro.txt，末行 REPRO_EXIT=0
npm run check:prod          # 扫 dist 产物：不得含固定图形码分支与 data-code；CSP meta 存在、无内联 script；再起 vite preview 用 playwright 验首屏无违规，结果写 docs/checks/prod-build.txt
npm run shots               # 重新生成 publish/docs/screenshots 截图与 publish/docs/checks/ac-states.log
npm run determinism         # 连续两轮截图，去掉首列时间戳后逐字节比对状态日志，末行 DETERMINISM_EXIT=0
npm run verify:remote       # 匿名下载已推送的 codeload tar.gz，打印 REMOTE 字节数 / sha256 / 文件数，并用解包后逐文件 sha256 比对 main / 短 sha / 全 sha 三个 URL 是否同一制品（末行 TREE_MATCH=True files=N）
```

## 目录

```
src/JoinPage.tsx            三步状态机、校验、暂存、提交（入口组件）
src/components/Step*.tsx    三个步骤组件（企业信息 / 需求意向 / 联系人确认）
src/components/SummaryView  确认摘要（统一社会信用代码 / 企业简介 / 推荐说明 / 微信号齐列，未填显示「未填写」；手机号脱敏，验证码不进摘要）
src/components/SuccessView  成功页，created 与 duplicate 共用一套「已收到」提示
src/lib/validation.ts       各步字段校验与 500 字上限常量
src/lib/draft.ts            会话暂存白名单 / 读取 / 清除
src/lib/captcha-source.ts   图形码取值：生产随机构图，仅开发态可用 VITE_CAPTCHA_FIXED 固定
src/lib/api.ts              mock 接口与真实接口对接点（含 readUtm 白名单净化）
src/lib/mock-config.ts      前端 mock 可覆盖配置（编号默认值 / 环境变量）
src/lib/file-magic.ts        商业计划书三重校验：MIME/扩展名 → 10 MB → 文件头 %PDF-
e2e/join-flow.spec.ts       Playwright 端到端用例
scripts/capture.mjs         截图脚本（Playwright 起本地服务，仅监听回环地址）
scripts/demo.mjs            离线确定性演示：校验、500 字上限拦截、暂存白名单、duplicate 编号规则、utm 净化、PDF 文件头
scripts/repro.mjs            一键复现：串行跑类型检查/单测/demo/构建/产物检查，把退出码写进 docs/checks/repro.txt
docs/screenshots/           验收截图
docs/checks/ac-states.log   截图脚本采集到的真实状态文本
```

## 图形验证码

码面由 `src/components/CaptchaBox.tsx` 在 canvas 上现画（底色 + 干扰线 + 逐字符旋转填充），
答案只存在于像素里：画布没有 `data-code`，外层按钮的 `aria-label` 是固定的「换一张图形验证码」，
读屏不会念出答案。生产构建固定走随机码；只有开发态（`import.meta.env.DEV`）且设置了
`VITE_CAPTCHA_FIXED` 时才返回固定值，供 E2E 与截图脚本填表用，该分支在 `vite build` 时被静态替换掉，
`npm run check:prod` 会扫 `dist/assets/*.js` 确认产物里既没有 `VITE_CAPTCHA_FIXED` 也没有 `data-code`。
## 会话暂存规则（重要）

暂存在 `lib/draft.ts` 用**白名单**实现：`STORAGE_WHITELIST` 逐条列出可暂存字段（企业信息全部字段、
意向类型/工位数/入驻月份/渠道/推荐说明、联系人姓名/职务/微信号）；手机号、短信验证码、图形验证码、
隐私授权勾选、商业计划书附件都不在白名单内，因此 `sessionStorage["join.form.draft.v1"]` 中
不可能出现手机号、验证码或附件引用。白名单之外还有 `STORAGE_DENYLIST` 作为显式黑名单，
`tests/unit/draft.test.ts`、`tests/unit/draft-whitelist.test.ts` 与 `e2e/join-flow.spec.ts` 三处都在断言这一点；
`npm run demo` 的 `[21] draft_storage` 会把 `sessionStorage` 的键名与 `has_mobile` / `has_sms` / `has_captcha` / `has_attachment` 一并打印出来。
暂存只在用户真正改动表单后才写入（`draftDirty`），页面挂载本身不会覆盖已有暂存。
utm 不参与暂存：只在 `readUtm` 读取时按 `[A-Za-z0-9._-]` 白名单净化一次，净化结果随请求体提交。

## 环境变量

| 变量 | 作用 | 缺省 |
| --- | --- | --- |
| `VITE_JOIN_API_BASE` | 后端地址；为空则走前端 mock | 空（mock） |
| `VITE_DUPLICATE_APPLICATION_NO` | 演示环境里「既有申请」的编号，duplicate 分支原样返回 | `JN-2026-004271` |
| `VITE_DEMO_SEED` | 演示数据种子：申请编号与图形码令牌都由它派生（纯函数，不读时钟/随机数），换种子才会换编号 | `clawhunt-3083-demo` |

样例见仓库根目录 `.env.example`（复制成 `.env.local` 生效）。前端可在构建期被覆盖的配置集中在
`src/lib/mock-config.ts` 一个文件里，只含演示数据，不含任何真实密钥；**后端密钥只从服务端环境变量读取**，
不进入前端产物。空串或只有空格时回退代码内默认值（`tests/unit/mock-config.test.ts` 覆盖三种情况）。

## 接口对接点

页面只依赖 `JoinApi` 接口（`src/lib/api.ts`），默认注入 `createMockApi()`；接入真实后端时
设置环境变量 `VITE_JOIN_API_BASE`，或把 `App.tsx` 里的 `createMockApi()` 换成 fetch 实现，页面层无需改动。

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| POST | `/api/v1/join/captcha` | `{ mobile }` | `{ captcha_token, expires_at }`（一次性、TTL 5 分钟、绑定手机号） |
| POST | `/api/v1/join/sms-code` | `{ mobile, captcha_ticket }` | `{ sent, cooldown_seconds }` |
| POST | `/api/v1/join/business-plan` | multipart `file` | `{ file_name, size_kb }` |
| POST | `/api/v1/join/applications` | `JoinSubmitPayload` | `{ status: "created" \| "duplicate", application_no, advisor_contact_sla_hours, accepted_at }` |

`status=duplicate` 时 `application_no` 必须是该企业**原申请**的编号（mock 用 `src/lib/mock-config.ts` 的 `duplicateApplicationNo` 模拟，默认 JN-2026-004271、可用环境变量 `VITE_DUPLICATE_APPLICATION_NO` 覆盖）。

`JoinSubmitPayload`（`src/lib/api.ts` 的 `buildPayload`）：

```json
{
  "company": { "company_name": "", "credit_code": "", "industry": "", "scale": "", "founded_year": "", "intro": "" },
  "business_plan_file_name": null,
  "intent": { "intent_types": [], "seats": 0, "move_in_month": "", "channel": "", "referral_note": "" },
  "contact": { "contact_name": "", "title": "", "mobile": "", "sms_code": "", "wechat": "", "captcha_token": "" },
  "utm": { "utm_source": "", "utm_medium": "", "utm_campaign": "" },
  "form_version": "join-form/1.0.0"
}
```

utm 三个参数从落地页 URL 读取（`readUtm`：`[^A-Za-z0-9._-]` 全部剥掉、单键截断 64 字符、空值丢弃），随提交一起放进
`utm` 字段；渲染一律走 React 文本节点，不拼接 HTML。后端按 `status` 区分首次提交与重复申请，
`duplicate` 时前端沿用同一套「已收到」提示并展示后端返回的申请编号。

## 演示环境约定

- 短信验证码为 mock，不发送真实短信；发送后按钮进入 60 秒倒计时。
- 图形验证码由前端生成并签发一次性令牌（TTL 5 分钟、绑定手机号），点图可换一张。
- 手机号 `13900001111` 在演示环境里被 mock 视为「后端已存在申请」，用于验证 duplicate 分支；该既有申请的编号由 `src/lib/mock-config.ts` 的 `duplicateApplicationNo` 给出（默认 JN-2026-004271，可用 `VITE_DUPLICATE_APPLICATION_NO` 覆盖），duplicate 时原样返回；本会话内其它手机号第二次提交也返回第一次的编号。
- 提交请求体只在页面内存中拼装后交给 `JoinApi.submit`，不写 sessionStorage、不打印到控制台；会话暂存只含白名单字段（见上）。

## 已知边界

- 短信验证码是前端 mock（不真发）；图形验证码由 canvas 本地绘制（确定性伪随机、4 条干扰线、逐字倾斜），配合一次性令牌契约：页面提交前做准入校验，缺失/失效时一个请求都不发，真正的一次性、绑定与过期判定须由服务端在 submit 里执行。
- 自由文本都有上限（企业名称 60 / 简介 500 / 联系人姓名 30 / 微信号 40 / 引荐说明 200 字），超限拦在提交前；从 sessionStorage 恢复草稿时逐字段校验类型与枚举，脏值丢弃回落空值。
- 用户输入只经 React 文本节点渲染：全量 `src` 无 `innerHTML` / `dangerouslySetInnerHTML` / `insertAdjacentHTML`，`tests/unit/xss-text.test.tsx` 与 `scripts/demo.mjs` 的 `[14] xss_static` 双向断言。
- 上传进度是 mock 分段回调（10/35/62/88/100），未接真实分片上传与断点续传。
- 商业计划书做前端三重校验（MIME/扩展名 → ≤10 MB → 文件头必须是 `%PDF-`，见 `src/lib/file-magic.ts`），未做病毒扫描与内容审查；校验全在浏览器侧，换掉 `JoinApi` 接真实后端时服务端仍需自行校验。
- 暂存只覆盖当前标签页（sessionStorage 语义），关标签即失效，符合需求「刷新后仍在」而非跨会话保留。