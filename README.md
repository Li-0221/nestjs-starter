# NestJS 12 Fastify + PostgreSQL + Drizzle 起步模板

面向**中小型项目**的 NestJS 12 起步模板（原生 ESM + Fastify 5 + PostgreSQL + Drizzle ORM + Zod v4），定位是**上手简单、低样板、开箱可用**。

## 项目定位与设计原则

- **服务中小型项目**：适用于管理后台、SaaS MVP、BFF 及移动端/小程序后端，优先保证目录清晰与开发效率，不做过度抽象。
- **单中间件依赖**：运行时仅依赖 PostgreSQL，不强行引入 Redis 或消息队列；鉴权直接按主键查库，限流使用内存存储。
- **低样板校验与类型**：仅用 Zod v4 + `StandardSchemaValidationPipe` 校验请求入参，领域类型直接由 Drizzle schema 推导，省略冗余的出参 Schema。
- **统一响应与链路追踪**：业务接口统一返回 `{ code, success, message, data }`（`code` 对应 HTTP 状态码），Fastify 自动注入 `x-request-id` 并关联访问日志与异常日志。
- **默认安全的鉴权与限流**：路由默认需要认证与显式授权（`@PublicRoute()`、`@Authenticated()`、`@Can()`），按账号限流（`@ThrottleByAccount()`）采用显式开启避免误伤其他接口。

## 技术栈

- **核心**：NestJS 12（原生 ESM）、Fastify 5（无 Express 依赖）、TypeScript 6
- **数据层**：PostgreSQL 17、Drizzle ORM、`drizzle-kit`、`pg`
- **校验与文档**：Zod v4（`StandardSchemaValidationPipe`）、Swagger UI（`/docs`）
- **认证与授权**：`@nestjs/authentication`（JWT + 刷新令牌轮换）、`@nestjs/authorization`（Policy 鉴权）
- **工程化**：Vitest 5 + PGlite、`oxlint`（`--type-aware`）、Prettier、Docker Compose

## 目录结构

```text
├── compose.yaml            # PostgreSQL + 自动迁移 + API
├── Dockerfile              # Node 24 多阶段生产镜像
├── drizzle/                # SQL 迁移文件
├── src/
│   ├── auth/               # 注册、登录、刷新令牌轮换、退出、改密、路由装饰器
│   ├── common/             # 全局异常过滤、响应信封拦截器、分页与模糊查询工具
│   ├── config/             # Zod 环境变量校验
│   ├── database/           # Drizzle 表结构、Database/DbExecutor 类型、迁移与 seed 脚本
│   ├── health/             # 存活与数据库就绪探针
│   ├── users/              # 用户 CRUD 与 UserPolicy
│   ├── app.module.ts
│   ├── app.setup.ts        # 安全响应头、x-request-id、访问日志、CORS、Swagger
│   └── main.ts
└── test/
    ├── app.e2e-spec.ts               # 基于 PGlite 的 E2E 测试
    └── refresh-token-store.e2e-spec.ts # PostgreSQL 并发契约测试
```

## 快速开始

```bash
cp .env.example .env         # 生产环境请替换 JWT_SECRET（>= 32 位，如 openssl rand -base64 32）
docker compose up -d postgres
pnpm install
pnpm db:migrate
pnpm db:seed                 # 可选：创建管理员 admin@example.com / Admin123456!
pnpm start:dev
```

- 接口前缀：`http://localhost:3000/api/v1`
- Swagger 文档：`http://localhost:3000/docs`

一键启动完整 Docker 栈（先准备 `.env`）：

```bash
docker compose up --build
```

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm start:dev` | 启动本地开发监听模式 |
| `pnpm build` / `pnpm start:prod` | 构建并运行生产产物 |
| `pnpm typecheck` / `pnpm lint` | 类型检查与类型感知 lint |
| `pnpm test` | 运行单元测试 |
| `pnpm test:e2e` | 运行 E2E 测试（设置 `TEST_DATABASE_URL` 可同时运行 PG 并发契约测试） |
| `pnpm db:generate` / `pnpm db:migrate` | 生成并执行数据库迁移 |
| `pnpm db:seed` | 初始化管理员账号（支持 `SEED_ADMIN_*` 环境变量覆盖） |

## 响应格式与接口清单

- **成功**：`{ "code": 200, "success": true, "message": "OK", "data": ... }`（`code` 与 HTTP 状态码一致，如 `200`/`201`；`204` 无响应体；`/health/*` 返回原始数据）
- **失败**：`{ "code": 400, "success": false, "error": "Bad Request", "message": "...", "data": null, "timestamp": "...", "path": "..." }`

| 模块 | 路由 | 说明 |
| --- | --- | --- |
| Health | `GET /api/v1/health/live` · `ready` | 存活与数据库连通性探针 |
| Auth | `POST /api/v1/auth/register` · `login` · `refresh` · `logout` | 注册、登录（IP + 账号限流）、轮换刷新令牌、单设备退出 |
| Auth | `GET /api/v1/auth/me` · `POST /logout-all` · `change-password` | 当前用户、全端下线、修改密码 |
| Users | `GET/POST /api/v1/users` · `GET/PATCH/DELETE /api/v1/users/:id` | 用户管理与 RBAC 示例（`role`/`isActive`/`password` 仅管理员可改） |
