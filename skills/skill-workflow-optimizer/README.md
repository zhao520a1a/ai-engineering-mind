# Skill 工作流优化器 v2

## 优化概述

本次优化在不改变原有功能的前提下，引入了以下增强特性：

### 1. 用户验收机制（自检机制）
- **变更预览报告**: 在执行任何修改前，生成详细的变更对比报告
- **用户确认环节**: 必须经用户明确确认后才执行实际变更
- **清晰的决策流程**: 支持确认/拒绝/部分修改三种响应

### 2. 版本管理机制
- **自动备份**: 每次优化前自动创建带时间戳的备份
- **备份列表**: 支持查看历史备份记录
- **一键恢复**: 支持恢复到任意历史版本
- **自动清理**: 支持清理过期备份（默认保留30天）

### 3. 可复用脚本库
沉淀了4个通用脚本模板：

| 模板 | 用途 | 适用场景 |
|------|------|---------|
| `browser-extractor-template.js` | 浏览器数据提取 | 从网页 DOM 提取结构化数据 |
| `node-transformer-template.js` | 数据转换 | 文件处理、格式转换、统计计算 |
| `skill-validator-template.js` | 结构验证 | 验证 Skill 完整性和数据契约 |
| `skill-structure-template.md` | 文档结构 | 新 Skill 的快速脚手架 |

## 文件结构

```
skill-workflow-optimizer-v2/
├── SKILL.md                      # 优化后的主文档
├── README.md                     # 本说明文件
├── CHANGE_PREVIEW.md             # 变更预览报告（示例）
├── scripts/
│   ├── backup-manager.js         # 备份管理器
│   └── change-preview.js         # 变更预览生成器
└── templates/
    ├── browser-extractor-template.js
    ├── node-transformer-template.js
    ├── skill-validator-template.js
    └── skill-structure-template.md
```

## 核心改进点

### 原流程 vs 新流程

**原流程（4阶段）**:
```
Phase 1: 诊断 → Phase 2: 脚本化 → Phase 3: 重写 → Phase 4: 验证
```

**新流程（6阶段）**:
```
Phase 0: 备份 → Phase 1: 诊断 → Phase 2: 脚本化 → Phase 3: 预览/确认 → Phase 4: 执行 → Phase 5: 验证
```

### 关键改进

1. **新增 Phase 0（备份）**: 确保任何变更都可回滚
2. **重构 Phase 3（预览）**: 插入用户验收环节，避免未经确认的变更
3. **增强 Phase 4（执行）**: 明确"确认后才执行"的约束
4. **保留所有原有功能**: 诊断、脚本化、验证等核心逻辑保持不变

## 使用示例

### 创建备份
```bash
node scripts/backup-manager.js --action=create --skill-path=/path/to/skill
```

### 生成变更预览
```bash
node scripts/change-preview.js \
  --original-dir=/path/to/original \
  --modified-dir=/path/to/modified \
  --output-format=markdown
```

### 查看备份历史
```bash
node scripts/backup-manager.js --action=list --skill-path=/path/to/skill
```

### 恢复到指定版本
```bash
node scripts/backup-manager.js \
  --action=restore \
  --skill-path=/path/to/skill \
  --backup-id=20260326034827_24fa6f
```

## 设计原则

1. **不改变已有功能**: 所有原有诊断、脚本化、验证逻辑保持不变
2. **自检机制**: 关键操作前生成报告，用户确认后才执行
3. **版本管理**: 自动备份 + 手动恢复，确保数据安全
4. **沉淀通用支持**: 提供可复用的脚本模板，提升后续开发效率
5. **提升维护性**: 清晰的阶段划分，每个阶段职责单一
6. **提升可读性**: 详细的注释和文档，便于理解和修改
7. **提升扩展性**: 模板化设计，易于添加新的脚本类型
