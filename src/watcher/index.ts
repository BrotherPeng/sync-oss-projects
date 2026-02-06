/**
 * 文件监控模块
 * 使用 chokidar 监听文件变化
 */

import * as chokidar from 'chokidar';
import * as path from 'path';
import { WatchConfig } from '../config';

export type FileEventType = 'add' | 'change' | 'unlink';

export interface FileChangeEvent {
  type: FileEventType;
  filePath: string;
  relativePath: string;
  timestamp: Date;
}

/**
 * 文件监控器
 * 监听目录变化，触发上传
 */
export class FileWatcher {
  private watcher: chokidar.FSWatcher;
  private eventHandlers: Set<(event: FileChangeEvent) => void>;
  private rootDir: string;
  private ignoredDirs: Set<string>;
  /** 等待 chokidar 完成初始扫描 */
  private readyPromise: Promise<void>;
  private resolveReady?: () => void;

  constructor(config: WatchConfig) {
    this.rootDir = path.resolve(config.rootDir);
    this.eventHandlers = new Set();

    // 创建 ready promise
    this.readyPromise = new Promise((resolve) => {
      this.resolveReady = resolve;
    });

    // 构建忽略目录列表
    this.ignoredDirs = new Set([
      ...config.ignoredDirs,
      '.git',
      '.vscode',
      '.idea',
    ]);

    // 初始化 watcher，监控根目录下所有文件
    this.watcher = chokidar.watch(this.rootDir, {
      cwd: this.rootDir,
      ignored: (filePath: string): boolean => {
        // 规范化路径，统一使用正斜杠（chokidar 在 Windows 上也使用正斜杠）
        const normalizedPath = filePath.replace(/\\/g, '/');
        // 检查文件是否在任何忽略目录中
        const parts = normalizedPath.split('/');
        // 如果任何父目录在忽略列表中，则忽略
        return parts.some((part) => this.ignoredDirs.has(part));
      },
      persistent: true,
      ignoreInitial: true, // 启动时不触发初始扫描事件
      awaitWriteFinish: {
        stabilityThreshold: 100,
        pollInterval: 50,
      },
    });

    // 绑定事件
    this.watcher
      .on('add', (filePath) => this.handleEvent('add', filePath))
      .on('change', (filePath) => this.handleEvent('change', filePath))
      .on('unlink', (filePath) => this.handleEvent('unlink', filePath))
      .on('ready', () => {
        console.log('[Watcher] 初始扫描完成');
        this.resolveReady?.();
      })
      .on('error', (error) => {
        console.error('[Watcher] 监控错误:', error);
      });
  }

  /**
   * 处理文件变化事件
   */
  private handleEvent(type: FileEventType, filePath: string): void {
    const event: FileChangeEvent = {
      type,
      filePath: path.join(this.rootDir, filePath),
      relativePath: filePath,
      timestamp: new Date(),
    };

    // 输出日志
    const color = type === 'add' ? '32' : type === 'change' ? '33' : '31';
    console.log(
      `\x1b[${color}m[${type.toUpperCase()}]\x1b[0m ${event.relativePath}`
    );

    // 通知所有处理器
    this.eventHandlers.forEach((handler) => {
      try {
        handler(event);
      } catch (error) {
        console.error('[Watcher] 事件处理错误:', error);
      }
    });
  }

  /**
   * 订阅文件变化事件
   */
  onFileChange(
    handler: (event: FileChangeEvent) => void
  ): () => void {
    this.eventHandlers.add(handler);
    // 返回取消订阅函数
    return () => {
      this.eventHandlers.delete(handler);
    };
  }

  /**
   * 获取监控根目录
   */
  getRootDir(): string {
    return this.rootDir;
  }

  /**
   * 获取相对路径
   */
  getRelativePath(absPath: string): string {
    return path.relative(this.rootDir, absPath);
  }

  /**
   * 关闭监控
   */
  close(): Promise<void> {
    return this.watcher.close();
  }

  /**
   * 获取需要初始同步的文件列表（排除忽略的目录）
   */
  async getInitialFiles(): Promise<string[]> {
    // 等待 chokidar 完成初始扫描
    await this.readyPromise;
    const watched = await this.watcher.getWatched();
    return Object.keys(watched).flatMap((dir) =>
      watched[dir].map((file) => path.join(this.rootDir, dir, file))
    );
  }

  /**
   * 获取已监控的文件列表
   */
  async getWatchedFiles(): Promise<string[]> {
    // 等待 chokidar 完成初始扫描
    await this.readyPromise;
    const watched = await this.watcher.getWatched();
    return Object.keys(watched).flatMap((dir) =>
      watched[dir].map((file) => path.join(dir, file))
    );
  }
}

export default FileWatcher;
