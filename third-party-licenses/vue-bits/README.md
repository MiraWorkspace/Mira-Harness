# Vue Bits — Aurora 背景组件

- 来源：https://github.com/DavidHDev/vue-bits （vue-bits.dev）
- 组件：`src/content/Backgrounds/Aurora/Aurora.vue`
- 核验提交：`15416786da0a39a844c95b06e324fa8b78cd3251`（该组件最近一次变更；移植时以用户提供的同源完整源码为基准）
- 许可证：MIT + Commons Clause Condition v1.0，原文见 [LICENSE.md](LICENSE.md)

## 使用方式与条款符合性

Mira 将该组件移植为 React 组件，仅作为 Mira Harness 应用内生图加载占位的装饰效果使用，
不单独出售、再许可或再分发组件本身（含移植版本），符合 Commons Clause 对"作为应用一部分使用"的允许范围。

## 移植修改说明

- 移植位置：`apps/harness-react/src/components/conversation/MiraAuroraCanvas.tsx`
- Vue SFC 外壳（`ref`/`computed`/`watch`/`onMounted`/`onUnmounted`）改写为 React `useRef`/`useEffect`。
- 移除 loading 场景不需要的鼠标交互（`mouseInteraction`、pointer 事件与 `uPointer` 相关逻辑）。
- 明暗主题由应用 `.dark` 类驱动 `lightMode` 与 `colorStops`，通过 uniforms 热更新，不重建 GL 上下文。
- 顶点/片元着色器与 OKLCH 色彩数学保持原样（`uPointer` 项随鼠标交互一并移除）。
- WebGL2 不可用时由调用方回落到既有 CSS 显影占位。
