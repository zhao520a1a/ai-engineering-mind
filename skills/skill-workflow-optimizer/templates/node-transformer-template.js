#!/usr/bin/env node
/**
 * Node.js 数据转换脚本模板
 * 
 * 适用场景：文件处理、数据转换、格式生成
 * 执行环境：Node.js (Bash)
 * 
 * 使用方式：
 * 1. 复制此文件到 skill 的 scripts/ 目录
 * 2. 修改 TRANSFORM 函数
 * 3. 在 SKILL.md 中通过 Bash 调用
 * 
 * 输入：--input=<文件路径> [--output=<输出路径>] [--config=<JSON字符串>]
 * 输出：JSON 到 stdout
 */

const fs = require('fs');
const path = require('path');

// ==================== 配置解析 ====================

function parseArgs() {
  const args = { config: {} };
  process.argv.slice(2).forEach(arg => {
    const match = arg.match(/^--(\w+)=(.+)$/);
    if (match) {
      const key = match[1];
      const value = match[2];
      if (key === 'config') {
        try {
          args.config = JSON.parse(value);
        } catch {
          args.config = value;
        }
      } else {
        args[key] = value;
      }
    }
  });
  return args;
}

// ==================== 数据转换逻辑（AI 修改这里）====================

/**
 * 数据转换函数
 * @param {Array|Object} data - 输入数据
 * @param {Object} config - 配置参数
 * @returns {Object} 转换结果
 */
function TRANSFORM(data, config) {
  // 示例：简单的数据映射和过滤
  const result = {
    meta: {
      inputCount: Array.isArray(data) ? data.length : 1,
      transformTime: new Date().toISOString()
    },
    data: null
  };
  
  // 根据配置执行不同的转换
  if (config.operation === 'filter') {
    // 过滤操作示例
    result.data = Array.isArray(data) 
      ? data.filter(item => item[config.field] === config.value)
      : data;
  } else if (config.operation === 'map') {
    // 映射操作示例
    result.data = Array.isArray(data)
      ? data.map(item => ({
          [config.outputField]: item[config.inputField]
        }))
      : data;
  } else if (config.operation === 'group') {
    // 分组操作示例
    const groups = {};
    if (Array.isArray(data)) {
      data.forEach(item => {
        const key = item[config.groupBy];
        if (!groups[key]) groups[key] = [];
        groups[key].push(item);
      });
    }
    result.data = groups;
  } else {
    // 默认：原样返回
    result.data = data;
  }
  
  // 添加统计信息
  result.stats = {
    outputCount: Array.isArray(result.data) ? result.data.length : 
                 typeof result.data === 'object' ? Object.keys(result.data).length : 1
  };
  
  return result;
}

// ==================== 输入解析器（根据需求修改）====================

function parseInput(inputPath) {
  const content = fs.readFileSync(inputPath, 'utf8');
  const ext = path.extname(inputPath).toLowerCase();
  
  switch (ext) {
    case '.json':
      return JSON.parse(content);
    case '.csv':
      // 简单 CSV 解析
      const lines = content.split('\n').filter(l => l.trim());
      const headers = lines[0].split(',').map(h => h.trim());
      return lines.slice(1).map(line => {
        const values = line.split(',');
        const obj = {};
        headers.forEach((h, i) => {
          obj[h] = values[i]?.trim() || '';
        });
        return obj;
      });
    case '.md':
    case '.txt':
      return { content, lines: content.split('\n') };
    default:
      return { raw: content };
  }
}

function formatOutput(data, format) {
  switch (format) {
    case 'json':
      return JSON.stringify(data, null, 2);
    case 'csv':
      if (!Array.isArray(data)) return '';
      const keys = Object.keys(data[0] || {});
      const header = keys.join(',');
      const rows = data.map(row => 
        keys.map(k => {
          const val = row[k] || '';
          return String(val).includes(',') ? `"${val}"` : val;
        }).join(',')
      );
      return [header, ...rows].join('\n');
    case 'md':
    case 'markdown':
      if (Array.isArray(data)) {
        return data.map(item => {
          return Object.entries(item)
            .map(([k, v]) => `- **${k}**: ${v}`)
            .join('\n');
        }).join('\n\n---\n\n');
      }
      return JSON.stringify(data, null, 2);
    default:
      return JSON.stringify(data, null, 2);
  }
}

// ==================== 主函数 ====================

function main() {
  const args = parseArgs();
  
  // 验证输入
  if (!args.input) {
    console.log(JSON.stringify({
      success: false,
      error: '缺少必要参数: --input=<文件路径>'
    }));
    process.exit(1);
  }
  
  if (!fs.existsSync(args.input)) {
    console.log(JSON.stringify({
      success: false,
      error: `输入文件不存在: ${args.input}`
    }));
    process.exit(1);
  }
  
  try {
    // 解析输入
    const inputData = parseInput(args.input);
    
    // 执行转换
    const result = TRANSFORM(inputData, args.config);
    
    // 格式化输出
    const outputFormat = args.format || 'json';
    const output = formatOutput(result.data, outputFormat);
    
    // 写入文件（如果指定了输出路径）
    if (args.output) {
      fs.mkdirSync(path.dirname(args.output), { recursive: true });
      fs.writeFileSync(args.output, output);
    }
    
    // 输出结果
    console.log(JSON.stringify({
      success: true,
      input: args.input,
      output: args.output,
      format: outputFormat,
      stats: result.stats,
      meta: result.meta,
      preview: output.slice(0, 1000) + (output.length > 1000 ? '...' : '')
    }, null, 2));
    
    process.exit(0);
    
  } catch (error) {
    console.log(JSON.stringify({
      success: false,
      error: error.message,
      stack: error.stack
    }));
    process.exit(1);
  }
}

main();
