/**
 * 浏览器数据提取脚本模板
 * 
 * 适用场景：从网页 DOM 中提取结构化数据
 * 执行环境：浏览器 (evaluate)
 * 
 * 使用方式：
 * 1. 复制此文件到 skill 的 scripts/ 目录
 * 2. 修改 CONFIG 部分
 * 3. 在 SKILL.md 中通过 evaluate 调用
 * 
 * 输入：通过全局变量 CONFIG 传递配置
 * 输出：JSON 字符串到控制台
 */

(function() {
  'use strict';
  
  // ==================== 配置区域（AI 只需修改这里）====================
  const CONFIG = {
    // 选择器配置
    selectors: {
      // 示例：列表项选择器
      items: '.item-selector',
      // 示例：字段映射
      fields: {
        title: '.title',
        description: '.desc',
        link: { selector: 'a', attr: 'href' },
        timestamp: { selector: '.time', transform: 'date' }
      }
    },
    
    // 分页配置（可选）
    pagination: {
      enabled: false,
      nextButton: '.next-page',
      maxPages: 5
    },
    
    // 输出配置
    output: {
      maxItems: 100,
      includeRaw: false
    }
  };
  
  // ==================== 核心逻辑（通常不需要修改）====================
  
  function extractField(element, fieldConfig) {
    if (typeof fieldConfig === 'string') {
      const el = element.querySelector(fieldConfig);
      return el ? el.textContent.trim() : null;
    }
    
    const el = element.querySelector(fieldConfig.selector);
    if (!el) return null;
    
    let value = fieldConfig.attr 
      ? el.getAttribute(fieldConfig.attr)
      : el.textContent.trim();
    
    // 数据转换
    if (fieldConfig.transform) {
      switch (fieldConfig.transform) {
        case 'date':
          value = new Date(value).toISOString();
          break;
        case 'number':
          value = parseFloat(value.replace(/[^\d.-]/g, ''));
          break;
        case 'url':
          value = new URL(value, window.location.href).href;
          break;
      }
    }
    
    return value;
  }
  
  function extractItem(element, fieldConfigs) {
    const item = {};
    
    for (const [key, config] of Object.entries(fieldConfigs)) {
      try {
        item[key] = extractField(element, config);
      } catch (e) {
        item[key] = null;
        item[`_${key}_error`] = e.message;
      }
    }
    
    return item;
  }
  
  function diagnoseResults(items, selectors) {
    const diagnosis = {
      totalFound: items.length,
      fieldCoverage: {},
      sample: items.slice(0, 3)
    };
    
    // 计算字段覆盖率
    const fields = Object.keys(selectors.fields);
    fields.forEach(field => {
      const hasValue = items.filter(i => i[field] != null).length;
      diagnosis.fieldCoverage[field] = {
        count: hasValue,
        rate: Math.round((hasValue / items.length) * 100) + '%'
      };
    });
    
    return diagnosis;
  }
  
  // ==================== 执行 ====================
  
  try {
    const items = [];
    const elements = document.querySelectorAll(CONFIG.selectors.items);
    
    elements.forEach((el, index) => {
      if (items.length >= CONFIG.output.maxItems) return;
      
      const item = extractItem(el, CONFIG.selectors.fields);
      item._index = index;
      
      if (CONFIG.output.includeRaw) {
        item._raw = el.outerHTML.slice(0, 500);
      }
      
      items.push(item);
    });
    
    const result = {
      success: true,
      url: window.location.href,
      timestamp: new Date().toISOString(),
      data: items,
      diagnosis: diagnoseResults(items, CONFIG.selectors),
      config: {
        maxItems: CONFIG.output.maxItems,
        actualItems: items.length
      }
    };
    
    console.log(JSON.stringify(result, null, 2));
    return JSON.stringify(result);
    
  } catch (error) {
    const errorResult = {
      success: false,
      error: error.message,
      stack: error.stack,
      url: window.location.href
    };
    console.log(JSON.stringify(errorResult, null, 2));
    return JSON.stringify(errorResult);
  }
})();
