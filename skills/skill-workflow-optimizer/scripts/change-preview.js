#!/usr/bin/env node
/**
 * 变更预览生成器 - 用户验收机制核心
 * 
 * 功能：
 * 1. 对比原始文件和修改后的文件
 * 2. 生成人类可读的变更报告
 * 3. 支持用户确认/拒绝变更
 * 
 * 输入：
 *   --original-dir=<原始目录>
 *   --modified-dir=<修改后目录>
 *   [--output-format=markdown|json] (默认 markdown)
 * 
 * 输出：
 *   markdown格式：变更报告文档
 *   json格式：结构化变更数据
 */

const fs = require('fs');
const path = require('path');

function parseArgs() {
  const args = {};
  process.argv.slice(2).forEach(arg => {
    const match = arg.match(/^--([\w-]+)=(.+)$/);
    if (match) args[match[1]] = match[2];
  });
  return args;
}

function getAllFiles(dir, basePath = '') {
  const files = [];
  const entries = fs.readdirSync(dir);
  
  entries.forEach(entry => {
    const fullPath = path.join(dir, entry);
    const relativePath = path.join(basePath, entry);
    const stat = fs.statSync(fullPath);
    
    if (stat.isDirectory() && !entry.startsWith('.') && entry !== 'node_modules') {
      files.push(...getAllFiles(fullPath, relativePath));
    } else if (stat.isFile()) {
      files.push(relativePath);
    }
  });
  
  return files;
}

function computeDiff(original, modified) {
  const originalLines = original.split('\n');
  const modifiedLines = modified.split('\n');
  
  const added = [];
  const removed = [];
  
  // 简单的行级diff
  const originalSet = new Set(originalLines);
  const modifiedSet = new Set(modifiedLines);
  
  modifiedLines.forEach((line, idx) => {
    if (!originalSet.has(line) && line.trim()) {
      added.push({ line: idx + 1, content: line });
    }
  });
  
  originalLines.forEach((line, idx) => {
    if (!modifiedSet.has(line) && line.trim()) {
      removed.push({ line: idx + 1, content: line });
    }
  });
  
  return { added, removed };
}

function generateMarkdownReport(changes, originalDir, modifiedDir) {
  const timestamp = new Date().toLocaleString('zh-CN');
  
  let report = `# Skill 优化变更预览报告

**生成时间**: ${timestamp}

**原始目录**: \`${originalDir}\`

**修改目录**: \`${modifiedDir}\`

---

## 变更摘要

| 类型 | 数量 |
|------|------|
| 新增文件 | ${changes.filter(c => c.type === 'added').length} |
| 删除文件 | ${changes.filter(c => c.type === 'deleted').length} |
| 修改文件 | ${changes.filter(c => c.type === 'modified').length} |
| **总计** | **${changes.length}** |

---

`;

  // 新增文件
  const added = changes.filter(c => c.type === 'added');
  if (added.length > 0) {
    report += `## 新增文件 (${added.length}个)\n\n`;
    added.forEach(c => {
      report += `- \`${c.path}\` (+${c.addedLines} 行)\n`;
    });
    report += '\n---\n\n';
  }

  // 删除文件
  const deleted = changes.filter(c => c.type === 'deleted');
  if (deleted.length > 0) {
    report += `## 删除文件 (${deleted.length}个)\n\n`;
    deleted.forEach(c => {
      report += `- \`${c.path}\` (-${c.removedLines} 行)\n`;
    });
    report += '\n---\n\n';
  }

  // 修改文件
  const modified = changes.filter(c => c.type === 'modified');
  if (modified.length > 0) {
    report += `## 修改文件 (${modified.length}个)\n\n`;
    modified.forEach(c => {
      report += `### \`${c.path}\`\n\n`;
      report += `- 新增: +${c.diff.added.length} 行\n`;
      report += `- 删除: -${c.diff.removed.length} 行\n\n`;
      
      if (c.diff.added.length > 0) {
        report += '<details>\n<summary>新增内容</summary>\n\n```\n';
        c.diff.added.slice(0, 10).forEach(a => {
          report += `+ ${a.content}\n`;
        });
        if (c.diff.added.length > 10) {
          report += `... 还有 ${c.diff.added.length - 10} 行 ...\n`;
        }
        report += '```\n</details>\n\n';
      }
      
      if (c.diff.removed.length > 0) {
        report += '<details>\n<summary>删除内容</summary>\n\n```\n';
        c.diff.removed.slice(0, 10).forEach(r => {
          report += `- ${r.content}\n`;
        });
        if (c.diff.removed.length > 10) {
          report += `... 还有 ${c.diff.removed.length - 10} 行 ...\n`;
        }
        report += '```\n</details>\n\n';
      }
    });
    report += '\n---\n\n';
  }

  report += `## 用户确认

请在确认以下事项后回复：

- [ ] 我已阅读并理解上述所有变更
- [ ] 这些变更符合我的预期
- [ ] 我确认执行这些变更

**回复格式**：
- 确认执行：回复 "确认"
- 拒绝变更：回复 "拒绝" 并说明原因
- 部分修改：回复具体修改意见

---

*此报告由 Skill 工作流优化器自动生成*
`;

  return report;
}

function generateChanges(originalDir, modifiedDir) {
  const changes = [];
  
  const originalFiles = fs.existsSync(originalDir) ? getAllFiles(originalDir) : [];
  const modifiedFiles = fs.existsSync(modifiedDir) ? getAllFiles(modifiedDir) : [];
  
  const originalSet = new Set(originalFiles);
  const modifiedSet = new Set(modifiedFiles);
  
  // 新增文件
  modifiedFiles.forEach(file => {
    if (!originalSet.has(file)) {
      const content = fs.readFileSync(path.join(modifiedDir, file), 'utf8');
      const lines = content.split('\n').length;
      changes.push({
        type: 'added',
        path: file,
        addedLines: lines,
        removedLines: 0
      });
    }
  });
  
  // 删除文件
  originalFiles.forEach(file => {
    if (!modifiedSet.has(file)) {
      const content = fs.readFileSync(path.join(originalDir, file), 'utf8');
      const lines = content.split('\n').length;
      changes.push({
        type: 'deleted',
        path: file,
        addedLines: 0,
        removedLines: lines
      });
    }
  });
  
  // 修改文件
  modifiedFiles.forEach(file => {
    if (originalSet.has(file)) {
      const original = fs.readFileSync(path.join(originalDir, file), 'utf8');
      const modified = fs.readFileSync(path.join(modifiedDir, file), 'utf8');
      
      if (original !== modified) {
        const diff = computeDiff(original, modified);
        changes.push({
          type: 'modified',
          path: file,
          addedLines: diff.added.length,
          removedLines: diff.removed.length,
          diff
        });
      }
    }
  });
  
  return changes;
}

function main() {
  const args = parseArgs();
  
  if (!args['original-dir'] || !args['modified-dir']) {
    console.log(JSON.stringify({
      success: false,
      error: '缺少必要参数: --original-dir 和 --modified-dir'
    }));
    process.exit(1);
  }
  
  const originalDir = path.resolve(args['original-dir']);
  const modifiedDir = path.resolve(args['modified-dir']);
  const format = args['output-format'] || 'markdown';
  
  try {
    const changes = generateChanges(originalDir, modifiedDir);
    
    if (format === 'json') {
      console.log(JSON.stringify({
        success: true,
        changes,
        summary: {
          added: changes.filter(c => c.type === 'added').length,
          deleted: changes.filter(c => c.type === 'deleted').length,
          modified: changes.filter(c => c.type === 'modified').length,
          total: changes.length
        }
      }, null, 2));
    } else {
      const report = generateMarkdownReport(changes, originalDir, modifiedDir);
      console.log(report);
    }
    
    process.exit(0);
  } catch (err) {
    console.log(JSON.stringify({
      success: false,
      error: err.message
    }));
    process.exit(1);
  }
}

main();
