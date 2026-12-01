# 海湾守护日 · 触屏游戏

## App 工程

`game/` 是触屏游戏共用的场景和关卡实现。手机和平板打开守护主屏，选择学科英雄，点「出发守护」进入推荐任务，也可从十关路线选择已解锁的关卡。守护基地内有闪卡收藏、绘本角、特别挑战和声音设置。点右上角的锁进入家长中心，可查看学习记录与全章节关卡手册。横屏教学与练习可并排，战斗在手机和平板上均把人物放在状态栏和底部答题区之间。主屏在较短的视口内可上下滑动，战斗占用一个视口，长列表和操作区在各自区域内滑动。

`mobile/` 使用 Capacitor 封装 Android 与 iOS。两个平台打包 `mobile/dist/` 内的关卡、代码和美术资源。预览地址 `192.168.100.100` 仅用于局域网调试。进入 `mobile/` 执行 `npm ci`，然后执行对应命令：

| 命令 | 输出 |
| --- | --- |
| `npm run android:prepare` | 准备资源并同步 Android Studio 工程 `android/` |
| `npm run ios:prepare` | 准备资源并同步 Xcode 工程 `ios/App/App.xcodeproj` |

测试包标识为 `com.bayguardian.demo`。原生入口 `mobile/entry.js` 接入 Preferences 存档及前后台通知，Android 系统返回与游戏内返回共用处理。守护任务中返回可继续原挑战，切至后台会停止朗读、暂停提示。退出进程后保留已结算记录。局域网浏览器存档属于其站点，App 在设备上有自己的存档。

## 局域网试玩

在仓库根目录运行 `python3 tools/play.py`，用同一台电脑的浏览器打开 `http://127.0.0.1:8080/`。脚本按发行配置读取素材和课程，然后启动静态服务。运行时的图片、数据和代码都来自本机。四科 800 关的开场、练习、战斗题和结果都可离线播放。两套主题的 17 个场景关卡使用 Fish Audio 角色配音，其余缺少专属录音的台词使用中英双语课程旁白。点绘本里的内置主角或伙伴，中英文问候也会使用该角色的声音。孩子试玩时直接播放 MP3，可以断网使用。

### 生成或替换角色配音

每个主题在 `presentation.tracks.<学科>.actor.voice_id` 指定角色。`content/voice/fish-cast.json` 保存对应的 Fish 参考音色与语气。构建机使用 `s2.1-pro-free` 生成录音，提示、纠错和庆祝各有不同的语气。生成器需要 Python 的 `requests` 和 FFmpeg，密钥通过构建机环境变量 `FISH_AUDIO_API_KEY` 传入。

```sh
python3 tools/prepare_assets.py
node tools/recording_script.mjs voice-script.json
python3 tools/record_fish.py voice-script.json --level T-004 --voice tiga
python3 tools/prepare_assets.py
```

省略关卡和角色参数会补录场景关卡及绘本问候。`--greetings` 只录双语问候。生成器会跳过已有文件，网络中断后可重跑。试听合格后执行 `npm --prefix mobile run build`，即可制作包含录音的离线包。

也可把自己的 MP3 按配音表中的「替换文件名」放入 `content/voice/recordings/`，再准备资源。游戏先按角色、语言和台词匹配。此前表中的通用文件名和剧情包录音可补足缺少的角色录音。绘本正文按中英文及替换名字后的完整台词匹配。

`content/voice/course/` 保存补足课程台词的 MP3 压缩包。构建会解出音频并按语言和完整台词索引。更新课程后，先导出新的 `voice-script.json`，用安装了 `numpy`、`sherpa-onnx`、`piper-tts` 和 FFmpeg 的 Python 环境执行 `python3 tools/synthesize_course.py voice-script.json --model /path/to/vits-melo-tts-zh_en --english-model /path/to/vits-piper-en_US-ljspeech-medium --cache /path/to/takes`，再准备资源。拼音示范使用带声调的普通话发音词典。

## 场景试玩

语文 T-001 至 T-010、数学 Z-001 至 Z-003、英语 TR-001 至 TR-002、拼音 G-001 与 G-007 使用场景操作。地图选关后可以直接触摸物件。语文第一关用同一套山、火、水、木图案提示选石与投放，随包提供 11 条可替换的普通话录音。点喇叭会重听当前这一步，即使关掉自动声音也能单独听一句。Z-002 支持拖放，也可先点能量石再点船舱。独立起飞后选择「换个场景试试」可把四节电池送到救援站。语文首章第 5 关给怪兽餐厅送山形和火形米饼，第 9 关默认由孩子独自过桥，可邀请家长点亮桥头接力，第 10 关听指令寻找并击破气球。家长中心展示最近一次完成方式和历史最佳。

样板配置在 `content/scene-activities.json`，每条使用现有关卡 ID 和原学习目标。独立内容包可自行提供这份文件。场景台词与原游戏使用相同的录音导入目录。儿童实地试玩通过后，可按关卡配置扩展下一批。

## 四科课程

四科各有二十章，每章十关，共 800 个可玩关卡。首章的关名、知识点、场景、描画目标、技能槽与配音编号以 v3.1 Word 附录 A.2 为依据。第二章沿用交付 JSON。每科第 21～200 关按 v3.1 第六章的篇章目标编写，逐批配置在 `content/curriculum/<subject>/`，每个文件正好 20 关。`10_demo.html` 提供地图与战斗交互参照。

| 学科 | 起步两章中的操作 |
| --- | --- |
| 迪迦语文 | 图字配对、节奏与路径认字、双木拼林、亲子方位接力、防御阵修复 |
| 赛罗数学 | 点数与按数取物、镜像分类、果子合分、规律与排序、等量、长短与前后 |
| 特利迦英语 | 听词辨物、动作跟做、方位寻宝、亲子问候、分享果子与综合词片组装 |
| 捷德拼音 | 六个单韵母、四声滑梯、声调帽与亲子跟读；声调支持实际滑动和点选 |

### 用手机验证一关

手机连接与预览服务器相同的局域网，横屏打开 `http://192.168.100.100:8080/`。点顶部学科，点任务卡上的章节按钮，可回到已解锁的章节。通关本章最后一关后继续下一章。比如已解锁赛罗数学第十六章第 154 关时，完成上一关复习，给钟面配时间，答完三击后手动释放必杀。零格挡应得到 S，一次格挡应得到 A。刷新后回到这一关，检查“再玩一次”和先前的评级。

开发机可以只验证一个批次。下面命令从仓库根目录运行，默认使用已安装的依赖和 Chromium。

```sh
npm --prefix mobile test
npm --prefix mobile run build
node mobile/test/smoke.mjs --packed --course math 141-160
```

学科参数支持 `chinese`、`math`、`english`、`pinyin`，省略范围会走完整科 200 关。脚本从触屏地图进入关卡，操作场景物件或完成练习与战斗，结算后刷新并读取存档。语音自动化检查实际播放的离线文件、台词和语言，设备的实际发声和触控手感需要用真机试听、试玩。

## 页面与存档

首页按 `5_demo.html` 的三段布局显示学科英雄、当前任务卡和本章十关路线。通关点亮 1 至 3 颗星，以历史最佳完成方式为准。每章第 5 关和第 10 关分别解锁能量徽章和守护闪卡。今日守护能量以 5 次通关为打卡目标，点亮今日勋章后可以继续挑战。`art/map/` 收录原型中复用的背景和头像。主屏、关内、基地挑战及家长手册使用当前主题下的同一个关名，场景样板从地图直接进入任务，其他关卡先展示任务简报。有描画目标的语文、拼音和英语关提供可跳过的描画。笔顺关会标出起点和当前笔画，也可以切换到自由描画。采用三击战斗流程的关卡在练习完成后进入怪兽战。三击依次考看图、独立辨认和情境运用，答对后抓住进入金圈的光点，可攒一颗星并破盾。也可以按「直接出招」破盾。错过光点可在更宽的金圈里重试。星星可以换一次答案提示，每颗留到必杀的星星会追加一次追击。格挡只记录答错的题。三击后由孩子手动释放必杀技，零次、一次和多次格挡分别获得 S、A、B 评级。下一关根据已玩前置关卡中最近的有效评级调节可选干扰项数量与提示时机。合作关支持伙伴协助与家长先点盾、孩子再接力两种方式。

家长中心通过算术题进入，可查看学习记录并切换故事主题。默认使用奥特曼原画。用于验证主题切换的森林探险队采用配置中的角色与台词、现有森林场景和动物图标。两套主题共用同一个关卡 ID 和同一份进度。

护眼提醒默认每累计 15 分钟前台游玩时间出现一次，可在家长中心改为 10 分钟、20 分钟或不限。关内到点时，提醒等到孩子回地图或选择进入下一关再出现。默认可随时关闭，家长可开启「到点必须家长解锁」。

本地存档键为 `bay-guardian.v1`。每关记录剧情通关、最近评级、最近一次表现和历史最佳掌握情况。独立完成关卡数驱动收藏柜，重复通关同一关只计一次。使用伙伴示范可以推进故事，家长记录保留“看过伙伴示范”。独立完成飞船装货后，再独立完成救援站送电，家长中心会记录「换情境完成」。

## 互动绘本

从守护基地进入「绘本角」。书架收录附件中的 50 本冒险故事和 100 本生活本领绘本，可按系列、主题、编号或中英文书名找书。冒险故事每本六页，包含识字、算数、旋转配形、点亮水晶和亲子讨论。识字页可以开关拼音。生活绘本每本四页，包含习惯选择、三步练习和家庭任务。书签、互动星星、阅读语言及角色选择随游戏进度在本机保存。

在书架或阅读页点「换角色」，分别为主角、伙伴选形象。也可填写自定义角色的中英文名字，选一张本机图片。阅读器在书封、插画、正文和朗读中使用同一套角色。`content/books/adventures.json` 和 `life.json` 保存双语分镜，`scenes.json` 保存原图中人物的位置。剧情包中的 `actor.reading_image` 和 `actor.reading_english` 可指定绘本立绘及英文名。

点「中文」或「English」切换正文和旁白。普通话和美式英语均随包提供整句录音，内置角色的名字跟上下文一起录制。自定义名字由设备连同整句话读出。设备缺少相应语音时，随包的整句旁白会用「小队长」或「小伙伴」称呼自定义角色。游戏静音时可手动朗读，翻页、离开或切到后台会停止原来的声音。

水晶塔的塔身和星星标签都可以点。每次轻点亮一颗星，快速连点只播最后停下时的鼓励。识字、算数、排序、旋转各有提示和完成语，两种语言的文案在 `content/books/feedback.json`。语音、书签和已获得的星星按当前页的实际状态播放或展示。

绘本旁白用 EmotiVoice 离线合成。封面用邀请的口吻，问题带着好奇，重试给温和的提示，获得星星时用庆祝的语气。绘本分镜可用 `delivery` 指定表演方式。情绪提示和故事原文分别送入模型，提示词不会被朗读。自定义角色用系统语音读名字时，也会按场景调整语速和音高。

重录需要 FFmpeg、Python 3.12、CPU 版 `torch==2.6.0`、`transformers==4.46.3`、`numpy<2`、`yacs`、`numba`、`scipy`、`jieba`、`pypinyin`、`pypinyin-dict`、`cn2an`、`inflect` 和 `cmudict`。准备网易有道 EmotiVoice 源码和官方模型，将 `g_00140000`、`checkpoint_163431` 保存在模型目录的 `outputs/prompt_tts_open_source_joint/ckpt/`、`outputs/style_encoder/ckpt/`，并将 SimBERT 的 `config.json`、`vocab.txt` 放入 `pretrained/WangZeJun/simbert-base-chinese/`。运行 `python3 tools/synthesize_books.py --upstream /path/to/EmotiVoice --models /path/to/models --cache /path/to/recordings`。Windows 构建机安装 `onnx` 和 `onnxruntime-directml` 后可加 `--directml` 加速声码器。`--language zh-CN` 或 `--language en-US` 可单独重录一种语言。已录片段可从缓存续录，日常运行和打包直接使用 ZIP 里的录音。

## 更换剧情 IP

| 要换的内容 | 默认配置入口 | 填写方式 |
| --- | --- | --- |
| App 名、包标识、标题、加载语、基地与收藏柜 | `content/release.json` | `application` 用于 Android 和 iOS，`brand` 用于游戏入口与菜单 |
| 默认剧情、随包发布的 IP、课表与素材来源 | `content/release.json` | `default_theme` 指定默认剧情。`enabled_themes` 填 ID 数组，`null` 自动发现全部剧情。`course_file` 与 `content_dir` 相对仓库根目录 |
| 角色、伙伴、敌人、地图、招式名、变身、台词与收藏 | `content/themes/<id>.json` | 新包可独立提供 `heroes`、`skill_slots`、`level_dialogue_overrides` 与 `presentation`。已有两包从 v3.1 原件继承部分字段。`forms` 可按蓄力和技能槽指定名称与 `tint` |
| 战斗颜色和形状 | `content/effects.json` | 自定义招式 ID，填写 `geometry` 与两个六位十六进制 `colors`，角色的 `effect` 引用该 ID。支持 `plasma`、`blades`、`rings`、`cross`、`rainbow`，现有配置给出了轻量光束细节与必杀色示例 |
| 回合、评级、每关题目 | `content/course.json`、`content/lessons/<subject>.json` | `battle.round_labels` 每项代表一击。每个开放关卡提供相同数量的题。可调整准备提示、出招与必杀时长、S/A 格挡上限和各档结局。B 接收其余结果 |

发行一个独立 IP 时，可复制 `content/release.json`，把 `enabled_themes` 设为仅含新 ID，并让 `default_theme` 指向它。自有图片放进 `game/art/`，在 JSON 中写 `./art/...`。全部使用这些图片或符号时可将 `art_sources` 设为 `[]`。要替换原课表里的剧情题面，可以提供独立 `course_file` 及 `content_dir`。运行时切换故事且沿用同一课程时，共用稳定的关卡 ID 和学习记录。改变原生包标识会创建独立的 App 存储空间。

```sh
GAME_RELEASE=content/my-release.json python3 tools/play.py
GAME_RELEASE=content/my-release.json npm --prefix mobile run android:prepare
GAME_RELEASE=content/my-release.json npm --prefix mobile run ios:prepare
```

## 开发与验证

在 `mobile/` 执行 `npm ci`、`npx playwright-core install chromium`、`npm run verify`。Linux CI 使用 `npx playwright-core install --with-deps chromium`。本地可单独运行 `npm test` 检查课程、主题、存档和依赖边界。`npm run verify` 还构建离线包并实际操作源码 WebGL 与打包轻量战场。

图文渐退和答错冷却先在 T-001、T-003、T-005、G-008 灰度，Z-003 用作数学教具对照。开关位于家长中心。运行 `node mobile/test/smoke.mjs --qa-batch2` 可用独立浏览器存档复测这五关和 T-009，添加 `--packed` 可测离线包。

- 增加沿用现有玩法的课程时，在 `../content/lessons/<subject>.json` 补入对应的三击题目，核实关卡成功条件、干扰项、图片与答案，并更新开放范围的行为基线。
- 增加剧情 IP 时，在 `../content/themes/<id>.json` 填入角色、技能槽、地图、收藏、词汇及台词。已有 IP 从 v3.1 交付文件继承原始字段。图片可放在 `game/art/` 并使用 `./art/...` 引用。沿用现有演出时，家长菜单和两个渲染器自动读取配置。
- 模块接口、依赖方向和状态所有者见[架构地图](../docs/architecture.md)。验收证据、已处理的问题与开放事项见[治理记录](../docs/progress.md)。

三击战斗关卡共用一个 HD-2.5D 战场。透明动作立绘按备战、格挡、发招和受击切换，透视相机、地面、光束与弹道由随包提供的 Three.js r180 渲染。WebGL2 不可用时使用轻量战场。真人配音、语音评测、云同步及 3D 奖励场景留给后续迭代。首次真机与儿童试玩仍需单独验收。
