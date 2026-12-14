# YApi MCP Server（多项目版）

零依赖 Node.js 实现的 [YApi 开放 API](https://hellosean1025.github.io/yapi/openapi.html) MCP（Model Context Protocol）服务器。无需 `npm install`，Node.js >= 18 直接运行。

支持**多项目多 token**：一个 MCP 服务器同时连接多个 YApi 项目（可在不同 YApi 服务器上），全部通过环境变量配置，不需要任何配置文件。

## 工具列表（12 个）

| 工具 | 对应 YApi 接口 | 说明 |
|---|---|---|
| `yapi_list_projects` | - | 列出已配置的项目（别名/地址/YApi 项目 id/名称，不返回 token） |
| `yapi_get_project` | `GET /api/project/get` | 项目基本信息 |
| `yapi_get_categories` | `GET /api/interface/getCatMenu` | 接口分类列表（轻量） |
| `yapi_list_menu` | `GET /api/interface/list_menu` | 完整菜单树（默认精简，`full=true` 返回原始数据） |
| `yapi_list_interfaces` | `GET /api/interface/list` | 接口列表（分页 + `keyword` 客户端过滤） |
| `yapi_list_cat_interfaces` | `GET /api/interface/list_cat` | 某分类下接口列表 |
| `yapi_get_interface` | `GET /api/interface/get` | 接口完整定义 |
| `yapi_add_interface` | `POST /api/interface/add` | 新增接口 |
| `yapi_update_interface` | `POST /api/interface/up` | 更新接口（建议先 get 再整体提交） |
| `yapi_save_interface` | `POST /api/interface/save` | 新增或更新（按 path+method 幂等 upsert） |
| `yapi_add_category` | `POST /api/interface/add_cat` | 新增接口分类 |
| `yapi_import_data` | `POST /api/open/import_data` | 服务端数据导入（swagger 等） |

除 `yapi_list_projects` 外，所有工具都有可选参数 `project`（**项目别名或数字项目 id**，见下文），多项目时用于选择目标项目；省略时使用默认项目。

## 配置

### 第一步：获取 token

token 是 YApi 的**项目级**凭证，每个项目各有一个：

> YApi 网页端 → 打开目标项目 → 「设置」→「token」→ 复制

### 第二步：理解两个概念

- **项目别名**（如 `中心端`、`prod`）：你自己在环境变量里起的名字，对话时 AI 通过工具的 `project` 参数引用它。
- **YApi 数字项目 id**（如 `348`，即项目链接 `project/{id}` 中的数字）：可选配置 `YAPI_P{n}_ID`。配置后 AI 拿到项目链接可**直接用数字 id 定位项目**（`project: "348"`），且省去项目 id 反查请求；未配置时 MCP 用 token 自动反查并缓存。想查看时可调 `yapi_get_project` 或 `yapi_list_projects`。

### 环境变量

多项目模式（推荐）：

| 变量 | 必填 | 说明 |
|---|---|---|
| `YAPI_BASE_URL` | 是 | 默认服务器地址（未单独配置地址的项目共用） |
| `YAPI_P1_NAME` | 是 | 第 1 个项目别名（对话时用它路由） |
| `YAPI_P1_TOKEN` | 是 | 第 1 个项目 token |
| `YAPI_P1_ID` | 否 | 第 1 个项目的数字 id（链接 `project/{id}` 中的数字；配置后 `project` 参数可直接传 id） |
| `YAPI_P1_BASE_URL` | 否 | 第 1 个项目独立地址（跨服务器时才需要，缺省继承 `YAPI_BASE_URL`） |
| `YAPI_P2_NAME` / `YAPI_P2_TOKEN` / `YAPI_P2_ID` / `YAPI_P2_BASE_URL` | 否 | 第 2 个项目，依此类推（P3、P4…序号连续递增） |
| `YAPI_DEFAULT_PROJECT` | 否 | 默认项目别名，缺省取第一个配置的项目 |
| `YAPI_TIMEOUT` | 否 | 请求超时毫秒数，默认 30000 |
| `YAPI_MCP_DEBUG` | 否 | 设为 `1` 输出调试日志到 stderr |

单项目模式（兼容旧配置，仅当未配置任何 `YAPI_P{n}_` 时生效）：

| 变量 | 必填 | 说明 |
|---|---|---|
| `YAPI_BASE_URL` | 是 | YApi 地址，如 `http://yapi.example.com`（必须带协议） |
| `YAPI_TOKEN` | 是 | 项目 token（此时别名固定为 `default`） |

### 配置示例

#### 示例 1：单项目（最简）

```json
{
  "mcpServers": {
    "yapi": {
      "command": "node",
      "args": ["d:/project/yapi/yapi-mcp/index.js"],
      "env": {
        "YAPI_BASE_URL": "http://yapi.example.com",
        "YAPI_TOKEN": "你的项目token"
      }
    }
  }
}
```

#### 示例 2：同一 YApi 服务器的多个项目（当前实际使用的配置）

两个项目都在 `http://yapi.maissy.net` 上，共用 `YAPI_BASE_URL`：

```json
{
  "mcpServers": {
    "yapi": {
      "command": "node",
      "args": ["d:/project/yapi/yapi-mcp/index.js"],
      "env": {
        "YAPI_BASE_URL": "http://yapi.maissy.net",
        "YAPI_P1_NAME": "中心端",
        "YAPI_P1_TOKEN": "中心端项目的token（YApi → 项目 → 设置 → token）",
        "YAPI_P2_NAME": "社区端",
        "YAPI_P2_TOKEN": "社区端项目的token",
        "YAPI_DEFAULT_PROJECT": "中心端"
      }
    }
  }
}
```

以后要加第 3 个项目，追加 `YAPI_P3_NAME` / `YAPI_P3_TOKEN` 即可。

#### 示例 3：跨服务器的多个项目

某项目位于另一台 YApi 服务器时，为它单独配置 `YAPI_P{n}_BASE_URL`：

```json
{
  "mcpServers": {
    "yapi": {
      "command": "node",
      "args": ["d:/project/yapi/yapi-mcp/index.js"],
      "env": {
        "YAPI_BASE_URL": "http://yapi.maissy.net",
        "YAPI_P1_NAME": "中心端",
        "YAPI_P1_TOKEN": "token-a",
        "YAPI_P2_NAME": "外部网关",
        "YAPI_P2_BASE_URL": "http://yapi.other-company.com",
        "YAPI_P2_TOKEN": "token-b",
        "YAPI_DEFAULT_PROJECT": "中心端"
      }
    }
  }
}
```

### 配置写在哪里

- **CodeBuddy（全局）**：`~/.codebuddy/mcp.json`（Windows：`%USERPROFILE%\.codebuddy\mcp.json`）
- **CodeBuddy（项目级）**：项目根目录 `.mcp.json`（本仓库有模板）
- **Claude Desktop / Cursor / Cline 等**：同样的 `mcpServers` 结构写入各自 MCP 配置文件（如 Claude Desktop 的 `claude_desktop_config.json`）
- **兜底方案**：把上述变量设为系统环境变量，MCP 配置里可省略 `env` 字段

修改配置后需重启客户端（或在 MCP 面板中重连）才生效。

## 验证

配置完成后，先问 AI：「列出已配置的 YApi 项目」→ 应调 `yapi_list_projects` 返回别名、YApi 项目名称与 id。也可手动测试协议层：

```powershell
# PowerShell：应输出 initialize 与 tools/list 的 JSON-RPC 响应
@'
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
'@ | node d:/project/yapi/yapi-mcp/index.js
```

## 典型用法

单项目时直接说需求即可，不需要提项目名：

- 「帮我在 YApi 里找一下用户登录接口的定义」→ `yapi_list_interfaces(keyword=登录)` → `yapi_get_interface(id=xxx)`

多项目时在话里带项目别名（不带则操作默认项目）；配置了 `YAPI_P{n}_ID` 后，直接发项目链接（如 `http://yapi.example.com/project/348/interface/api/29193`）AI 也能用数字 id 直达：

- 「看看中心端项目有哪些接口分类」→ `yapi_get_categories(project=中心端)`
- 「查一下社区端里登录接口的定义」→ `yapi_list_interfaces(project=社区端, keyword=登录)` → `yapi_get_interface(project=社区端, id=xxx)`
- 「看下 http://yapi.example.com/project/348/interface/api/29193 这个接口」→ `yapi_get_interface(project="348", id=29193)`
- 「把这个 swagger 文件同步到中心端」→ `yapi_import_data(project=中心端, type=swagger, json=..., merge=good)`
- 「在社区端新建一个用户模块分类，并录入这几个接口」→ `yapi_add_category(project=社区端, ...)` → `yapi_add_interface(project=社区端, ...)`

## 安全说明

- token 只保存在 MCP 配置的环境变量中，**从不**作为工具参数传递给模型，也不会出现在工具返回结果里
- `yapi_list_projects` 只返回别名、地址、YApi 项目 id/名称，不返回 token
