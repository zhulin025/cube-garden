# 线路花园

一个完全独立的 Canvas 生成艺术实验，借鉴参考视频的视觉语法，不依赖图片素材：

- 有限图元语法随机组合，可无限生成
- seed 可复现同一幅静态构图
- 线路生长、彩色节点呼吸、局部周期变体
- 支持暂停动效与 PNG 导出
- 尊重 `prefers-reduced-motion`

本地预览：

```bash
python3 -m http.server 4173 --directory generative-circuit-garden
```

打开 <http://localhost:4173>。
