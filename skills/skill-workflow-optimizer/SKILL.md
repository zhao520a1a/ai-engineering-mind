---
name: skill-workflow-optimizer
description: 优化已有 Skill 的内部流程，通过自反思分析瓶颈，将 AI 驱动的机械步骤封装为确定性工具脚本，降低耗时和 token 消耗。支持变更预览、用户验收、自动备份和版本回滚。当用户提到优化 skill、加速 skill、减少 token、提升 skill 确定性、skill 太慢、skill 重构时触发。
enabled_at: 1792401280570
agent_created: true
---

# Skill 工作流优化器

## Context

Skill 在迭代过程中容易积累"AI 做机械活"的步骤——数据解析、格式化、正则匹配、逐条轮询等。这些步骤消耗时间和 token，且因为依赖 AI 的自由文本处理而引入幻觉风险。

本技能提供一套通用方法论，将这类步骤识别出来并封装为确定性脚本，让 AI 的角色从"数据处理者"转变为"脚本配置器 + 执行器"。

**核心特性**：
- **用户验收机制**：所有变更先生成预览报告，用户确认后才执行
- **自动备份与回滚**：每次优化自动创建备份，支持随时恢复到历史版本
- **可复用脚本库**：沉淀通用脚本模板，避免重复造轮子

## 工具脚本

| 脚本 | 用途 | 调用方式 |
|------|------|---------|
| `scripts/backup-manager.js` | 备份创建/列表/恢复/清理 | `node scripts/backup-manager.js --action=create --skill-path=./target-skill` |
| `scripts/change-preview.js` | 生成变更预览报告 | `node scripts/change-preview.js --original-dir=./old --modified-dir=./new` |
| `templates/browser-extractor-template.js` | 浏览器数据提取脚本模板 | 复制到目标 skill 后修改使用 |
| `templates/node-transformer-template.js` | Node.js 数据转换脚本模板 | 复制到目标 skill 后修改使用 |
| `templates/skill-validator-template.js` | Skill 结构验证脚本模板 | 复制到目标 skill 后修改使用 |
| `templates/skill-structure-template.md` | Skill 文档结构模板 | 复制到目标 skill 后修改使用 |

## Instructions

### Phase 0: 准备 - 创建备份

**目标**: 在优化前创建原始状态的备份，确保可回滚

**执行步骤**:
1. 使用 backup-manager 创建备份

```bash
node scripts/backup-manager.js \
  --action=create \
  --skill-path=/path/to/target-skill
```

**期望输出**:
```json
{
  "success": true,
  "backupId": "20260326_143052_abc123",
  "fileCount": 15,
  "message": "备份创建成功: 20260326_143052_abc123 (15 个文件)"
}
```

**异常处理**:
| 异常场景 | 处理方式 |
|---------|---------|
| 备份目录无写入权限 | 提示用户检查目录权限，或更换 skill 路径 |
| 磁盘空间不足 | 清理旧备份或扩展磁盘空间 |

---

### Phase 1: 自反思 — 瓶颈诊断

**目标**: 分析目标 Skill 的瓶颈，识别可优化点

**输入**: 目标 Skill 的 SKILL.md 及其 references/ 目录下的所有文件

**执行步骤**:
1. 通读目标 Skill 的 SKILL.md
2. 列出完整工具调用链（带编号）
3. 回答以下自检问题

**自检问题清单**:

**工具调用分析**:
- 完整执行一次该 Skill 需要多少次工具调用？逐一列出。
- 其中哪些调用之间存在"AI 读取结果 → AI 思考 → AI 构造下一次调用"的模式？这些是合并候选。
- 哪些调用纯粹是机械性的（格式转换、文本拼接、统计计算）？这些是脚本化候选。

**Token 消耗热点**:
- 哪些步骤需要大段文本经过 AI 上下文（如 snapshot 解析、大 JSON 格式化为文档）？
- AI 在哪些步骤中做的是"可以用确定性代码替代"的工作？

**幻觉风险点**:
- 哪些步骤依赖 AI 对非结构化文本的理解（如正则匹配字段、推测 URL 格式）？
- 哪些步骤的输出格式如果出错会导致后续流程失败？

**时间瓶颈**:
- 哪些步骤包含不必要的串行等待？
- 超时和重试的参数是否过于保守？

**输出**: 诊断报告，包含：
- 当前工具调用链（带编号）
- 每个调用的分类（必要 / 可合并 / 可脚本化）
- 预估优化后的调用链

---

### Phase 2: 脚本化封装

**目标**: 根据诊断报告，将"可脚本化"的步骤封装为独立脚本

**执行步骤**:
1. 从 templates/ 选择合适的脚本模板
2. 复制到目标 skill 的 scripts/ 目录
3. 根据具体需求修改配置区域
4. 测试脚本功能

**脚本分类指南**:

| 执行环境 | 适用场景 | 约束 |
|----------|----------|------|
| 浏览器 JS（evaluate） | DOM 操作、页面数据提取、前端交互拦截 | 必须用 IIFE 包装；不能顶层 await；返回值必须是字符串 |
| Node.js 脚本（Bash） | 文档生成、数据转换、文件处理、统计计算 | 接收文件路径参数；输出 JSON 到 stdout 供 AI 快速确认 |
| Shell 脚本（Bash） | 文件操作、工具链调用、环境配置 | 幂等设计；错误时返回非零退出码 |

**脚本设计规范**:
- **输入输出契约明确**：每个脚本在头部注释中写清输入格式、输出格式、配置方式
- **配置与逻辑分离**：脚本通过全局变量（浏览器 JS）或命令行参数（Node.js）接收配置，AI 只负责填参数
- **自诊断字段**：脚本输出中包含诊断信息（如实际发现的数据字段名列表），当底层结构变化时 AI 可快速定位问题而非盲目重试
- **进度反馈**：异步脚本通过 phase 字段报告当前进度，AI 轮询时可展示给用户
- **优雅降级**：脚本内部处理空值、超时、缺失数据，返回部分结果而非整体失败

**合并策略**:
- 多个顺序执行且无需 AI 中间决策的步骤 → 合并为一个脚本
- 需要 AI 根据中间结果做判断的步骤 → 保持独立，但确保中间数据结构精简

**AI 禁令**: AI 不要手动实现数据处理逻辑，必须使用提供的脚本模板。

---

### Phase 3: 生成变更预览

**目标**: 生成变更预览报告，供用户验收

**执行步骤**:
1. 在临时目录准备修改后的文件
2. 使用 change-preview 生成对比报告

```bash
node scripts/change-preview.js \
  --original-dir=/path/to/target-skill \
  --modified-dir=/path/to/modified-skill \
  --output-format=markdown
```

**期望输出**: Markdown 格式的变更报告，包含：
- 变更摘要（新增/删除/修改文件数量）
- 每个变更文件的详细对比
- 用户确认清单

**用户验收流程**:
1. 向用户展示变更预览报告
2. 等待用户确认
3. 用户回复"确认" → 继续 Phase 4
4. 用户回复"拒绝" → 终止流程，可选择恢复备份
5. 用户提出修改意见 → 返回 Phase 2 调整

**AI 禁令**: 未经用户明确确认，不得执行任何实际文件修改操作。

---

### Phase 4: 执行变更

**目标**: 在用户确认后，执行实际变更

**执行步骤**:
1. 再次确认用户已明确回复"确认"
2. 将修改后的文件复制到目标 skill 目录
3. 更新 SKILL.md 引用新脚本

**异常处理**:
| 异常场景 | 处理方式 |
|---------|---------|
| 文件写入失败 | 检查权限，或提示用户手动执行 |
| 用户中途取消 | 终止流程，保持原状态 |

---

### Phase 5: 验证

**目标**: 验证优化后的 Skill 完整性

**执行步骤**:
1. 使用 skill-validator 验证结构

```bash
node scripts/skill-validator-template.js \
  --skill-path=/path/to/target-skill
```

2. 手动检查以下项目：
   - SKILL.md 中引用的所有脚本文件是否都存在
   - 脚本 A 的输出字段名是否与脚本 B 的输入字段名完全匹配
   - 从 Step 1 到最后一步，数据流是否能串通，无断裂
   - SKILL.md 中的"注意事项"是否覆盖了脚本的关键限制（如不能顶层 await）

**期望输出**:
```json
{
  "valid": true,
  "errors": [],
  "warnings": [],
  "summary": {
    "status": "PASS"
  }
}
```

---

### Phase 6: 清理（可选）

**目标**: 清理过期备份

**执行步骤**:
```bash
node scripts/backup-manager.js \
  --action=cleanup \
  --skill-path=/path/to/target-skill \
  --keep-days=30
```

## Edge Cases

| 场景 | 处理策略 |
|------|---------|
| Skill 本身非常简单（< 5 次工具调用） | 可能不值得优化，在诊断阶段如果发现没有"可脚本化"的步骤，直接告知用户并给出原因 |
| 脚本逻辑过于复杂不适合单文件 | 拆为多个脚本放在 `references/` 或 `scripts/` 目录下，SKILL.md 中分别引用 |
| 底层平台频繁变化（如 DOM 结构） | 脚本设计时优先使用稳定选择器，增加自诊断字段，在 SKILL.md 中标注高风险点 |
| 用户只想优化速度不关心 token | Phase 1 诊断时侧重时间瓶颈分析，脚本合并激进一些，允许输出较大的中间数据 |
| 用户拒绝变更预览 | 终止流程，可选择恢复到备份版本 |
| 备份恢复失败 | 提示用户手动检查备份目录，或从版本控制恢复 |

## 版本管理

### 查看备份历史

```bash
node scripts/backup-manager.js \
  --action=list \
  --skill-path=/path/to/target-skill
```

### 恢复到指定版本

```bash
node scripts/backup-manager.js \
  --action=restore \
  --skill-path=/path/to/target-skill \
  --backup-id=20260326_143052_abc123
```

**注意**: 恢复操作会自动创建当前状态的备份，防止误操作导致数据丢失。

## 示例

### 优化前的典型模式

```
evaluate → AI 解析结果 → evaluate → AI 解析结果 → snapshot → AI 正则匹配 →
AI 手动拼 Markdown → Write 文件
```

问题：每次"AI 解析结果"都消耗 token 和时间，正则匹配和 Markdown 拼接容易出错。

### 优化后的目标模式

```
evaluate（设置配置）→ evaluate（运行合并脚本）→ evaluate（读取结果）→
Write JSON → Bash（运行生成器脚本）→ 输出文件
```

改进：AI 不做数据处理，只做参数传递；格式化由确定性脚本完成；工具调用数量减半。

### 完整的优化工作流示例

```
Phase 0: 创建备份
    ↓
Phase 1: 诊断分析 → 生成诊断报告
    ↓
Phase 2: 脚本封装 → 创建/修改脚本文件
    ↓
Phase 3: 变更预览 → 生成对比报告 → 等待用户确认
    ↓ (用户确认)
Phase 4: 执行变更 → 应用修改
    ↓
Phase 5: 验证 → 运行验证脚本
    ↓
完成
```
