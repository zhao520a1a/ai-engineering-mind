#!/usr/bin/env node
/**
 * Skill 验证脚本模板
 * 
 * 适用场景：验证 Skill 文件完整性、数据契约一致性
 * 执行环境：Node.js (Bash)
 * 
 * 使用方式：
 * 1. 复制此文件到 skill 的 scripts/ 目录
 * 2. 根据 skill 特点修改验证规则
 * 3. 在 SKILL.md 中通过 Bash 调用
 * 
 * 输入：--skill-path=<skill目录路径>
 * 输出：JSON 格式的验证报告
 */

const fs = require('fs');
const path = require('path');

function parseArgs() {
  const args = {};
  process.argv.slice(2).forEach(arg => {
    const match = arg.match(/^--(\w+)=(.+)$/);
    if (match) args[match[1]] = match[2];
  });
  return args;
}

// ==================== 验证规则（AI 根据 Skill 特点修改）====================

const VALIDATION_RULES = {
  // 文件存在性检查
  files: {
    'SKILL.md': { required: true },
    'scripts/': { required: false, type: 'directory' },
    'references/': { required: false, type: 'directory' }
  },
  
  // SKILL.md 内容检查
  skillMd: {
    requiredSections: [
      'Context',
      'Instructions'
    ],
    requiredFields: [
      { pattern: /^name:\s*(.+)$/m, name: 'Skill 名称' },
      { pattern: /^description:\s*(.+)$/m, name: 'Skill 描述' }
    ]
  },
  
  // 脚本引用检查
  scripts: {
    checkReferences: true, // 检查 SKILL.md 中引用的脚本是否存在
    checkExecutable: true  // 检查脚本是否有执行权限
  }
};

// ==================== 验证器实现 ====================

class SkillValidator {
  constructor(skillPath) {
    this.skillPath = skillPath;
    this.errors = [];
    this.warnings = [];
    this.info = [];
  }
  
  validate() {
    this.checkStructure();
    this.checkSkillMd();
    this.checkScripts();
    
    return {
      valid: this.errors.length === 0,
      errors: this.errors,
      warnings: this.warnings,
      info: this.info,
      summary: this.generateSummary()
    };
  }
  
  checkStructure() {
    const { files } = VALIDATION_RULES;
    
    for (const [filePath, config] of Object.entries(files)) {
      const fullPath = path.join(this.skillPath, filePath);
      const exists = fs.existsSync(fullPath);
      
      if (config.required && !exists) {
        this.errors.push({
          type: 'MISSING_REQUIRED_FILE',
          file: filePath,
          message: `缺少必需文件/目录: ${filePath}`
        });
      } else if (exists && config.type === 'directory') {
        const stat = fs.statSync(fullPath);
        if (!stat.isDirectory()) {
          this.errors.push({
            type: 'EXPECTED_DIRECTORY',
            file: filePath,
            message: `${filePath} 应该是目录，但实际是文件`
          });
        }
      } else if (exists) {
        this.info.push({
          type: 'FILE_EXISTS',
          file: filePath
        });
      }
    }
  }
  
  checkSkillMd() {
    const skillMdPath = path.join(this.skillPath, 'SKILL.md');
    
    if (!fs.existsSync(skillMdPath)) {
      this.errors.push({
        type: 'MISSING_SKILL_MD',
        message: 'SKILL.md 文件不存在'
      });
      return;
    }
    
    const content = fs.readFileSync(skillMdPath, 'utf8');
    
    // 检查必需章节
    const { requiredSections, requiredFields } = VALIDATION_RULES.skillMd;
    
    requiredSections.forEach(section => {
      const pattern = new RegExp(`^##\\s*${section}`, 'm');
      if (!pattern.test(content)) {
        this.warnings.push({
          type: 'MISSING_SECTION',
          section,
          message: `SKILL.md 缺少建议的章节: ## ${section}`
        });
      }
    });
    
    // 检查必需字段
    requiredFields.forEach(field => {
      if (!field.pattern.test(content)) {
        this.errors.push({
          type: 'MISSING_FIELD',
          field: field.name,
          message: `SKILL.md 缺少字段: ${field.name}`
        });
      }
    });
    
    // 提取脚本引用
    this.scriptReferences = this.extractScriptReferences(content);
  }
  
  extractScriptReferences(content) {
    const references = [];
    
    // 匹配各种脚本引用模式
    const patterns = [
      /scripts\/([\w-]+\.(?:js|sh|py))/g,
      /references\/([\w-]+\.(?:js|sh|py))/g,
      /`\.?\/?scripts\/([\w-]+\.(?:js|sh|py))`/g
    ];
    
    patterns.forEach(pattern => {
      let match;
      while ((match = pattern.exec(content)) !== null) {
        references.push(match[1]);
      }
    });
    
    return [...new Set(references)];
  }
  
  checkScripts() {
    if (!VALIDATION_RULES.scripts.checkReferences) return;
    
    const scriptsDir = path.join(this.skillPath, 'scripts');
    
    this.scriptReferences.forEach(scriptName => {
      const scriptPath = path.join(scriptsDir, scriptName);
      
      if (!fs.existsSync(scriptPath)) {
        this.errors.push({
          type: 'MISSING_REFERENCED_SCRIPT',
          script: scriptName,
          message: `SKILL.md 引用的脚本不存在: scripts/${scriptName}`
        });
      } else {
        this.info.push({
          type: 'SCRIPT_FOUND',
          script: scriptName
        });
        
        // 检查执行权限
        if (VALIDATION_RULES.scripts.checkExecutable) {
          try {
            fs.accessSync(scriptPath, fs.constants.X_OK);
          } catch {
            this.warnings.push({
              type: 'SCRIPT_NOT_EXECUTABLE',
              script: scriptName,
              message: `脚本缺少执行权限: scripts/${scriptName}`
            });
          }
        }
      }
    });
  }
  
  generateSummary() {
    return {
      totalChecks: this.errors.length + this.warnings.length + this.info.length,
      errorCount: this.errors.length,
      warningCount: this.warnings.length,
      infoCount: this.info.length,
      status: this.errors.length === 0 ? 'PASS' : 'FAIL'
    };
  }
}

// ==================== 主函数 ====================

function main() {
  const args = parseArgs();
  
  if (!args['skill-path']) {
    console.log(JSON.stringify({
      success: false,
      error: '缺少必要参数: --skill-path=<skill目录路径>'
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
  
  const validator = new SkillValidator(skillPath);
  const result = validator.validate();
  
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.valid ? 0 : 1);
}

main();
