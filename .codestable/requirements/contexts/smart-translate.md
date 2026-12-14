---
scope: context:smart-translate
code-paths:
  - packages/vscode-fusi-tools/src/features/smartTranslate
---

# 智能翻译

## 通用语言

**翻译方向**：智能翻译为当前选中文本确定的目标语言。

**翻译源**：接收待译文本并返回译文的外部服务，不是用户为单次翻译指定的独占服务。

## 稳定规则

- [翻译方向](../../../packages/vscode-fusi-tools/src/features/smartTranslate/translator.ts)由本地检测决定：中文译为英文，其他文本译为中文；翻译源返回的源语言不改变目标语言。
- 未命中缓存时，待译文本并行发往 Google 和 Microsoft；同时[配置 DeepLX 地址和 API Key](../../../packages/vscode-fusi-tools/src/features/smartTranslate/feature.json) 后也发往 DeepLX。先成功的结果胜出，首个失败不会中断其他翻译源，全部失败才报告失败。
