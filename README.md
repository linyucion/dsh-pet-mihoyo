# 🍀 `dsh-pet-mihoyo` — 米哈游全宇宙 24fps 全透明桌宠扩展包（首发：原神·双形态可莉 + 专属语音）

[![CI](https://github.com/linyucion/dsh-pet-mihoyo/actions/workflows/ci.yml/badge.svg)](https://github.com/linyucion/dsh-pet-mihoyo/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/dsh-pet-mihoyo.svg)](https://www.npmjs.com/package/dsh-pet-mihoyo)
[![License: MIT](https://img.shields.io/badge/License-MIT-ef4444.svg)](./LICENSE)

面向 **DeepSeek Harness (`dsh` / `dsh-pet` v0.4.3+)** 打造的 **米哈游（原神 / 崩坏：星穹铁道 / 绝区零）角色桌面宠物统一扩展仓库**。

`v1.0.0` 首发登场 **《原神》火花骑士·可莉（经典原皮）** 与 **「琪花星烛」小魔女可莉（3.8 海岛时装）** 双形态 —— 包含 **34 条 `640×360 @ 24fps` `VP9 yuva420p` 全透明无缝闭环动画**、**8 张独立动作圆角表情包**，以及开箱即用的 **14 条可莉专属软萌语音系统**！

![Klee Showcase](./preview/klee-showcase.gif)

---

## ✨ 首发角色与核心亮点（`v1.0.0`）

| 角色 ID | 显示名 | 默认出场 | 核心名场面与特色动作 |
| :--- | :--- | :--- | :--- |
| **`klee`** | **可莉**（火花骑士原皮） | **默认开启 (`both`)** | 掏兔耳「蹦蹦炸弹」、双臂平举「哒哒哒」小飞机冲刺、大口吃「鱼香吐司」、回头找书包上的「嘟嘟可」、四叶草红本本改配方、禁闭室捂帽含泪反省 |
| **`klee-witch`** | **魔女可莉**（琪花星烛） | 默认待命 (`none`，设置一键开启) | 星烛宽檐魔女大帽、魔女帽蹦蹦炸弹发光星芒、草莓奶油小蛋糕配吐司、星烛魔法本推演、扶正大红蝴蝶结卖萌 |

### 🔊 可莉专属语音系统（零配置开箱即响 + 支持自定义替换）
- **内置 14 条软萌可莉语音（`.mp3`）**：首次安装登场的迎新报到语音，以及右键 **「更多」** 菜单点播经典台词、扔蹦蹦炸弹、奖励鱼香吐司、躲禁闭室、原皮×魔女双可莉同台贴贴对话，均配有同步语音与气泡！
- **一键静音切换**：右键可莉 → **「更多 → 🔕 切换可莉专属语音开关」**，随时在「有声陪伴」与「纯文字安静办公」间一键切换（状态自动记忆）。
- **支持自定义原声替换**：所有语音文件存放于 `~/.dsh/dsh-pet/pet/klee-voices/*.mp3`，如果你有自己珍藏的 `.mp3` / `.wav` / `.ogg` 语音切片，直接同名放入该目录即可无缝替换且更新不覆盖！

---

## 🚀 一键秒装方式

采用 **「`~1 MB` 轻量主包 + `@linyucion/dsh-pet-mihoyo-pack-1` 国内 `npmmirror` SHA-512 高速流式资源包」** 架构，2 秒装完不超时：

### 方式 1：DeepSeek Harness 插件面板 / CLI（推荐）
在 DSH **「插件 → 添加插件」** 搜索或输入 `dsh-pet-mihoyo`，或终端运行：
```bash
dsh plugin add dsh-pet-mihoyo
```

### 方式 2：克隆仓库离线安装
```powershell
git clone https://github.com/linyucion/dsh-pet-mihoyo.git
cd dsh-pet-mihoyo
.\install.ps1   # macOS / Linux 运行 ./install.sh
```

---

## 🎮 右键「更多」专属互动菜单

在桌面或网页端右键点击可莉 → **「更多」**：
- `🔊 听可莉说经典语音台词`（轮播火花骑士报到、找嘟嘟可、可莉不知道哦、大冒险等有声台词）
- `💥 扔出蹦蹦炸弹！(带语音)`
- `🍀 原皮×魔女双可莉贴贴剧场`（在设置中同时开启「可莉」与「魔女可莉」即可触发双人走位有声对话！）
- `🍞 奖励热乎乎的鱼香吐司`
- `🪑 跳上当前窗口顶晃小皮靴`
- `🚪 躲进禁闭室小门探头`
- `🔕 切换可莉专属语音开关`

---

## 📜 免责声明与同人版权说明（Non-Commercial Fan Work Notice）

- 本项目为**完全免费、非商业性质的玩家同人二次创作插件（Unofficial Free Fan-Made Plugin）**，严格遵循米哈游官方同人衍生作品指引，严禁用于任何商业售卖用途。
- 《原神》（Genshin Impact）中「可莉（Klee）」、「嘟嘟可（Dodoco）」及相关角色设定之知识产权归 **上海米哈游天命科技有限公司（miHoYo / HoYoverse）** 所有。
- 插件工程代码以 [MIT License](./LICENSE) 开源，未来版本将持续在同一仓库中增量收录更多米哈游旗下人气角色。
