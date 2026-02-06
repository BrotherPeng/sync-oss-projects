# 文件同步服务

监听本地文件变化，自动同步到阿里云 OSS。

## 功能特性

- 📁 **文件监控**：使用 chokidar 监听文件添加、修改、删除
- ☁️ **OSS 上传**：自动上传到阿里云 OSS
- 🚀 **并发控制**：最多 5 个文件同时上传
- 🔄 **失败重试**：上传失败自动重试 3 次
- 🛡️ **事件防抖**：短时间内多次修改只上传最后一次
- 📊 **实时统计**：显示上传成功/失败数量

## 项目结构

```
sync-oss-projects/
├── src/
│   ├── config/          # 配置加载模块
│   │   └── index.ts     # 读取 .env 环境变量
│   ├── oss/             # OSS 操作模块
│   │   └── client.ts    # OSS 客户端封装
│   ├── watcher/         # 文件监控模块
│   │   └── index.ts     # chokidar 监听
│   ├── uploader/        # 上传管理模块
│   │   └── index.ts     # 队列、并发、重试
│   └── index.ts         # 入口文件
├── .env                 # 环境变量（需手动创建）
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

## 快速开始

### 1. 安装依赖

```bash
cd sync-oss-projects
npm install
```

### 2. 配置环境变量

创建 `.env` 文件：

```env
# 阿里云 OSS 配置
ALIYUN_OSS_ENDPOINT=oss-cn-hangzhou.aliyuncs.com
ALIYUN_OSS_REGION=oss-cn-hangzhou
ALIYUN_OSS_ACCESS_KEY_ID=your_access_key_id
ALIYUN_OSS_ACCESS_KEY_SECRET=your_access_key_secret
ALIYUN_OSS_BUCKET=your-bucket-name

# 可选：监控配置
WATCH_ROOT_DIR=./workspace
WATCH_EXTENSIONS=.ts,.js,.vue,.json,.html,.css,.scss,.md
WATCH_IGNORED_DIRS=node_modules,.git,dist,.cache
DEBOUNCE_DELAY=100
```

### 3. 启动服务

开发模式（热重载）：

```bash
npm run dev
```

生产模式：

```bash
npm run build
npm start
```

## 使用说明

服务启动后，会自动：

1. 扫描指定目录下所有匹配的文件
2. 首次启动时同步所有文件到 OSS
3.，实时上传修改的文件 监控文件变化

### 交互命令

运行时可以输入以下命令：

| 命令 | 说明 |
|-----|------|
| `s` / `stats` | 查看上传统计 |
| `c` / `clear` | 清空上传队列 |
| `h` / `help` | 显示帮助 |
| `q` / `quit` | 退出服务 |

## 环境变量

### 必需变量

| 变量 | 说明 | 示例 |
|-----|------|------|
| `ALIYUN_OSS_ENDPOINT` | OSS 访问域名 | `oss-cn-hangzhou.aliyuncs.com` |
| `ALIYUN_OSS_REGION` | OSS 区域 | `oss-cn-hangzhou` |
| `ALIYUN_OSS_ACCESS_KEY_ID` | AccessKey ID | - |
| `ALIYUN_OSS_ACCESS_KEY_SECRET` | AccessKey Secret | - |
| `ALIYUN_OSS_BUCKET` | Bucket 名称 | `my-bucket` |

### 可选变量

| 变量 | 说明 | 默认值 |
|-----|------|-------|
| `WATCH_ROOT_DIR` | 监控根目录 | 当前工作目录 |
| `WATCH_EXTENSIONS` | 监控扩展名 | `.ts,.js,.vue,.json,.html,.css,.scss,.md` |
| `WATCH_IGNORED_DIRS` | 忽略目录 | `node_modules,.git,dist,.cache` |
| `DEBOUNCE_DELAY` | 防抖延迟(ms) | `100` |

## 工作流程

```
文件变化 (add/change)
       ↓
  防抖处理 (100ms)
       ↓
  加入上传队列
       ↓
  并发控制 (最多5个)
       ↓
  OSS 上传
       ↓
  成功 → 输出 URL
  失败 → 重试3次
```

## 故障排除

### 上传失败

1. 检查 `.env` 配置是否正确
2. 确认 OSS Bucket 存在且有权限
3. 查看错误日志

### 文件未监控

1. 检查文件扩展名是否在 `WATCH_EXTENSIONS` 中
2. 检查目录是否在 `WATCH_IGNORED_DIRS` 中

## License

MIT
