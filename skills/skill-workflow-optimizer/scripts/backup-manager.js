#!/usr/bin/env node
/**
 * Skill 文件备份与版本管理器
 * 
 * 功能：
 * 1. 创建带时间戳的备份
 * 2. 列出历史备份
 * 3. 恢复到指定版本
 * 4. 清理过期备份
 * 
 * 输入：
 *   --action=create|list|restore|cleanup
 *   --skill-path=<skill目录路径>
 *   [--backup-id=<备份ID>] (restore时需要)
 *   [--keep-days=<天数>] (cleanup时使用，默认30天)
 * 
 * 输出：JSON格式到stdout
 *   {
 *     "success": true|false,
 *     "action": "create|list|restore|cleanup",
 *     "backupId": "20260326_143052_abc123", // create/restore时
 *     "backups": [...], // list时
 *     "restoredFiles": [...], // restore时
 *     "deletedCount": 0, // cleanup时
 *     "message": "...",
 *     "error": null
 *   }
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 解析命令行参数
function parseArgs() {
  const args = {};
  process.argv.slice(2).forEach(arg => {
    const match = arg.match(/^--([\w-]+)=(.+)$/);
    if (match) args[match[1]] = match[2];
  });
  return args;
}

// 生成备份ID
function generateBackupId() {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const random = crypto.randomBytes(3).toString('hex');
  return `${timestamp}_${random}`;
}

// 获取备份目录
function getBackupDir(skillPath) {
  return path.join(skillPath, '.backup');
}

// 创建备份
function createBackup(skillPath) {
  const backupId = generateBackupId();
  const backupDir = path.join(getBackupDir(skillPath), backupId);
  
  // 确保备份目录存在
  fs.mkdirSync(backupDir, { recursive: true });
  
  // 复制所有文件（排除 .backup 和 node_modules）
  const excludeDirs = ['.backup', 'node_modules', '.git'];
  const copiedFiles = [];
  
  function copyRecursive(src, dest, relativePath = '') {
    const stat = fs.statSync(src);
    
    if (stat.isDirectory()) {
      if (excludeDirs.includes(path.basename(src))) return;
      
      fs.mkdirSync(dest, { recursive: true });
      const entries = fs.readdirSync(src);
      entries.forEach(entry => {
        copyRecursive(
          path.join(src, entry),
          path.join(dest, entry),
          path.join(relativePath, entry)
        );
      });
    } else {
      fs.copyFileSync(src, dest);
      copiedFiles.push(relativePath);
    }
  }
  
  copyRecursive(skillPath, backupDir);
  
  // 写入元数据
  const metadata = {
    backupId,
    createdAt: new Date().toISOString(),
    skillPath: path.basename(skillPath),
    fileCount: copiedFiles.length,
    files: copiedFiles.slice(0, 50) // 只记录前50个文件
  };
  
  fs.writeFileSync(
    path.join(backupDir, '.backup-meta.json'),
    JSON.stringify(metadata, null, 2)
  );
  
  return {
    success: true,
    action: 'create',
    backupId,
    fileCount: copiedFiles.length,
    backupPath: backupDir,
    message: `备份创建成功: ${backupId} (${copiedFiles.length} 个文件)`
  };
}

// 列出备份
function listBackups(skillPath) {
  const backupRoot = getBackupDir(skillPath);
  
  if (!fs.existsSync(backupRoot)) {
    return {
      success: true,
      action: 'list',
      backups: [],
      message: '暂无备份记录'
    };
  }
  
  const entries = fs.readdirSync(backupRoot);
  const backups = [];
  
  entries.forEach(entry => {
    const metaPath = path.join(backupRoot, entry, '.backup-meta.json');
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      backups.push({
        backupId: meta.backupId,
        createdAt: meta.createdAt,
        fileCount: meta.fileCount,
        skillPath: meta.skillPath
      });
    }
  });
  
  // 按时间倒序
  backups.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  
  return {
    success: true,
    action: 'list',
    backups,
    message: `找到 ${backups.length} 个备份`
  };
}

// 恢复备份
function restoreBackup(skillPath, backupId) {
  const backupDir = path.join(getBackupDir(skillPath), backupId);
  
  if (!fs.existsSync(backupDir)) {
    return {
      success: false,
      action: 'restore',
      error: `备份不存在: ${backupId}`
    };
  }
  
  // 先创建当前状态的备份（以防万一）
  const preRestoreBackup = createBackup(skillPath);
  
  const restoredFiles = [];
  
  function restoreRecursive(src, dest) {
    const stat = fs.statSync(src);
    const basename = path.basename(src);
    
    if (basename === '.backup-meta.json') return;
    
    if (stat.isDirectory()) {
      if (!fs.existsSync(dest)) {
        fs.mkdirSync(dest, { recursive: true });
      }
      const entries = fs.readdirSync(src);
      entries.forEach(entry => {
        restoreRecursive(path.join(src, entry), path.join(dest, entry));
      });
    } else {
      fs.copyFileSync(src, dest);
      restoredFiles.push(path.relative(skillPath, dest));
    }
  }
  
  // 恢复文件
  const entries = fs.readdirSync(backupDir);
  entries.forEach(entry => {
    if (entry === '.backup-meta.json') return;
    const srcPath = path.join(backupDir, entry);
    const destPath = path.join(skillPath, entry);
    restoreRecursive(srcPath, destPath);
  });
  
  return {
    success: true,
    action: 'restore',
    backupId,
    preRestoreBackupId: preRestoreBackup.backupId,
    restoredFiles: restoredFiles.slice(0, 20),
    restoredCount: restoredFiles.length,
    message: `恢复成功: ${backupId} (${restoredFiles.length} 个文件)，当前状态已备份至 ${preRestoreBackup.backupId}`
  };
}

// 清理过期备份
function cleanupBackups(skillPath, keepDays = 30) {
  const backupRoot = getBackupDir(skillPath);
  
  if (!fs.existsSync(backupRoot)) {
    return {
      success: true,
      action: 'cleanup',
      deletedCount: 0,
      message: '备份目录不存在'
    };
  }
  
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - keepDays);
  
  const entries = fs.readdirSync(backupRoot);
  let deletedCount = 0;
  
  entries.forEach(entry => {
    const backupPath = path.join(backupRoot, entry);
    const metaPath = path.join(backupPath, '.backup-meta.json');
    
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      const backupDate = new Date(meta.createdAt);
      
      if (backupDate < cutoffDate) {
        fs.rmSync(backupPath, { recursive: true });
        deletedCount++;
      }
    }
  });
  
  return {
    success: true,
    action: 'cleanup',
    deletedCount,
    keepDays,
    message: `清理完成: 删除了 ${deletedCount} 个过期备份（保留 ${keepDays} 天内）`
  };
}

// 主函数
function main() {
  const args = parseArgs();
  
  if (!args.action || !args['skill-path']) {
    console.log(JSON.stringify({
      success: false,
      error: '缺少必要参数: --action 和 --skill-path'
    }));
    process.exit(1);
  }
  
  const skillPath = path.resolve(args['skill-path']);
  
  if (!fs.existsSync(skillPath)) {
    console.log(JSON.stringify({
      success: false,
      error: `Skill 路径不存在: ${skillPath}`
    }));
    process.exit(1);
  }
  
  let result;
  
  switch (args.action) {
    case 'create':
      result = createBackup(skillPath);
      break;
    case 'list':
      result = listBackups(skillPath);
      break;
    case 'restore':
      if (!args['backup-id']) {
        result = { success: false, error: '恢复操作需要 --backup-id 参数' };
      } else {
        result = restoreBackup(skillPath, args['backup-id']);
      }
      break;
    case 'cleanup':
      result = cleanupBackups(skillPath, parseInt(args['keep-days'] || '30'));
      break;
    default:
      result = { success: false, error: `未知的操作: ${args.action}` };
  }
  
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.success ? 0 : 1);
}

main();
