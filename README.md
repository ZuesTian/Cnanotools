# Cnanotools

碳纳米管科学分析工具的统一入口，按分析任务连接各个工作台。本仓库维护导航页、共享页面样式和视觉问答前端。

**[打开在线工具入口](https://zuestian.github.io/Cnanotools/)**

## 在线工作台

| 分组 | 工具 | 在线入口 | 公开代码 |
| --- | --- | --- | --- |
| 图像与结构 | TEM CNT Analyzer | [打开](https://tem-cnt.47.236.76.214.nip.io/) | [静态前端](https://github.com/ZuesTian/tem-cnt-workbench) |
| 图像与结构 | 碳管视觉问答 | [打开](https://zuestian.github.io/Cnanotools/vision/) | 本仓库 `vision/` |
| 图像与结构 | OptCNT | [打开](https://opt-cnt.47.236.76.214.nip.io/) | [OptCNT](https://github.com/ZuesTian/OptCNT) |
| 图像与结构 | SEM CNT Analyzer | [打开](https://sem.47.236.76.214.nip.io/) | — |
| 粒度与光谱 | GrainPeak | [打开](https://grain-peak.47.236.76.214.nip.io/) | [GrainPeak](https://github.com/ZuesTian/GrainPeak) |
| 粒度与光谱 | UV 光谱积分 | [打开](https://uv-spectrum.47.236.76.214.nip.io/) | [UV](https://github.com/ZuesTian/UV) |
| 粒度与光谱 | RamanFit Pro | [打开](https://raman.47.236.76.214.nip.io/) | — |
| 粒度与光谱 | CNT-XRD 碳材料衍射分析 | [打开](https://cnt-xrd.47.236.76.214.nip.io/) | — |
| 性质与生产 | CNT-BET | [打开](https://47.236.76.214.nip.io/) | [静态前端](https://github.com/ZuesTian/cnt-bet-workbench) |
| 性质与生产 | CNT 生产数据分析 | [打开](https://cnt-analysis.47.236.76.214.nip.io/) | [cnt-production-analysis](https://github.com/ZuesTian/cnt-production-analysis) |
| 模拟数据 | 仿真数据集归档 | [打开](https://sim-db.47.236.76.214.nip.io/) | — |

旧版 optcnt/ 入口自动跳转到独立的 OptCNT 光学分析台。

## 本地预览

从仓库根目录运行：

```bash
python -m http.server 8080
```

打开 `http://127.0.0.1:8080/` 查看导航页。

## 目录

| 路径 | 内容 |
| --- | --- |
| `index.html`, `app.js`, `styles.css` | 工具导航页 |
| `theme.css`, `theme.js` | 页面主题 |
| `optcnt/` | 旧地址跳转 |
| `assets/` | 页面图片与资源 |
| `deploy/` | 部署配置 |
| `.github/` | GitHub Pages 发布流程 |

各工作台的算法、依赖、输入要求和导出说明由对应项目维护。

## 碳管视觉问答

- 页面：`vision/`，门户“图像与结构分析”分组提供入口。
- 界面统一使用“碳管视觉助手”名称，模型由服务端固定配置；前端不包含供应商品牌或型号信息。
- 支持单张 PNG / JPG / WebP 图像上传、拖放、粘贴、原图预览、分布/长度/宽度快捷问题和多轮追问。限制为 12 MB、每边 8192 px。
- 图像支持滚轮/按钮缩放、拖动平移、适应视野、1:1 和显示对比增强。原图、标尺和点击坐标使用同一 Canvas 变换；显示增强和局部放大均不修改发送给模型的原图。
- 点击“点选标尺两端”，点选 A/B 后可拖动端点精调；局部放大镜帮助定位。画布聚焦时可用 A/B 键选择端点，方向键移动 1 原图像素，Shift + 方向键移动 10 像素，空格 + 拖动平移。
- 选好端点后，明确选择 nm / µm、填写实际长度，检查“像素跨度 = 实际长度”和每像素换算，再点击“应用标定”。不默认猜测单位；草稿与已生效标定分开，存在未确认修改时不能发送。取消修改 / Esc 保留上一份已应用标定，清除标定可回到未标定状态。
- 也可手动填写标尺像素长度。应用不同标定或修改图像类型会清空旧对话；新图像会清空旧标定与对话。无标尺不输出假定的物理尺寸。
- 页面不提供模型或密钥设置入口，浏览器仅请求 `https://cnt-vision.47.236.76.214.nip.io/api/chat`，请求和响应均不包含底层型号信息；密钥由阿里云服务器受限文件读取，不下发浏览器、不进入 GitHub 或 Pages 文件。
- 服务端固定模型、系统指令和输出上限，仅接受单张内联 PNG/JPG/WebP 及文本对话，拒绝任意外部图像 URL。图像和对话不落盘；本地 SQLite 只记录每日共享调用次数，不保存用户内容。
- 共享服务默认最多 2 个并发，每 IP 4 次/分钟、20 次/小时，全站 200 次/UTC 日（计入已经开始的调用尝试，失败或取消也可能计费）。每日次数由 `VISION_DAILY_LIMIT` 管理；来源校验不是身份认证，公开入口的费用由托管密钥账户承担。
- 回答以纯文本渲染，支持复制。请求失败时保留问题，支持取消及 120 秒超时；取消等待不保证终止服务端计费。
- 前端采用原生 ES modules，无新增依赖。可用 `python -m http.server 8789 --bind 127.0.0.1` 预览（不要直接使用 file://）。前端测试：`node --test`；网关测试：`python -m unittest discover -s tests -p test_vision_api.py -v`。
- 网关位于 `server/vision_api.py`，部署配置位于 `deploy/ali/cnt-vision.*` 与 `install-vision.sh`，复用服务器现有 Flask/Gunicorn 运行环境。服务监听 `127.0.0.1:8780`，经独立 Caddy 域名提供 HTTPS。Pages 发布只打包明确列出的前端目录，不发布服务端、测试或部署文件。
- 此页面提供视觉理解和尺寸估算，不运行逐根分割或统计算法。需要计量结果时使用门户中已有的 TEM / SEM 工具。

视觉问答使用 SSE 逐段显示回答。网关最多在进程内保留三张近期图像，令牌绑定客户端和来源，十分钟后失效。后续提问复用图像，缓存失效时重新上传，服务器仍按每次提问调用上游。

### 本地验证与部署文件

门户并行请求 11 个工具各自的 `/health`，逐项更新。服务需返回成功状态及约定的 JSON。TEM 还要求模型已加载，BET 检查 MWCNT 与 SWCNT 的 BET 模型及 MWCNT 电阻率模型。UV、XRD 和仿真归档读取静态 JSON，单独标注“静态站点”。探测超时为 7 秒。跨域响应需要 `Access-Control-Allow-Origin: https://zuestian.github.io`。

从仓库根目录运行 `python tools/check_suite.py` 可复核公网 HTTPS、门户入口、各站点核心资源、模型状态、统计接口和炉管归档入口。生产机的 `cnt-health.timer` 每 5 分钟执行 `--loopback` 版本，保留 HTTPS 主机名和证书校验，跳过外部 Pages 站点。失败后重试一次，结果写入 systemd 日志。巡检不会提交分析、写入业务数据或调用付费模型。

视觉网关依赖 `server/requirements-vision.txt` 中的 Pillow。为避免影响其他工具，可在独立发布目录运行 `/opt/science-tools/.venv/bin/python -m pip install --only-binary=:all: --target "$release" -r server/requirements-vision.txt`。将 `server/vision_api.py` 放入该目录，使用 `bash deploy/ali/install-vision.sh "$release"` 时显式指定 `/opt/cnt-vision/releases/` 下的版本。切换前检查无在途对话。脚本同时安装仓库中的网关及代理配置，已有生产机须先核对本地差异。

`deploy/ali/science-tools.caddy` 负责 GrainPeak、UV、Raman、XRD 和仿真归档。XRD 文档根需同时包含 `CNT-XRD.html` 与 `health`；仿真目录页发布 `public/` 的内容。原有炉管报告由独立的 `SIM_DB_ARCHIVE_ROOT` 提供，默认使用生产机已有的 `/opt/cnt-bet/public`。可通过 Caddy 服务环境变量 `CNT_XRD_ROOT`、`SIM_DB_ROOT` 指向现有静态目录。接入已有站点时，应先合并同域名配置，整个 Caddy 配置中每个域名只定义一次。

TEM、SEM、BET 仓库的 `deploy/portal-health.caddy` 片段应导入各自现有站点块，使探测转发给真实上游。生产分析、OptCNT、视觉问答使用各自服务配置。部署前用 `caddy validate` 校验合并后的完整配置。

## 公开使用日志

门户的「使用日志」按北京时间查询各工具每日的使用浏览器数。触发条件是主动导入、发起分析、导出、检索或打开数据集等业务操作。浏览器为每个工具按日生成随机编号，同一日期与工具的重复请求在 SQLite 事务内只累加一次。请求只发送工具、日期和随机编号。数据库按日保存汇总数，收到新一天的使用事件时清除旧日去重键。

在线统计服务位于 `server/usage_api.py`。生产机使用 `cnt-usage.service` 和 `/var/lib/cnt-usage/daily.sqlite3`，状态目录随发布保留。门户读取 `GET /api/usage/daily?date=YYYY-MM-DD`。TEM 与生产分析通过同源代理写入；其他工具使用视觉网关域名的统计路由。统计起始时间随数据库持久保存，首次上线以前的记录不回填。

维护业务操作选择器时编辑 `usage-client.js`，再运行 `tools/sync_workbench_assets.py`。XRD 的单文件离线打开时不会上报。
