/**
 * Code & JSON Detection, Formatting, and Syntax Highlighting Engine.
 * Lightweight, fast, zero-dependency, robust.
 */

(function (global) {
  'use strict';

  const CodeTools = {};

  // Supported language metadata
  CodeTools.LANGUAGES = [
    { id: 'auto', name: 'Auto Detect', ext: 'txt' },
    { id: 'json', name: 'JSON', ext: 'json' },
    { id: 'javascript', name: 'JavaScript', ext: 'js' },
    { id: 'typescript', name: 'TypeScript', ext: 'ts' },
    { id: 'jsx', name: 'JSX', ext: 'jsx' },
    { id: 'tsx', name: 'TSX', ext: 'tsx' },
    { id: 'html', name: 'HTML', ext: 'html' },
    { id: 'css', name: 'CSS', ext: 'css' },
    { id: 'sql', name: 'SQL', ext: 'sql' },
    { id: 'python', name: 'Python', ext: 'py' },
    { id: 'java', name: 'Java', ext: 'java' },
    { id: 'bash', name: 'Bash / Shell', ext: 'sh' },
    { id: 'xml', name: 'XML', ext: 'xml' },
    { id: 'yaml', name: 'YAML', ext: 'yml' },
    { id: 'markdown', name: 'Markdown', ext: 'md' },
    { id: 'c', name: 'C / C++', ext: 'cpp' },
    { id: 'rust', name: 'Rust', ext: 'rs' },
    { id: 'go', name: 'Go', ext: 'go' },
    { id: 'php', name: 'PHP', ext: 'php' },
    { id: 'text', name: 'Plain Text', ext: 'txt' },
  ];

  /* ---------------------------------------------------------------- Language Detection */

  CodeTools.detectLanguage = function (rawText) {
    if (!rawText || typeof rawText !== 'string') {
      return { language: 'text', confidence: 1.0, isJson: false, label: 'Plain Text' };
    }

    const trimmed = rawText.trim();
    if (trimmed.length === 0) {
      return { language: 'text', confidence: 1.0, isJson: false, label: 'Plain Text' };
    }

    // 1. JSON Check
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed === 'object' && parsed !== null) {
          return { language: 'json', confidence: 1.0, isJson: true, label: 'JSON' };
        }
      } catch (e) {
        // Might be JavaScript object or malformed JSON
      }
    }

    // 2. HTML / XML Check
    if (trimmed.startsWith('<!DOCTYPE html') ||
        trimmed.startsWith('<html') ||
        (trimmed.startsWith('<') && trimmed.endsWith('>') && /<[a-z0-9-]+(\s+[^>]+)?>/i.test(trimmed))) {
      if (trimmed.startsWith('<?xml') || /xmlns=/i.test(trimmed)) {
        return { language: 'xml', confidence: 0.95, isJson: false, label: 'XML' };
      }
      return { language: 'html', confidence: 0.95, isJson: false, label: 'HTML' };
    }

    // 3. Bash / Shell Check
    if (trimmed.startsWith('#!/bin/bash') ||
        trimmed.startsWith('#!/bin/sh') ||
        trimmed.startsWith('#!/usr/bin/env bash') ||
        /^(\$|#)\s+[a-z]+/m.test(trimmed) ||
        /\b(sudo|chmod|chown|mkdir -p|curl -|wget |npm run |npm install|yarn add|git commit|git push|apt-get)\b/m.test(trimmed)) {
      return { language: 'bash', confidence: 0.9, isJson: false, label: 'Bash' };
    }

    // 4. SQL Check
    const sqlKeywords = /\b(SELECT\s+[\s\S]+?\s+FROM|INSERT\s+INTO\s+|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|WHERE\s+\w+|GROUP\s+BY|ORDER\s+BY|INNER\s+JOIN|LEFT\s+JOIN|RIGHT\s+JOIN|CROSS\s+JOIN|UNION\s+ALL|HAVING\s+|LIMIT\s+\d+)\b/i;
    if (sqlKeywords.test(trimmed)) {
      return { language: 'sql', confidence: 0.9, isJson: false, label: 'SQL' };
    }

    // 5. CSS Check
    if (/^[.#a-zA-Z0-9_\-\s,>+~:\[\]="']+\s*\{[\s\S]*?[a-zA-Z\-]+\s*:\s*[^;]+;[\s\S]*?\}/m.test(trimmed) ||
        /@(media|keyframes|import|charset|font-face)\b/.test(trimmed)) {
      return { language: 'css', confidence: 0.88, isJson: false, label: 'CSS' };
    }

    // 6. Python Check
    if (/^\s*(def\s+\w+\s*\(.*?\)\s*:|class\s+\w+(\s*\(.*?\))?\s*:|import\s+\w+|from\s+\w+\s+import|if\s+__name__\s*==\s*['"]__main__['"]\s*:|print\(.*?\))/m.test(trimmed) &&
        !/[{}];\s*$/.test(trimmed)) {
      return { language: 'python', confidence: 0.88, isJson: false, label: 'Python' };
    }

    // 7. Java Check
    if (/\b(public\s+class\s+\w+|public\s+static\s+void\s+main|System\.out\.println|package\s+[a-z0-9_.]+|@Override|private\s+final\s+)\b/.test(trimmed)) {
      return { language: 'java', confidence: 0.9, isJson: false, label: 'Java' };
    }

    // 8. Rust / Go / C / PHP
    if (/\b(fn\s+main\s*\(\)|let\s+mut\s+|impl\s+\w+|pub\s+fn\s+)\b/.test(trimmed)) {
      return { language: 'rust', confidence: 0.88, isJson: false, label: 'Rust' };
    }
    if (/\b(package\s+main|func\s+\w+\s*\(|import\s+\(\s*".*?"\s*\))\b/.test(trimmed)) {
      return { language: 'go', confidence: 0.88, isJson: false, label: 'Go' };
    }
    if (/\b(#include\s+<[\w.]+>|int\s+main\s*\(|std::cout|printf\s*\()\b/.test(trimmed)) {
      return { language: 'c', confidence: 0.88, isJson: false, label: 'C / C++' };
    }
    if (trimmed.startsWith('<?php') || /\b(\$[a-zA-Z_]\w*\s*=|\becho\s+['"].*?['"]\s*;)/.test(trimmed)) {
      return { language: 'php', confidence: 0.88, isJson: false, label: 'PHP' };
    }

    // 9. JSX / TSX / TS / JS Check
    const hasJsxTag = /<[A-Z][A-Za-z0-9]*(\s+[^>]*?)?(\/>|>[\s\S]*?<\/[A-Z][A-Za-z0-9]*>)/.test(trimmed);
    const hasTsType = /\b(interface\s+[A-Z]\w*|type\s+[A-Z]\w*\s*=|:\s*(string|number|boolean|any|void|unknown|never|Record<|Array<)[,\);>\]=])/m.test(trimmed);
    const hasJsFeatures = /\b(const\s+\w+|let\s+\w+|var\s+\w+|function\s*\w*\s*\(|=>\s*\{?|console\.log|export\s+(default\s+)?|import\s+.*?from\s+['"]|require\(['"]|async\s+function|await\s+\w+)/.test(trimmed);

    if (hasJsxTag && hasTsType) return { language: 'tsx', confidence: 0.92, isJson: false, label: 'TSX' };
    if (hasJsxTag) return { language: 'jsx', confidence: 0.9, isJson: false, label: 'JSX' };
    if (hasTsType) return { language: 'typescript', confidence: 0.9, isJson: false, label: 'TypeScript' };
    if (hasJsFeatures) return { language: 'javascript', confidence: 0.88, isJson: false, label: 'JavaScript' };

    // 10. YAML Check
    if (/^---\s*$/m.test(trimmed) ||
        (/^[\w\s-]+:\s*([^\n]+)?$/m.test(trimmed) && /^\s*-\s+[\w\s-]+$/m.test(trimmed))) {
      return { language: 'yaml', confidence: 0.8, isJson: false, label: 'YAML' };
    }

    // 11. Markdown Check
    if (/^#{1,6}\s+.+$/m.test(trimmed) ||
        /```[\w-]*\n[\s\S]*?\n```/.test(trimmed) ||
        /\[.+?\]\(https?:\/\/.+?\)/.test(trimmed) ||
        /^\s*[*+-]\s+.+$/m.test(trimmed)) {
      return { language: 'markdown', confidence: 0.8, isJson: false, label: 'Markdown' };
    }

    return { language: 'text', confidence: 1.0, isJson: false, label: 'Plain Text' };
  };

  /* ---------------------------------------------------------------- Formatters */

  CodeTools.formatJson = function (text, indent = 2) {
    try {
      const parsed = JSON.parse(text);
      return { success: true, text: JSON.stringify(parsed, null, indent) };
    } catch (err) {
      return { success: false, text, error: err.message };
    }
  };

  CodeTools.minifyJson = function (text) {
    try {
      const parsed = JSON.parse(text);
      return { success: true, text: JSON.stringify(parsed) };
    } catch (err) {
      return { success: false, text, error: err.message };
    }
  };

  CodeTools.formatSql = function (sqlText) {
    try {
      const keywords = [
        'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'ORDER BY', 'GROUP BY', 'HAVING',
        'LIMIT', 'OFFSET', 'JOIN', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'CROSS JOIN',
        'OUTER JOIN', 'ON', 'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM',
        'CREATE TABLE', 'ALTER TABLE', 'DROP TABLE', 'UNION ALL', 'UNION', 'CASE',
        'WHEN', 'THEN', 'ELSE', 'END', 'AS', 'IN', 'NOT IN', 'BETWEEN', 'LIKE', 'IS NULL',
        'IS NOT NULL', 'EXISTS', 'DISTINCT', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX'
      ];

      let formatted = sqlText.trim();

      // Normalize keywords capitalization
      keywords.forEach((kw) => {
        const regex = new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'gi');
        formatted = formatted.replace(regex, kw);
      });

      // Split main clauses to newlines
      const majorClauses = ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT', 'OFFSET', 'SET', 'VALUES'];
      majorClauses.forEach((clause) => {
        const regex = new RegExp(`(?<!\\n)\\s*\\b(${clause})\\b`, 'g');
        formatted = formatted.replace(regex, '\n$1');
      });

      const joins = ['INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'CROSS JOIN', 'JOIN', 'UNION ALL', 'UNION'];
      joins.forEach((j) => {
        const regex = new RegExp(`(?<!\\n)\\s*\\b(${j})\\b`, 'g');
        formatted = formatted.replace(regex, '\n  $1');
      });

      // Indent AND / OR
      formatted = formatted.replace(/(?<!\n)\s*\b(AND|OR)\b/g, '\n  $1');

      return { success: true, text: formatted.trim() };
    } catch (err) {
      return { success: false, text: sqlText, error: err.message };
    }
  };

  CodeTools.formatHtmlXml = function (htmlText) {
    try {
      let formatted = '';
      let indent = 0;
      const tab = '  ';

      // Normalize tags spacing
      const tokens = htmlText.replace(/>\s*</g, '><').split(/(<[^>]+>)/g).filter(Boolean);

      tokens.forEach((token) => {
        if (!token.trim()) return;

        if (token.startsWith('</')) {
          indent = Math.max(0, indent - 1);
          formatted += `${tab.repeat(indent)}${token}\n`;
        } else if (token.startsWith('<') && !token.endsWith('/>') && !token.startsWith('<!') && !token.startsWith('<?') && !/<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)/i.test(token)) {
          formatted += `${tab.repeat(indent)}${token}\n`;
          indent += 1;
        } else if (token.startsWith('<')) {
          formatted += `${tab.repeat(indent)}${token}\n`;
        } else {
          formatted += `${tab.repeat(indent)}${token.trim()}\n`;
        }
      });

      return { success: true, text: formatted.trim() };
    } catch (err) {
      return { success: false, text: htmlText, error: err.message };
    }
  };

  CodeTools.formatCss = function (cssText) {
    try {
      let formatted = cssText
        .replace(/\s*\{\s*/g, ' {\n  ')
        .replace(/\s*;\s*/g, ';\n  ')
        .replace(/\s*\}\s*/g, '\n}\n\n')
        .replace(/  \n/g, '')
        .trim();
      return { success: true, text: formatted };
    } catch (err) {
      return { success: false, text: cssText, error: err.message };
    }
  };

  CodeTools.formatJsLike = function (codeText) {
    try {
      // Basic safe indenting of braces and semicolons
      let indent = 0;
      const tab = '  ';
      const lines = codeText.split('\n');
      const formattedLines = [];

      lines.forEach((line) => {
        let l = line.trim();
        if (!l) {
          formattedLines.push('');
          return;
        }

        if (l.startsWith('}') || l.startsWith(']') || l.startsWith(')')) {
          indent = Math.max(0, indent - 1);
        }

        formattedLines.push(tab.repeat(indent) + l);

        const openCount = (l.match(/[\{\[\(]/g) || []).length;
        const closeCount = (l.match(/[\}\]\)]/g) || []).length;
        indent += (openCount - closeCount);
        if (indent < 0) indent = 0;
      });

      return { success: true, text: formattedLines.join('\n').trim() };
    } catch (err) {
      return { success: false, text: codeText, error: err.message };
    }
  };

  CodeTools.formatCode = function (text, language) {
    if (!text || typeof text !== 'string') return { success: true, text: '' };

    const lang = (language || 'auto').toLowerCase();

    if (lang === 'json') {
      return CodeTools.formatJson(text);
    }
    if (lang === 'sql') {
      return CodeTools.formatSql(text);
    }
    if (lang === 'html' || lang === 'xml') {
      return CodeTools.formatHtmlXml(text);
    }
    if (lang === 'css') {
      return CodeTools.formatCss(text);
    }
    if (['javascript', 'typescript', 'jsx', 'tsx', 'java', 'c', 'rust', 'go', 'php'].includes(lang)) {
      return CodeTools.formatJsLike(text);
    }

    // Default: trim trailing whitespace per line
    const cleaned = text.split('\n').map(l => l.trimEnd()).join('\n');
    return { success: true, text: cleaned };
  };

  /* ---------------------------------------------------------------- Syntax Highlighter */

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  CodeTools.highlight = function (code, language) {
    if (!code) return '';
    const lang = (language || 'text').toLowerCase();

    if (lang === 'text') {
      return escapeHtml(code);
    }

    if (lang === 'json') {
      return highlightJson(code);
    }

    if (['javascript', 'typescript', 'jsx', 'tsx', 'java', 'c', 'rust', 'go', 'php'].includes(lang)) {
      return highlightJsLike(code, lang);
    }

    if (lang === 'html' || lang === 'xml') {
      return highlightHtmlXml(code);
    }

    if (lang === 'css') {
      return highlightCss(code);
    }

    if (lang === 'sql') {
      return highlightSql(code);
    }

    if (lang === 'python') {
      return highlightPython(code);
    }

    if (lang === 'bash') {
      return highlightBash(code);
    }

    if (lang === 'markdown') {
      return highlightMarkdown(code);
    }

    if (lang === 'yaml') {
      return highlightYaml(code);
    }

    return escapeHtml(code);
  };

  function highlightJson(jsonStr) {
    return jsonStr.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?|[{}[\],:])/g, (match) => {
      let cls = 'token-number';
      if (/^"/.test(match)) {
        if (/:$/.test(match)) {
          cls = 'token-key';
        } else {
          cls = 'token-string';
        }
      } else if (/true|false/.test(match)) {
        cls = 'token-bool';
      } else if (/null/.test(match)) {
        cls = 'token-null';
      } else if (/[{}[\],:]/.test(match)) {
        cls = 'token-punct';
      }
      return `<span class="${cls}">${escapeHtml(match)}</span>`;
    });
  }

  function highlightJsLike(code, lang) {
    // Tokenize strings, comments, keywords, numbers, functions, punctuation
    const tokenRegex = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|(`(?:\\.|[^`])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b(?:import|export|from|default|const|let|var|function|return|if|else|switch|case|break|continue|for|while|do|try|catch|finally|throw|new|class|extends|super|this|async|await|typeof|instanceof|void|delete|in|of|interface|type|enum|implements|public|private|protected|static|readonly|abstract|override|package|namespace|use|fn|pub|mut|impl|struct|trait|match|select|defer|go)\b)|(\b(?:true|false|null|undefined|nil|None|NaN|Infinity)\b)|(\b(?:\d+(?:\.\d+)?(?:e[+-]?\d+)?|0x[0-9a-fA-F]+)\b)|(\b[a-zA-Z_$][a-zA-Z0-9_$]*\b(?=\s*\())|([{}()\[\];,.<>=!&|?:+\-*\/%^~]+)/g;

    let lastIndex = 0;
    let out = '';
    let m;

    while ((m = tokenRegex.exec(code)) !== null) {
      if (m.index > lastIndex) {
        out += escapeHtml(code.slice(lastIndex, m.index));
      }
      const [full, comment, str, kw, boolVal, num, fnName, punct] = m;
      if (comment) {
        out += `<span class="token-comment">${escapeHtml(comment)}</span>`;
      } else if (str) {
        out += `<span class="token-string">${escapeHtml(str)}</span>`;
      } else if (kw) {
        out += `<span class="token-keyword">${escapeHtml(kw)}</span>`;
      } else if (boolVal) {
        out += `<span class="token-bool">${escapeHtml(boolVal)}</span>`;
      } else if (num) {
        out += `<span class="token-number">${escapeHtml(num)}</span>`;
      } else if (fnName) {
        out += `<span class="token-fn">${escapeHtml(fnName)}</span>`;
      } else if (punct) {
        out += `<span class="token-punct">${escapeHtml(punct)}</span>`;
      } else {
        out += escapeHtml(full);
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < code.length) {
      out += escapeHtml(code.slice(lastIndex));
    }
    return out;
  }

  function highlightHtmlXml(code) {
    const escaped = escapeHtml(code);
    return escaped
      .replace(/(&lt;!--[\s\S]*?--&gt;)/g, '<span class="token-comment">$1</span>')
      .replace(/(&lt;\/?[a-zA-Z0-9\-:]+)(\s+[^&gt;]*)?(\/?&gt;)/g, (match, tagOpen, attrs, tagClose) => {
        let formattedAttrs = '';
        if (attrs) {
          formattedAttrs = attrs.replace(/([a-zA-Z0-9\-:]+)(=(&quot;.*?&quot;|&#39;.*?&#39;|[^\s&gt;]+))?/g, (m, name, valPart, val) => {
            if (valPart) {
              return `<span class="token-attr">${name}</span>=<span class="token-string">${val}</span>`;
            }
            return `<span class="token-attr">${name}</span>`;
          });
        }
        return `<span class="token-tag">${tagOpen}</span>${formattedAttrs}<span class="token-tag">${tagClose}</span>`;
      });
  }

  function highlightCss(code) {
    const tokenRegex = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(@(?:media|keyframes|import|font-face|charset)\b)|([a-zA-Z\-]+(?=\s*:))|(#(?:[0-9a-fA-F]{3,8})\b)|(\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg|fr)\b)|([{};:])/g;

    let lastIndex = 0;
    let out = '';
    let m;

    while ((m = tokenRegex.exec(code)) !== null) {
      if (m.index > lastIndex) {
        out += escapeHtml(code.slice(lastIndex, m.index));
      }
      const [full, comment, str, atRule, propName, hexColor, unitNum, punct] = m;
      if (comment) {
        out += `<span class="token-comment">${escapeHtml(comment)}</span>`;
      } else if (str) {
        out += `<span class="token-string">${escapeHtml(str)}</span>`;
      } else if (atRule) {
        out += `<span class="token-keyword">${escapeHtml(atRule)}</span>`;
      } else if (propName) {
        out += `<span class="token-attr">${escapeHtml(propName)}</span>`;
      } else if (hexColor || unitNum) {
        out += `<span class="token-number">${escapeHtml(hexColor || unitNum)}</span>`;
      } else if (punct) {
        out += `<span class="token-punct">${escapeHtml(punct)}</span>`;
      } else {
        out += escapeHtml(full);
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < code.length) {
      out += escapeHtml(code.slice(lastIndex));
    }
    return out;
  }

  function highlightSql(code) {
    const tokenRegex = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|(\b(?:SELECT|FROM|WHERE|INSERT|INTO|UPDATE|SET|DELETE|CREATE|ALTER|DROP|TABLE|VIEW|INDEX|JOIN|INNER|LEFT|RIGHT|FULL|CROSS|OUTER|ON|AND|OR|NOT|IN|BETWEEN|LIKE|IS|NULL|EXISTS|GROUP|BY|ORDER|HAVING|LIMIT|OFFSET|UNION|ALL|AS|DISTINCT|CASE|WHEN|THEN|ELSE|END|COUNT|SUM|AVG|MIN|MAX|PRIMARY|KEY|FOREIGN|REFERENCES|DEFAULT|DATABASE|SCHEMA|VALUES)\b)|(\b\d+(?:\.\d+)?\b)|([,;()=<>+*\/-])/gi;

    let lastIndex = 0;
    let out = '';
    let m;

    while ((m = tokenRegex.exec(code)) !== null) {
      if (m.index > lastIndex) {
        out += escapeHtml(code.slice(lastIndex, m.index));
      }
      const [full, comment, str, kw, num, punct] = m;
      if (comment) {
        out += `<span class="token-comment">${escapeHtml(comment)}</span>`;
      } else if (str) {
        out += `<span class="token-string">${escapeHtml(str)}</span>`;
      } else if (kw) {
        out += `<span class="token-keyword">${escapeHtml(kw)}</span>`;
      } else if (num) {
        out += `<span class="token-number">${escapeHtml(num)}</span>`;
      } else if (punct) {
        out += `<span class="token-punct">${escapeHtml(punct)}</span>`;
      } else {
        out += escapeHtml(full);
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < code.length) {
      out += escapeHtml(code.slice(lastIndex));
    }
    return out;
  }

  function highlightPython(code) {
    const tokenRegex = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b(?:def|class|import|from|as|return|if|elif|else|for|while|try|except|finally|raise|with|yield|lambda|pass|break|continue|global|nonlocal|async|await|in|is|not|and|or)\b)|(\b(?:True|False|None)\b)|(\b(?:self|cls)\b)|(\b\d+(?:\.\d+)?\b)|(\b[a-zA-Z_]\w*\b(?=\s*\())|([{}()\[\];,.:+=\-*\/%^&|~<>!]+)/g;

    let lastIndex = 0;
    let out = '';
    let m;

    while ((m = tokenRegex.exec(code)) !== null) {
      if (m.index > lastIndex) {
        out += escapeHtml(code.slice(lastIndex, m.index));
      }
      const [full, comment, str, kw, boolVal, specialType, num, fnName, punct] = m;
      if (comment) {
        out += `<span class="token-comment">${escapeHtml(comment)}</span>`;
      } else if (str) {
        out += `<span class="token-string">${escapeHtml(str)}</span>`;
      } else if (kw) {
        out += `<span class="token-keyword">${escapeHtml(kw)}</span>`;
      } else if (boolVal) {
        out += `<span class="token-bool">${escapeHtml(boolVal)}</span>`;
      } else if (specialType) {
        out += `<span class="token-type">${escapeHtml(specialType)}</span>`;
      } else if (num) {
        out += `<span class="token-number">${escapeHtml(num)}</span>`;
      } else if (fnName) {
        out += `<span class="token-fn">${escapeHtml(fnName)}</span>`;
      } else if (punct) {
        out += `<span class="token-punct">${escapeHtml(punct)}</span>`;
      } else {
        out += escapeHtml(full);
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < code.length) {
      out += escapeHtml(code.slice(lastIndex));
    }
    return out;
  }

  function highlightBash(code) {
    const escaped = escapeHtml(code);
    return escaped
      .replace(/(#[^\n]*)/g, '<span class="token-comment">$1</span>')
      .replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g, '<span class="token-string">$1</span>')
      .replace(/\b(if|then|else|elif|fi|case|esac|for|while|until|do|done|in|function|select|return|exit)\b/g, '<span class="token-keyword">$1</span>')
      .replace(/(\$[a-zA-Z_0-9]+|\$\{[^}]+\})/g, '<span class="token-attr">$1</span>')
      .replace(/\b(sudo|chmod|chown|mkdir|rm|cp|mv|touch|cat|grep|sed|awk|echo|curl|wget|npm|git|yarn|node|docker|ssh|tar|export|alias)\b/g, '<span class="token-fn">$1</span>');
  }

  function highlightMarkdown(code) {
    const escaped = escapeHtml(code);
    return escaped
      .replace(/^(#{1,6}\s+.+)$/gm, '<span class="token-keyword">$1</span>')
      .replace(/(```[\s\S]*?```)/g, '<span class="token-comment">$1</span>')
      .replace(/(`[^`]+`)/g, '<span class="token-string">$1</span>')
      .replace(/(\*\*.*?\*\*|__.*?__)/g, '<span class="token-fn">$1</span>')
      .replace(/(\[.*?\])(\(.*?\))/g, '<span class="token-attr">$1</span><span class="token-string">$2</span>');
  }

  function highlightYaml(code) {
    const escaped = escapeHtml(code);
    return escaped
      .replace(/(#[^\n]*)/g, '<span class="token-comment">$1</span>')
      .replace(/^(\s*[\w\-\s]+:)/gm, '<span class="token-key">$1</span>')
      .replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g, '<span class="token-string">$1</span>')
      .replace(/\b(true|false|null|yes|no)\b/gi, '<span class="token-bool">$1</span>')
      .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="token-number">$1</span>');
  }

  if (typeof window !== 'undefined') {
    window.CodeTools = CodeTools;
  }
  if (typeof global !== 'undefined') {
    global.CodeTools = CodeTools;
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.CodeTools = CodeTools;
  }

})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : globalThis));
