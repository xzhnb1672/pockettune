# 随身听

<img src="public/icons/favicon-192x192.png" width="96" height="96" alt="应用图标">

随身听是一款面向手机和平板的 Android 音乐播放器，基于 SPlayer 修改而来。项目保留了原版的歌词、封面与播放能力，并针对移动端交互、多平台账号和 Android 系统行为做了调整。

## 功能

- 网易云音乐、QQ 音乐、酷狗音乐账号登录
- 多平台“我喜欢”同步与播放
- 手机 / 平板自适应布局，支持横竖屏
- 本地音乐扫描、播放队列、进度与音量控制
- 歌词显示、翻译与逐字效果
- 首页推荐、排行榜、搜索与歌单浏览
- Android 音频焦点：播放中其他应用发声时自动暂停，结束后恢复
- 插件框架：用户可以自行导入音源插件，仓库不附带任何音源或解锁插件

## 界面

<img src="screenshots/home.jpg" width="360" alt="首页">

## 下载

公开版安装包见 [Releases](https://github.com/xzhnb1672/pockettune/releases)。

## 兼容环境

- Android 10 及以上
- arm64-v8a 真机，x86_64 模拟器
- 手机与平板布局

## 构建

需要 Node.js、JDK 17 和 Android SDK。

```bash
npm install
npm run build:web
npx cap sync android
npm run build:android:node
npm run prepare:android:embedded
cd android && ./gradlew assembleDebug
```

构建产物位于 `android/app/build/outputs/apk/debug/`。

## 项目结构

| 目录 | 内容 |
| --- | --- |
| `src/` | Vue 3 界面、播放器、状态与业务逻辑 |
| `API/` | 内置 Node API 服务 |
| `android/` | Capacitor Android 工程 |
| `public/` | 图标、字体与静态资源 |
| `scripts/` | 构建与资源准备脚本 |
| `test/` | 单元测试与测试资源 |

## 来源与许可

本项目 Fork 自 [SPlayer for Android](https://github.com/SPlayer-Dev/SPlayer-for-Android)，原始项目为 [imsyy/SPlayer](https://github.com/imsyy/SPlayer)。上游项目版权归原作者及贡献者所有。

本仓库采用 [AGPL-3.0](./LICENSE) 许可，保留原作者版权与致谢。第三方组件许可见 [NOTICE](./NOTICE)，隐私说明见 [PRIVACY.md](./PRIVACY.md)，版本变更见 [CHANGELOG.md](./CHANGELOG.md)。

## 免责声明

本项目为非官方修改版，与网易云音乐、QQ 音乐、酷狗音乐等平台无隶属或官方授权关系。软件不提供、不托管任何音乐内容；歌曲、封面、歌词等来自用户设备或第三方接口，用户应自行确保使用行为符合当地法律及平台服务条款。
