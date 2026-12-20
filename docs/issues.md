# 项目问题记录

## 2026-12-20 - 中等视口顶部导航文字折行与 guide.md 粗体未解析

### 问题
1. 在 `769px` 等中等视口宽度下，顶部导航「档案架 / 故障码检索 / 开源贡献」折成两行。
2. 万家乐精编版 [guide.md](file:///Users/makeblock/.gemini/antigravity/scratch/InstructionBook/data/manuals/macro-gas-water-heater-zero-cold/guide.md) 第 60 行 `支持**无回水管（最远端装单向连接阀）**和**有回水管（装原厂 T 型阀）**` 的 `**` 原样暴露在正文里。

### 原因
1. `App.tsx` 中导航在 `md`（`768px`）过早展开，且按钮未加 `whitespace-nowrap`。
2. CommonMark / `marked` 在中文括号 `）` 紧跟 `**和**` 时不满足 flanking delimiter 规则，导致粗体未闭合解析。

### 处理方式
1. [App.tsx](file:///Users/makeblock/.gemini/antigravity/scratch/InstructionBook/web/src/App.tsx)：将中间导航改为 `hidden lg:flex` 并为导航项与右侧按钮补齐 `whitespace-nowrap`。
2. [guide.md](file:///Users/makeblock/.gemini/antigravity/scratch/InstructionBook/data/manuals/macro-gas-water-heater-zero-cold/guide.md)：在 `**...**` 两侧补齐空格并同步到 `web/public/data/`。
3. 重新执行 `npm run build` 验证零报错通过。

### 结论/注意事项
以后编写 `guide.md` 精编内容时，若粗体内容以中文全角标点结尾且紧跟文字，需在 `**` 外侧保留空格以避免解析异常。
