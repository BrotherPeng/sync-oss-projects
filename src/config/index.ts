/**
 * 配置加载模块
 * 从 .env 文件读取环境变量
 */

import * as dotenv from 'dotenv';
import * as path from 'path';

export interface OSSConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  accessKeySecret: string;
  bucket: string;
  dirName: string;
}

export interface WatchConfig {
  // 监控的根目录
  rootDir: string;
  // 忽略的目录
  ignoredDirs: string[];
  // 事件防抖延迟（毫秒）
  debounceDelay: number;
}

export interface SyncConfig {
  oss: OSSConfig;
  watch: WatchConfig;
}

/**
 * 加载环境变量配置
 */
export function loadConfig(): SyncConfig {
  // 加载 .env 文件
  dotenv.config({
    path: path.resolve(process.cwd(), '.env'),
  });

  // 验证必需的 OSS 配置
  const requiredEnvVars = [
    'ALIYUN_OSS_ENDPOINT',
    'ALIYUN_OSS_REGION',
    'ALIYUN_OSS_ACCESS_KEY_ID',
    'ALIYUN_OSS_ACCESS_KEY_SECRET',
    'ALIYUN_OSS_BUCKET',
  ];

  const missingVars = requiredEnvVars.filter((env) => !process.env[env]);
  if (missingVars.length > 0) {
    throw new Error(
      `缺少必需的环境变量: ${missingVars.join(', ')}\n` +
        `请在 .env 文件中配置以下变量:\n` +
        `- ALIYUN_OSS_ENDPOINT\n` +
        `- ALIYUN_OSS_REGION\n` +
        `- ALIYUN_OSS_ACCESS_KEY_ID\n` +
        `- ALIYUN_OSS_ACCESS_KEY_SECRET\n` +
        `- ALIYUN_OSS_BUCKET`
    );
  }

  const ossConfig: OSSConfig = {
    endpoint: process.env.ALIYUN_OSS_ENDPOINT!,
    region: process.env.ALIYUN_OSS_REGION!,
    accessKeyId: process.env.ALIYUN_OSS_ACCESS_KEY_ID!,
    accessKeySecret: process.env.ALIYUN_OSS_ACCESS_KEY_SECRET!,
    bucket: process.env.ALIYUN_OSS_BUCKET!,
    dirName: process.env.DIR_NAME || '',
  };

  // 从环境变量读取监控配置
  const watchConfig: WatchConfig = {
    // 监控根目录
    rootDir: process.env.WATCH_ROOT_DIR || process.cwd(),
    // 忽略的目录
    ignoredDirs: parseArray(process.env.WATCH_IGNORED_DIRS || 'node_modules,.git,dist,.cache'),
    // 防抖延迟
    debounceDelay: parseInt(process.env.DEBOUNCE_DELAY || '100', 10),
  };

  return {
    oss: ossConfig,
    watch: watchConfig,
  };
}

/**
 * 解析逗号分隔的字符串为数组
 */
function parseArray(value?: string): string[] {
  if (!value) return [];
  return value.split(',').map((v) => v.trim());
}

export default loadConfig;
