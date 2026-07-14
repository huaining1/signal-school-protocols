# 信号小课堂

一个面向零基础学习者的通信协议可视化网站。通过可交互时序图、逐字段拆解、协议对比和小测验，学习 UART、I²C（IIC）、SPI、CAN、RS-232 与 RS-485。

## 本地打开

需要 Node.js 22.13 或更高版本。

```bash
npm ci
npm run dev
```

然后访问 <http://localhost:3000>。

## 构建

```bash
# 原有本地 / Vinext 构建
npm run build

# GitHub Pages 静态导出
npm run build:pages
```

GitHub Pages 构建会生成纯静态文件到 `out/`。仓库中的 [Pages 工作流](.github/workflows/pages.yml) 会自动配置仓库子路径并完成发布。

## 在线地址

部署完成后访问：<https://huaining1.github.io/signal-school-protocols/>
