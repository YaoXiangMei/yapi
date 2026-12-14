'use strict';
/**
 * YApi MCP 工具定义（由 index.js 注入依赖）
 * 工具与 YApi 开放 API 一一对应：
 * https://hellosean1025.github.io/yapi/openapi.html
 */

module.exports = function defineTools(ctx) {
  const { yapiRequest, unwrap, formatResult, resolveProjectId, listConfiguredProjects, clipText, YApiError } = ctx;

  // ---- 公共 schema 片段 ----
  const projectProp = {
    type: 'string',
    description:
      '项目别名（YAPI_P{n}_NAME）或项目数字 id（YAPI_P{n}_ID 已配置时，如 "348"，即 YApi 项目链接 project/{id} 中的数字）。' +
      '省略时使用默认项目；可用 yapi_list_projects 查看全部别名与 id。'
  };

  const projectIdProp = {
    type: 'number',
    description: '项目 id。可省略：将自动使用当前 token 对应的项目（推荐先调 yapi_get_project 确认）。'
  };

  const queryItem = {
    type: 'object',
    properties: {
      name: { type: 'string', description: '参数名' },
      example: { type: 'string', description: '示例值' },
      desc: { type: 'string', description: '说明' },
      required: { type: 'string', enum: ['1', '0'], description: '是否必须' }
    },
    required: ['name']
  };

  const headerItem = {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'header 名，如 Content-Type' },
      value: { type: 'string', description: '示例值' },
      example: { type: 'string', description: '示例值' },
      desc: { type: 'string', description: '说明' },
      required: { type: 'string', enum: ['1', '0'], description: '是否必须' }
    },
    required: ['name']
  };

  const formItem = {
    type: 'object',
    properties: {
      name: { type: 'string', description: '字段名' },
      type: { type: 'string', enum: ['text', 'file'], description: '字段类型' },
      example: { type: 'string', description: '示例值' },
      desc: { type: 'string', description: '说明' },
      required: { type: 'string', enum: ['1', '0'], description: '是否必须' }
    },
    required: ['name']
  };

  const pathParamItem = {
    type: 'object',
    properties: {
      name: { type: 'string', description: '路径参数名，如 /api/user/:id 中的 id' },
      example: { type: 'string', description: '示例值' },
      desc: { type: 'string', description: '说明' }
    },
    required: ['name']
  };

  const apiCommonProps = {
    title: { type: 'string', description: '接口名称/标题' },
    path: { type: 'string', description: '接口路径，以 / 开头，路径参数写成 :id 形式' },
    method: {
      type: 'string',
      enum: ['GET', 'POST', 'PUT', 'DELETE', 'HEAD', 'OPTIONS', 'PATCH'],
      description: '请求方法'
    },
    catid: { type: 'number', description: '所属分类 id（可用 yapi_get_categories / yapi_list_menu 查询）' },
    status: { type: 'string', enum: ['undone', 'done'], description: '接口状态：undone 未完成 / done 完成' },
    desc: { type: 'string', description: '接口描述（Markdown 或 HTML）' },
    message: { type: 'string', description: '接口备注（Mock 说明等）' },
    switch_notice: { type: 'boolean', description: '变更后是否通知项目成员' },
    req_query: { type: 'array', items: queryItem, description: 'Query 参数列表' },
    req_headers: { type: 'array', items: headerItem, description: 'Header 列表' },
    req_params: { type: 'array', items: pathParamItem, description: 'Path 路径参数列表' },
    req_body_type: { type: 'string', enum: ['json', 'form', 'raw', 'file'], description: '请求 Body 类型' },
    req_body_form: { type: 'array', items: formItem, description: 'form 类型 Body 的字段列表' },
    req_body_other: { type: 'string', description: 'json/raw 类型请求 Body 定义（JSON Schema 或 mock 模板，JSON 字符串）' },
    res_body_type: { type: 'string', enum: ['json', 'raw'], description: '返回 Body 类型' },
    res_body: { type: 'string', description: '返回数据定义（json 类型时为 mock 模板或 JSON Schema 的 JSON 字符串）' }
  };

  // ---- 工具列表 ----
  const TOOLS = [

    {
      name: 'yapi_list_projects',
      description:
        '列出 MCP 已配置的 YApi 项目（别名、服务器地址、YApi 项目 id/名称、是否默认、连接状态）。' +
        '多项目场景下先调本工具确认可用别名，再把别名传给其他工具的 project 参数。不返回 token。',
      inputSchema: { type: 'object', properties: {} },
      run: async () => {
        return formatResult(await listConfiguredProjects());
      }
    },

    {
      name: 'yapi_get_project',
      description:
        '获取指定 YApi 项目的基本信息（项目 _id、名称、描述、成员、base path 等）。' +
        '不确定 project_id 时先调用本工具。',
      inputSchema: { type: 'object', properties: { project: projectProp } },
      run: async args => {
        return formatResult(unwrap(await yapiRequest('/api/project/get', { project: args.project })));
      }
    },

    {
      name: 'yapi_get_categories',
      description:
        '获取项目的接口分类列表（轻量，仅分类 id/名称/描述）。' +
        '需要分类下的接口列表时请用 yapi_list_menu。',
      inputSchema: {
        type: 'object',
        properties: { project: projectProp, project_id: projectIdProp }
      },
      run: async args => {
        const project_id = await resolveProjectId(args.project_id, args.project);
        return formatResult(unwrap(await yapiRequest('/api/interface/getCatMenu', { query: { project_id }, project: args.project })));
      }
    },

    {
      name: 'yapi_list_menu',
      description:
        '获取项目的完整接口菜单树（所有分类及各分类下的接口列表）。' +
        '默认输出精简摘要（分类信息 + 接口 id/名称/路径/方法/状态）；full=true 时返回 YApi 原始数据（含参数与返回体定义，数据量可能很大）。' +
        '查找接口时建议先用本工具定位接口 id，再用 yapi_get_interface 获取完整定义。',
      inputSchema: {
        type: 'object',
        properties: {
          project: projectProp,
          project_id: projectIdProp,
          full: { type: 'boolean', description: '返回原始完整数据（默认 false 精简）' }
        }
      },
      run: async args => {
        const project_id = await resolveProjectId(args.project_id, args.project);
        const data = unwrap(await yapiRequest('/api/interface/list_menu', { query: { project_id }, project: args.project }));
        if (args.full) return formatResult(data);
        const summary = (Array.isArray(data) ? data : []).map(cat => ({
          catid: cat._id,
          name: cat.name,
          desc: cat.desc,
          count: Array.isArray(cat.list) ? cat.list.length : 0,
          list: (Array.isArray(cat.list) ? cat.list : []).map(api => ({
            id: api._id,
            title: api.title,
            path: api.path,
            method: api.method,
            status: api.status
          }))
        }));
        return formatResult(summary);
      }
    },

    {
      name: 'yapi_list_interfaces',
      description:
        '分页获取项目接口列表（简要字段：id、标题、路径、方法、状态等）。' +
        'keyword 用于按标题/路径在结果中过滤（提供 keyword 时默认拉取较多条）。需要完整接口定义请用 yapi_get_interface。',
      inputSchema: {
        type: 'object',
        properties: {
          project: projectProp,
          project_id: projectIdProp,
          page: { type: 'number', description: '页码，默认 1' },
          limit: { type: 'number', description: '每页数量，默认 20；需要全部数据时可设为 1000' },
          keyword: { type: 'string', description: '按接口标题/路径过滤（客户端过滤）' }
        }
      },
      run: async args => {
        const project_id = await resolveProjectId(args.project_id, args.project);
        const page = args.page || 1;
        const limit = args.keyword && args.limit == null ? 1000 : (args.limit || 20);
        const data = unwrap(await yapiRequest('/api/interface/list', { query: { project_id, page, limit }, project: args.project }));
        let list = Array.isArray(data) ? data : (data && data.list) || [];
        if (args.keyword) {
          const kw = String(args.keyword).toLowerCase();
          list = list.filter(
            i => (i.title || '').toLowerCase().includes(kw) || (i.path || '').toLowerCase().includes(kw)
          );
        }
        return formatResult({ total: list.length, page, limit, list });
      }
    },

    {
      name: 'yapi_list_cat_interfaces',
      description: '获取某个分类下的接口列表（分页，简要字段）。',
      inputSchema: {
        type: 'object',
        properties: {
          project: projectProp,
          catid: { type: 'number', description: '分类 id（可通过 yapi_get_categories / yapi_list_menu 获取）' },
          page: { type: 'number', description: '页码，默认 1' },
          limit: { type: 'number', description: '每页数量，默认 20，可设为 1000 获取全部' }
        },
        required: ['catid']
      },
      run: async args => {
        if (args.catid == null) throw new YApiError('缺少必填参数 catid（分类 id）。');
        const data = unwrap(
          await yapiRequest('/api/interface/list_cat', {
            query: { catid: args.catid, page: args.page || 1, limit: args.limit || 20 },
            project: args.project
          })
        );
        let list = Array.isArray(data) ? data : (data && data.list) || [];
        return formatResult({ total: list.length, list });
      }
    },

    {
      name: 'yapi_get_interface',
      description:
        '获取接口完整详情（含 Query/Header/Body 参数定义、返回数据定义、Mock、备注等）。' +
        '接口 id 可通过 yapi_list_menu / yapi_list_interfaces 获取。',
      inputSchema: {
        type: 'object',
        properties: { project: projectProp, id: { type: 'number', description: '接口 id' } },
        required: ['id']
      },
      run: async args => {
        if (args.id == null) throw new YApiError('缺少必填参数 id（接口 id）。');
        return formatResult(unwrap(await yapiRequest('/api/interface/get', { query: { id: args.id }, project: args.project })));
      }
    },

    {
      name: 'yapi_add_interface',
      description: '在指定分类下新增一个接口定义。',
      inputSchema: {
        type: 'object',
        properties: { project: projectProp, ...apiCommonProps },
        required: ['catid', 'title', 'path', 'method']
      },
      run: async args => {
        const payload = buildApiPayload(args);
        return formatResult(unwrap(await yapiRequest('/api/interface/add', { method: 'POST', json: payload, project: args.project })));
      }
    },

    {
      name: 'yapi_update_interface',
      description:
        '更新一个已存在的接口（全量覆盖式更新）。' +
        '强烈建议：先用 yapi_get_interface 获取现有定义，在其基础上修改后整体提交，否则未提供的字段可能被重置。',
      inputSchema: {
        type: 'object',
        properties: { project: projectProp, id: { type: 'number', description: '接口 id（必填）' }, ...apiCommonProps },
        required: ['id']
      },
      run: async args => {
        if (args.id == null) throw new YApiError('缺少必填参数 id（接口 id）。');
        const payload = buildApiPayload(args);
        return formatResult(unwrap(await yapiRequest('/api/interface/up', { method: 'POST', json: payload, project: args.project })));
      }
    },

    {
      name: 'yapi_save_interface',
      description:
        '新增或更新接口（upsert）：YApi 按 path + method 判断项目内是否已存在，存在则更新，否则新增。' +
        '适合同步/幂等写入接口定义。',
      inputSchema: {
        type: 'object',
        properties: { project: projectProp, ...apiCommonProps },
        required: ['catid', 'title', 'path', 'method']
      },
      run: async args => {
        const payload = buildApiPayload(args);
        return formatResult(unwrap(await yapiRequest('/api/interface/save', { method: 'POST', json: payload, project: args.project })));
      }
    },

    {
      name: 'yapi_add_category',
      description: '新增接口分类（分组），返回新分类 _id，可作为 catid 用于 yapi_add_interface。',
      inputSchema: {
        type: 'object',
        properties: {
          project: projectProp,
          name: { type: 'string', description: '分类名称' },
          desc: { type: 'string', description: '分类描述' },
          project_id: projectIdProp
        },
        required: ['name']
      },
      run: async args => {
        if (!args.name) throw new YApiError('缺少必填参数 name（分类名称）。');
        const project_id = await resolveProjectId(args.project_id, args.project);
        return formatResult(
          unwrap(
            await yapiRequest('/api/interface/add_cat', {
              method: 'POST',
              form: { project_id, name: args.name, desc: args.desc || '' },
              project: args.project
            })
          )
        );
      }
    },

    {
      name: 'yapi_import_data',
      description:
        '服务端数据导入：将 swagger 等 JSON 数据导入 YApi 项目（可传 json 字符串或 url）。' +
        'merge：normal 普通模式（仅新增）/ good 智能合并 / merge 完全覆盖。',
      inputSchema: {
        type: 'object',
        properties: {
          project: projectProp,
          type: { type: 'string', description: '导入方式，常用 swagger（也支持 har、postman、yapi 等，取决于服务端安装的数据导入插件）' },
          merge: { type: 'string', enum: ['normal', 'good', 'merge'], description: '同步方式：normal 普通模式 / good 智能合并 / merge 完全覆盖' },
          json: { type: 'string', description: '导入数据 JSON（序列化后的字符串，勿传 object）' },
          url: { type: 'string', description: '导入数据 url（服务端将从此 url 拉取数据）' }
        },
        required: ['type', 'merge']
      },
      run: async args => {
        if (!args.json && !args.url) {
          throw new YApiError('json 与 url 至少提供一个。');
        }
        const form = { type: args.type, merge: args.merge };
        if (args.json) form.json = typeof args.json === 'string' ? args.json : JSON.stringify(args.json);
        if (args.url) form.url = args.url;
        return formatResult(unwrap(await yapiRequest('/api/open/import_data', { method: 'POST', form, project: args.project })));
      }
    }
  ];

  /** 组装接口定义 body：过滤 undefined，字段类型规范化 */
  function buildApiPayload(args) {
    const keys = [
      'catid', 'title', 'path', 'method', 'status', 'desc', 'message', 'switch_notice',
      'req_query', 'req_headers', 'req_params', 'req_body_type', 'req_body_form',
      'req_body_other', 'res_body_type', 'res_body', 'id'
    ];
    const payload = {};
    for (const k of keys) {
      if (args[k] === undefined) continue;
      payload[k] = args[k];
    }
    if (payload.catid == null && !payload.id) {
      throw new YApiError('新增接口必须提供 catid（分类 id），可先用 yapi_get_categories 查询。');
    }
    if (payload.title == null && !payload.id) throw new YApiError('缺少接口标题 title。');
    if (payload.path == null && !payload.id) throw new YApiError('缺少接口路径 path（以 / 开头）。');
    if (payload.method == null && !payload.id) throw new YApiError('缺少请求方法 method。');
    if (typeof payload.method === 'string') payload.method = payload.method.toUpperCase();
    // 数组类字段：对象转 JSON 字符串由 YApi 自行处理；这里保留数组原样传递
    return payload;
  }

  return TOOLS;
};
