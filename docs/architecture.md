# 工程地图

## 当前依赖与并行开发边界

```mermaid
flowchart TD
  courseData[v3.1 交付课表 + content 分科三击与剧情包] --> prepare[prepare_assets.py]
  zip[原始 ZIP] --> prepare
  prepare --> loader[catalog 读取 levels 与 art-index]
  entry[浏览器入口 / Capacitor entry] --> app[app 编排]
  app --> loader
  app --> themes[themes 解析本次主题]
  app --> session[session 指令和阶段]
  session --> battle[battle 三击与格挡]
  session --> tasks[tasks 练习与难度]
  battle --> tasks
  app --> progress[progress v1 记录与累计]
  app --> input[input 指针与点击]
  app --> platform[platform 存储、语音与设备生命周期]
  platform --> progress
  app --> course[course 开放与下一关]
  app --> views[map-view / play-view / reports-view]
  views --> ui[ui 控件与文本转义]
  views --> domain[查询 course / tasks / battle / progress / themes]
  views --> beam[beam 轻量演出]
  app -. 延迟加载 .-> arena[arena WebGL 场景生命周期]
  arena --> themes
  arena --> three[随包 Three.js]
```

| 修改内容 | 权威来源与公开入口 | 状态所有权和验证 |
| --- | --- | --- |
| 已有玩法的三击课 | `content/lessons/<subject>.json` 按稳定关卡 ID 补充，`course.playable` 决定入口 | 按学科并行编辑。编译按 `battle.round_labels` 校验 ID 和题数，课程测试覆盖答案与干扰项 |
| 新 IP | `content/themes/<id>.json`；`selectTheme` 解析显示名称、图像或符号、敌人、地图、招式与收藏 | 运行时只读课程与剧情包。切换返回新的表现对象。`levelIntro`、`clearLine` 各自服务屏显与朗读 |
| 新练习 | `tasks.mission` 解释成功条件；`practice` 处理分步摆放、分装和路线，`tones` 判断声调轨迹，`session.respond` 接受对象、放置、检查或求助等指令 | `session` 独占当局集合、阶段、错误、提示和结算；`battle` 在它的调用中推进三击。视图只读 |
| 评级和掌握记录 | `progress.enterLevel`、`recordResult`、`restoreProgress`、`learned` | 一个关卡 ID 一条长期记录。最近评级可变、历史最佳单调，存档保留额外 v1 字段 |
| 页面与弹窗 | `app` 管路由、选关、提示时钟、攻击冷却和家长门禁；三个视图各自生成一个页面族 | 当前学科从偏好读取，手势状态由 `input` 维护，拖放与点选都送入同一会话 |
| 视觉与声音 | `poseImage`、`battleForm` 和同一个角色配置供 WebGL 与轻量战场使用 | `arena` 独占 GPU 资源、渲染时钟和恢复逻辑，`platform` 负责语音与音效。`style.css` 管公共控件，`map.css` 管地图，`touch.css` 管视口、可触面积和战场布局 |
| 接入设备 | `mobile/entry.js` 注入 Preferences、系统返回、前后台事件。`platform` 提供浏览器回退 | 平台负责存档 I/O 和串行快照写入。保存失败可继续游戏，后续写入可重试。门禁是本地家长操作入口 |
| 打包与发布 | `tools/play.py` 读预览资源；`mobile/prepare.mjs` 从同一输入生成独立 `dist`，Capacitor 同步 | `game/assets`、`mobile/dist` 和原生壳内 public 是生成物。CSS 由 HTML 模板引用决定，启用的剧情与 ZIP 来源归发行 JSON |

`mobile/test/architecture.mjs` 从真实入口的 esbuild 依赖图检查模块可达、无环、依赖方向和 Three.js 延迟加载。新增运行时模块时需声明归属。边界选择和删除依据见 [离线游戏入口](adr/0001-offline-game.md) 与 [课程和剧情包](adr/0002-content-packs.md)。

## 基线与入口

`f803b7a` 引入课程、设计稿与原始素材，`4867c61` 一次性交付触屏试玩、轻量战场、Three.js 和原生壳。浏览器使用原生 ES 模块。Android 与 iOS 通过 Capacitor 注入主机能力后加载相同入口。`10_demo.html` 是独立参照，产品不导入它。`game/vendor`、原生平台模板和版权素材按各自的上游边界维护。

```mermaid
flowchart LR
  archives[ZIP 与 v3.1 课表] --> prep[prepare_assets.py]
  prep --> assets[game/assets]
  assets --> preview[play.py 静态预览]
  prep --> build[mobile/prepare.mjs]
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
