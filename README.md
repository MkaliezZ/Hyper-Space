# Hyper Space

为办公室、咖啡店、书店、社区店和酒吧提供同一套场所工作台。场所成员使用任务看板和员工频道，负责人管理人员名片与展项，并把审核过的内容发布到访客页和屏幕。

## 本地启动

需要 Node.js 22.23.5+、24.22.3+ 或 26.13.1+ 的受支持版本，以及 PostgreSQL。完整体验另启用 LiveKit。

```sh
cp .env.example .env
openssl rand -hex 32
docker compose up -d --wait
npm ci
npm run migrate
npm run seed
npm run dev
```

将随机值填入 `.env` 的 `PAYLOAD_SECRET`，并设置至少 12 位的 `HYPER_SPACE_ADMIN_PASSWORD`，再执行迁移和种子命令。使用已有 PostgreSQL 时填入对应的 `DATABASE_URL`；使用已有 LiveKit 时填入其客户端地址和 API 凭据。

- [场所工作台](http://localhost:3000/studio) 提供任务、员工频道及发布控制。未登录时会进入登录页。
- [内容后台](http://localhost:3000/admin) 管理组织、场所、授权、任务、名片、展项和素材。
- [咖啡店示例](http://localhost:3000/space/harbor-coffee) 和 [屏幕版](http://localhost:3000/screen/harbor-coffee) 使用同一份已发布版本。
- 平台管理员先在后台创建账号，再在成员授权中分配组织角色和场所。负责人覆盖本组织，店长和员工仅进入获授权的场所。员工可以移动自己的任务。

## 员工频道

每个场所自带一个内部频道。成员可以发文字、录制并播放语音留言，或加入实时语音房间。文字和语音留言保存在场所权限下，通话由 LiveKit 处理。退出场所授权会关闭消息流，已加入的通话连接会请求 LiveKit 断开。通话与录音需浏览器允许麦克风权限，正式部署使用 HTTPS 和 WSS。Compose 中的 LiveKit 参数与凭据供本机验证使用。

## 内容发布

展项和人员名片可标记为纳入下次发布。负责人在工作台预览，发布后访客和屏幕只读取该版本。公开名片需有明确的公开名字。撤回后线上访客页和公开素材入口停止提供该版本。开着的屏幕会每 30 秒检查更新，重新联网时立即检查。

正式部署设置 `HYPER_SPACE_PUBLIC_ORIGIN` 以生成正确的二维码。PostgreSQL、展示素材目录与语音留言目录都需要持久化与备份，目录可通过 `HYPER_SPACE_MEDIA_DIR` 和 `HYPER_SPACE_VOICE_DIR` 指定。

## 开发

`npm run check` 检查类型，`npm test` 检查公开版本字段与摘要。更改数据模型后用 `npm run generate` 更新类型和后台导入表，再用 `npx payload migrate:create` 生成迁移。将迁移应用到 PostgreSQL 后再启动对应版本。上游复用见 [PROVENANCE.md](PROVENANCE.md)。
