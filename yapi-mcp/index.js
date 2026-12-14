#!/usr/bin/env node
'use strict';
/**
 * YApi MCP Server — 基于零依赖 Node.js（>= 18，内置 fetch）
 * 对接 YApi 开放 API: https://hellosean1025.github.io/yapi/openapi.html
 *
 * 环境变量（多项目，推荐）:
 *   YAPI_BASE_URL         默认服务器地址（未单独配置地址的项目共用）
 *   YAPI_P1_NAME          项目别名（工具 project 参数按它路由）
 *   YAPI_P1_TOKEN         项目 token（YApi 项目 → 设置 → token 查看）
 *   YAPI_P1_ID            项目数字 id（可选；配置后工具的 project 参数可直接传 id，如 "348"，并省去项目 id 反查请求）
 *   YAPI_P1_BASE_URL      该项目独立地址（可选，缺省继承 YAPI_BASE_URL）
 *   YAPI_P2_NAME/TOKEN/BASE_URL ... 第 2、3… 个项目依此类推
 *   YAPI_DEFAULT_PROJECT  默认项目别名（可选，缺省取第一个配置的项目）
 * 环境变量（单项目，兼容旧配置；仅未配置任何 YAPI_P{n} 时生效）:
 *   YAPI_TOKEN            项目 token（别名固定为 default）
 *   YAPI_TIMEOUT          请求超时毫秒数，默认 30000
 *   YAPI_MCP_DEBUG        置 1 时向 stderr 输出调试日志
 */

const SERVER_NAME = 'yapi-mcp';
const SERVER_VERSION = '1.0.0';
const REQUEST_TIMEOUT = parseInt(process.env.YAPI_TIMEOUT || '30000', 10);
const MAX_OUTPUT_LENGTH = 200 * 1024;
const DEBUG = process.env.YAPI_MCP_DEBUG === '1';

// ==================== 配置（多项目，全部来自环境变量） ====================

class YApiError extends Error {}

/** 项目表：别名 -> { name, baseUrl, token } */
const projects = new Map();
let defaultProjectAlias = null;
let configError = null;

function normalizeBaseUrl(raw, varName) {
  const s = (raw || '').trim().replace(/\/+$/, '');
  if (!s) return null;
  try {
    new URL(s);
  } catch (e) {
    throw new YApiError(`${varName} 无效（${s}）：必须以 http:// 或 https:// 开头。`);
  }
  return s;
}

/** 启动时扫描环境变量构建项目表：YAPI_P{n}_* 优先，均未配置时回退单项目 YAPI_TOKEN */
function loadProjects() {
  const globalBaseUrl = normalizeBaseUrl(process.env.YAPI_BASE_URL, 'YAPI_BASE_URL');

  for (let n = 1; n <= 100; n++) {
    const prefix = `YAPI_P${n}`;
    const name = (process.env[`${prefix}_NAME`] || '').trim();
    const token = (process.env[`${prefix}_TOKEN`] || '').trim();
    const id = (process.env[`${prefix}_ID`] || '').trim();
    const ownBaseUrl = process.env[`${prefix}_BASE_URL`];
    if (!name && !token && !id && ownBaseUrl == null) continue; // 该序号未配置，跳过
    if (!name) {
      throw new YApiError(`${prefix}_NAME 缺失：多项目配置需同时提供 ${prefix}_NAME（项目别名）与 ${prefix}_TOKEN（项目 token）。`);
    }
    if (!token) {
      throw new YApiError(`${prefix}_TOKEN 缺失：请在 YApi 中打开「项目 → 设置 → token」复制后填写。`);
    }
    const baseUrl = normalizeBaseUrl(ownBaseUrl, `${prefix}_BASE_URL`) || globalBaseUrl;
    if (!baseUrl) {
      throw new YApiError(`项目「${name}」未配置服务器地址：请设置全局 YAPI_BASE_URL 或 ${prefix}_BASE_URL。`);
    }
    if (projects.has(name)) {
      throw new YApiError(`项目别名重复：「${name}」(${prefix}) 与其他序号的项目重名，请更换别名。`);
    }
    if (id && !/^\d+$/.test(id)) {
      throw new YApiError(`${prefix}_ID 无效（「${id}」）：必须是纯数字项目 id，如 348（项目 URL project/{id} 中的数字）。`);
    }
    projects.set(name, { name, baseUrl, token, id: id || null });
  }

  // 单项目回退：未配置任何 YAPI_P{n} 时，YAPI_TOKEN 作为别名 default 的项目
  if (projects.size === 0) {
    const token = (process.env.YAPI_TOKEN || '').trim();
    const baseUrl = globalBaseUrl;
    if (token || baseUrl) {
      if (!token) {
        throw new YApiError('未配置项目 token：单项目请填 YAPI_TOKEN；多项目请用 YAPI_P1_NAME + YAPI_P1_TOKEN（详见 README.md）。');
      }
      if (!baseUrl) {
        throw new YApiError('未配置 YApi 服务器地址：请填 YAPI_BASE_URL（如 http://yapi.example.com，需带 http/https 协议）。');
      }
      projects.set('default', { name: 'default', baseUrl, token });
    }
  }

  if (projects.size === 0) {
    throw new YApiError(
      '未配置任何 YApi 项目。单项目：YAPI_BASE_URL + YAPI_TOKEN；多项目：YAPI_P1_NAME + YAPI_P1_TOKEN（可加 YAPI_P1_BASE_URL）等。详见 README.md。'
    );
  }

  const wantDefault = (process.env.YAPI_DEFAULT_PROJECT || '').trim();
  if (wantDefault) {
    if (!projects.has(wantDefault)) {
      throw new YApiError(`YAPI_DEFAULT_PROJECT 指向的别名不存在：「${wantDefault}」。可用别名：${[...projects.keys()].join('、')}。`);
    }
    defaultProjectAlias = wantDefault;
  } else {
    defaultProjectAlias = projects.keys().next().value;
  }
}

try {
  loadProjects();
  debug(`已加载 ${projects.size} 个 YApi 项目：${[...projects.keys()].join('、')}（默认：${defaultProjectAlias}）`);
} catch (e) {
  configError = e;
  debug('配置加载失败：', e.message);
}

/** 别名或数字项目 id → 项目配置；未命中报错并列出可用项目 */
function resolveProject(alias) {
  if (configError) throw configError;
  const key = alias != null && String(alias).trim() ? String(alias).trim() : defaultProjectAlias;
  let p = projects.get(key);
  // 按别名未命中且传入的是纯数字时，按 YAPI_P{n}_ID 匹配（链接 project/{id} 中的 id 可直接使用）
  if (!p && /^\d+$/.test(key)) {
    p = [...projects.values()].find(item => item.id === key) || null;
  }
  if (!p) {
    const usable = [...projects.values()].map(item => (item.id ? `${item.name}(id: ${item.id})` : item.name)).join('、');
    throw new YApiError(
      `未知项目「${key}」。可用项目：${usable}；省略 project 参数时使用默认项目「${defaultProjectAlias}」。`
    );
  }
  return p;
}

function debug(...args) {
  if (DEBUG) process.stderr.write('[yapi-mcp] ' + args.join(' ') + '\n');
}

// ==================== YApi HTTP 客户端 ====================

function clipText(text, max) {
  if (text == null) return '';
  const s = String(text);
  if (s.length <= max) return s;
  return s.slice(0, max) + `\n...[输出已截断：原始 ${s.length} 字符，超出上限 ${max} 字符]`;
}

/**
 * 请求 YApi 开放接口。
 * @param {string} pathname 如 /api/interface/get
 * @param {object} opts { method, query, json, form, project }
 *   project 为项目别名（省略用默认项目）；token 统一附加到 query 与 body，兼容 GET/POST 两种传法。
 */
async function yapiRequest(pathname, { method = 'GET', query = {}, json = null, form = null, project = null } = {}) {
  const proj = resolveProject(project);
  const baseUrl = proj.baseUrl;
  const token = proj.token;
  const tag = projects.size > 1 ? `[${proj.name}] ` : '';

  const url = new URL(pathname, baseUrl + '/');
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  url.searchParams.set('token', token);

  const headers = { Accept: 'application/json' };
  let body = null;
  if (json) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ ...json, token });
  } else if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams({ ...form, token }).toString();
  }

  debug(`${method} ${url.pathname}${url.search}`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  let res;
  try {
    res = await fetch(url, { method, headers, body, signal: controller.signal });
  } catch (e) {
    if (e && e.name === 'AbortError') {
      throw new YApiError(`${tag}请求 YApi 超时（${REQUEST_TIMEOUT}ms）：${method} ${pathname}`);
    }
    throw new YApiError(`${tag}无法连接 YApi 服务器 ${baseUrl}：请检查该项目的服务器地址是否正确、服务是否可达。原因：${e.message}`);
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch (e) {
    throw new YApiError(
      `${tag}YApi 返回了非 JSON 响应（HTTP ${res.status}）：请确认该项目的服务器地址指向 YApi 服务。响应片段：${clipText(text, 200)}`
    );
  }

  if (payload && typeof payload.errcode === 'number' && payload.errcode !== 0) {
    throw new YApiError(`${tag}YApi 返回错误 [errcode=${payload.errcode}]：${payload.errmsg || payload.errstr || '未知错误'}`);
  }
  return payload;
}

/** 取 payload.data（无 data 字段时返回整个 payload） */
function unwrap(payload) {
  if (payload && typeof payload === 'object' && 'data' in payload) return payload.data;
  return payload;
}

function formatResult(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return clipText(text, MAX_OUTPUT_LENGTH);
}

/** 项目 id 缓存（按别名）：token 即项目凭证，用 /api/project/get 反查 project_id */
const projectIdCache = new Map(); // 别名 -> projectId
async function resolveProjectId(explicit, project = null) {
  if (explicit) return explicit;
  if (configError) throw configError;
  const alias = project != null && String(project).trim() ? String(project).trim() : defaultProjectAlias;
  if (projectIdCache.has(alias)) return projectIdCache.get(alias);
  // 配置了 YAPI_P{n}_ID 的项目直接使用，省去 /api/project/get 反查
  const proj = projects.get(alias) || [...projects.values()].find(item => item.id === alias);
  if (proj && proj.id) {
    const numId = Number(proj.id);
    projectIdCache.set(proj.name, numId);
    return numId;
  }
  const data = unwrap(await yapiRequest('/api/project/get', { project }));
  if (data == null || data._id == null) {
    throw new YApiError(`未能从 YApi 获取项目「${alias}」的 id：token 无效或服务器响应异常。`);
  }
  projectIdCache.set(alias, data._id);
  return data._id;
}

/** 列出已配置项目（供 yapi_list_projects 使用）：反查 YApi 项目名/id，不返回 token */
async function listConfiguredProjects() {
  if (configError) throw configError;
  const result = [];
  for (const p of projects.values()) {
    const info = { name: p.name, baseUrl: p.baseUrl, isDefault: p.name === defaultProjectAlias };
    try {
      const data = unwrap(await yapiRequest('/api/project/get', { project: p.name }));
      // 配置了 YAPI_P{n}_ID 时以配置为准（与反查结果不一致说明 token/配置填错项目）
      info.yapiProjectId = p.id ? Number(p.id) : data && data._id;
      if (p.id && data && data._id != null && Number(p.id) !== Number(data._id)) {
        info.warning = `配置的项目 id（${p.id}）与 token 实际对应的项目 id（${data._id}）不一致，请检查 ${p.name} 的配置`;
      }
      info.yapiProjectName = data && data.name;
      info.desc = data && data.desc;
      if (info.yapiProjectId != null) projectIdCache.set(p.name, info.yapiProjectId);
    } catch (e) {
      if (p.id) info.yapiProjectId = Number(p.id);
      info.error = e.message;
    }
    result.push(info);
  }
  return result;
}

// ==================== 工具实现 ====================

const TOOLS = require('./tools.js')({ yapiRequest, unwrap, formatResult, resolveProjectId, listConfiguredProjects, clipText, YApiError });

// ==================== MCP 协议层（stdio + JSON-RPC 2.0） ====================

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function jsonRpcError(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleMessage(msg) {
  // notification（无 id）无需响应
  if (msg == null || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;
  if (msg.id === undefined || msg.id === null) {
    debug('notification:', msg.method);
    return;
  }

  const { id, method, params } = msg;
  try {
    let result;
    switch (method) {
      case 'initialize':
        result = {
          protocolVersion: (params && params.protocolVersion) || '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION }
        };
        break;
      case 'tools/list':
        result = {
          tools: TOOLS.map(t => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema
          }))
        };
        break;
      case 'tools/call': {
        const name = params && params.name;
        const args = (params && params.arguments) || {};
        const tool = TOOLS.find(t => t.name === name);
        if (!tool) {
          result = { content: [{ type: 'text', text: `未知工具：${name}。可用工具：${TOOLS.map(t => t.name).join(', ')}` }], isError: true };
          break;
        }
        try {
          const text = await tool.run(args);
          result = { content: [{ type: 'text', text }] };
        } catch (e) {
          result = { content: [{ type: 'text', text: `工具执行失败：${e.message}` }], isError: true };
        }
        break;
      }
      case 'ping':
        result = {};
        break;
      case 'resources/list':
        result = { resources: [] };
        break;
      case 'prompts/list':
        result = { prompts: [] };
        break;
      default:
        jsonRpcError(id, -32601, `Method not found: ${method}`);
        return;
    }
    send({ jsonrpc: '2.0', id, result });
  } catch (e) {
    jsonRpcError(id, -32603, `Internal error: ${e.message}`);
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch (e) {
      debug('忽略无法解析的行:', clipText(line, 200));
      continue;
    }
    handleMessage(msg).catch(e => debug('处理消息异常:', e.message));
  }
});
process.stdin.on('end', () => {
  debug('stdin closed, exiting');
  process.exit(0);
});

process.on('uncaughtException', err => {
  process.stderr.write(`[yapi-mcp] uncaught exception: ${err && err.stack || err}\n`);
});
process.on('unhandledRejection', err => {
  process.stderr.write(`[yapi-mcp] unhandled rejection: ${err && (err.stack || err.message) || err}\n`);
});

debug(SERVER_NAME + ' v' + SERVER_VERSION + ' 已启动（stdio）');
