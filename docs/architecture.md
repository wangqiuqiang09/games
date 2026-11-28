# 工程地图

## 基线与入口

`f803b7a` 引入课程、设计稿与原始素材，`4867c61` 一次性交付触屏试玩、轻量战场、Three.js 和原生壳。浏览器使用原生 ES 模块。Android 与 iOS 通过 Capacitor 注入主机能力后加载相同入口。`10_demo.html` 是独立参照，产品不导入它。`game/vendor`、原生平台模板和版权素材按各自的上游边界维护。

```mermaid
flowchart LR
  archives[ZIP 与 v3.1 课表] --> prep[prepare_assets.py]
  prep --> assets[game/assets]
  assets --> preview[play.py 静态预览]
  assets --> build[mobile/prepare.mjs]
  build --> dist[dist 离线包]
  dist --> shells[Android / iOS]
  shells --> native[entry.js 注入主机]
  preview --> app[app.js]
  native --> app
  app --> catalog[catalog / themes]
  app --> rules[session / battle]
  app --> ui[views / beam]
  app --> arena[延迟加载 arena / Three.js]
  app --> platform[platform]
```

## 基线状态与依赖问题

| 状态或契约 | 基线所有者和调用方 | 需要收敛的位置 |
| --- | --- | --- |
| 课程、三个清单和生成资源 | Python 解包，catalog 经 fetch 读取，打包器复制 | 课程源与生成副本有明确方向，ZIP 路径同时在 Python 与 JS 切割 |
| 当前主题、角色、场景 | catalog 默认合并一次，themes 再原地改写，views/arena/beam 分支判断 | 切换时旧 track 引用仍有效依赖原地写入，文字与朗读各自选源 |
| 路由、当前关、对话框和指针 | app 操作 DOM、持有拖动、计时器、切页和实例 | 输入事件内直接改写会话 |
| 单局进度 | session 建模，app 直接写集合、提示、胜负，battle 修改充能 | UI 控制器拥有练习答案和记录规则 |
| 历史记录、声音及学科偏好 | app 与 platform，浏览器站点 localStorage 或原生 Preferences | v1 键、字段与顺序写入是外部契约，统计在视图中计算 |
| 两类画面 | views/beam 输出轻量 DOM/SVG，arena 自管 GPU、纹理、恢复和释放 | 需保留无 WebGL 能力的机型，统一输入而分别实现绘制 |
| 样式 | index 顺序载入 style、map、touch；构建器另列清单 | 有旧桌面导航样式，移动断点覆盖依赖层叠顺序 |
| 鉴权、错误和日志 | 家长算术门禁只管本地导航；初载失败显示重载提示，图形失败降级，存储失败提示，语音失败可继续 | 无服务端身份、业务 API、远程缓存、遥测或后台重试队列。保留离线边界 |
| 构建与测试 | 本地 Python、锁定的 npm 依赖、esbuild 和 Capacitor，同一套美术。原生示例测试不覆盖游戏 | 新增真实课表/触屏入口基线，随后以依赖检查和 CI 守住边界 |
