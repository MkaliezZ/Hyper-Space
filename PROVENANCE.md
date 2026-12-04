# 源码来源

Hyper Space 的上游参考是 [Hyper Campus](https://github.com/MkaliezZ/Hyper-Campus/tree/e98ea1af3c9dd3148146314859c22562c2af69da)。原许可与版权声明保留在 LICENSE。

- 场所授权沿用 Campus 的“当前组织成员 + 业务范围”检查，见 [原权限模块](https://github.com/MkaliezZ/Hyper-Campus/blob/e98ea1af3c9dd3148146314859c22562c2af69da/src/platform/permissions.mjs)。
- 发布端复用 Campus 的规范化数据摘要及明确公开字段、版本冲突处理设计，见 [协议模块](https://github.com/MkaliezZ/Hyper-Campus/blob/e98ea1af3c9dd3148146314859c22562c2af69da/src/protocol/index.mjs) 和 [信息发布模块](https://github.com/MkaliezZ/Hyper-Campus/blob/e98ea1af3c9dd3148146314859c22562c2af69da/src/platform/information.mjs)。
- 员工频道沿用 Campus 的受控 POST + SSE 和发送去重设计，见 [消息与事件契约](https://github.com/MkaliezZ/Hyper-Campus/blob/e98ea1af3c9dd3148146314859c22562c2af69da/docs/M1-SOCIAL.md)。Hyper Space 的消息权威在自己的 PostgreSQL，实时语音由 LiveKit 提供。
