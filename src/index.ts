/**
 * 文件同步服务入口
 * 监听本地文件变化，自动同步到阿里云 OSS
 */

import * as readline from 'readline';
import { loadConfig, SyncConfig } from './config';
import { OSSClient } from './oss/client';
import { FileWatcher } from './watcher';
import { UploadManager } from './uploader';
import { SyncStateManager } from './sync-state';

class FileSyncService {
  private config: SyncConfig;
  private ossClient: OSSClient;
  private fileWatcher: FileWatcher;
  private uploadManager: UploadManager;
  private syncStateManager: SyncStateManager;
  private isRunning: boolean;

  constructor() {
    // 加载配置
    this.config = loadConfig();
    console.log('[Service] 配置加载成功');

    // 初始化 OSS 客户端
    this.ossClient = new OSSClient(this.config.oss);
    console.log('[Service] OSS 客户端初始化成功');

    // 初始化文件监控器
    this.fileWatcher = new FileWatcher(this.config.watch);
    console.log('[Service] 文件监控器初始化成功');

    // 初始化同步状态管理器（使用程序运行目录存放状态文件）
    this.syncStateManager = new SyncStateManager();
    console.log('[Service] 同步状态管理器初始化成功');

    // 初始化上传管理器
    this.uploadManager = new UploadManager(
      this.ossClient,
      this.config.watch
    );
    console.log('[Service] 上传管理器初始化成功');

    this.isRunning = false;

    // 绑定事件
    this.bindEvents();
  }

  /**
   * 绑定事件处理
   */
  private bindEvents(): void {
    // 文件变化 -> 上传管理器处理
    this.fileWatcher.onFileChange((event) => {
      this.uploadManager.handleFileChange(event);
    });

    // 上传成功事件
    this.uploadManager.on('upload-success', (result) => {
      console.log(`[Service] ✅ 上传成功: ${result.ossUrl}`);
    });

    // 上传失败事件
    this.uploadManager.on('upload-failed', ({ task, error }) => {
      console.error(`[Service] ❌ 上传失败: ${task.event.relativePath}`, error);
    });
  }

  /**
   * 启动服务
   * @param forceInit - 强制执行完整同步（忽略状态文件）
   */
  async start(forceInit: boolean = false): Promise<void> {
    if (this.isRunning) {
      console.log('[Service] 服务已在运行中');
      return;
    }

    console.log('\n========================================');
    console.log('   文件同步服务启动中...');
    console.log('========================================');
    console.log(`监控目录: ${this.fileWatcher.getRootDir()}`);
    console.log(`忽略目录: ${this.config.watch.ignoredDirs.join(', ')}`);
    console.log('========================================\n');

    // 强制初始化或首次运行：完整上传所有文件
    if (forceInit || !this.syncStateManager.exists()) {
      console.log('[Service] 完整同步所有文件到 OSS...');
      await this.fullSync();
    } else {
      // 非首次运行：只监控变化
      console.log('[Service] 已存在同步状态文件，跳过首次同步');
      console.log('[Service] ✅ 服务已启动，等待文件变化...\n');

      // 设置退出处理
      this.setupExitHandler();
    }

    this.isRunning = true;
  }

  /**
   * 完整同步所有文件（首次运行时调用）
   */
  private async fullSync(): Promise<void> {
    try {
      const files = await this.fileWatcher.getInitialFiles();
      console.log(`[Service] 发现 ${files.length} 个文件待同步`);

      for (const file of files) {
        const event = {
          type: 'add' as const,
          filePath: file,
          relativePath: this.fileWatcher.getRelativePath(file),
          timestamp: new Date(),
        };
        this.uploadManager.handleFileChange(event);
      }

      // 等待上传完成
      await this.uploadManager.waitForIdle();
      const stats = this.uploadManager.getStats();
      console.log(
        `[Service] 完整同步完成: 成功 ${stats.success}，失败 ${stats.failed}`
      );
      console.log('[Service] 已创建同步状态文件，后续将只监控变化...\n');

      // 设置退出处理
      this.setupExitHandler();
    } catch (error) {
      console.error('[Service] 完整同步失败:', error);
    }
  }

  /**
   * 设置退出处理
   */
  private setupExitHandler(): void {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    rl.on('line', async (input) => {
      const cmd = input.trim().toLowerCase();

      switch (cmd) {
        case 'q':
        case 'quit':
        case 'exit':
          await this.stop();
          rl.close();
          process.exit(0);
          break;

        case 's':
        case 'stats':
          this.printStats();
          break;

        case 'c':
        case 'clear':
          this.uploadManager.clearQueue();
          console.log('[Service] 队列已清空');
          break;

        case 'h':
        case 'help':
          this.printHelp();
          break;

        default:
          this.printHelp();
      }
    });
  }

  /**
   * 打印帮助信息
   */
  private printHelp(): void {
    console.log('\n可用命令:');
    console.log('  s / stats   - 查看上传统计');
    console.log('  c / clear   - 清空上传队列');
    console.log('  h / help    - 显示帮助');
    console.log('  q / quit    - 退出服务\n');
  }

  /**
   * 打印上传统计
   */
  private printStats(): void {
    const stats = this.uploadManager.getStats();
    console.log('\n========== 上传统计 ==========');
    console.log(`  总数:    ${stats.total}`);
    console.log(`  成功:    ${stats.success} ✅`);
    console.log(`  失败:    ${stats.failed} ❌`);
    console.log(`  待处理:  ${stats.pending}`);
    console.log('==============================\n');
  }

  /**
   * 停止服务
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    console.log('\n[Service] 正在停止服务...');

    try {
      // 关闭文件监控
      await this.fileWatcher.close();
      console.log('[Service] 文件监控已关闭');

      // 关闭上传管理器
      await this.uploadManager.close();
      console.log('[Service] 上传管理器已关闭');

      this.isRunning = false;
      console.log('[Service] ✅ 服务已停止');
    } catch (error) {
      console.error('[Service] 停止服务时出错:', error);
    }
  }
}

// 启动服务
async function main(): Promise<void> {
  try {
    const args = process.argv.slice(2);
    const forceInit = args.includes('--init');

    const service = new FileSyncService();
    await service.start(forceInit);
  } catch (error) {
    console.error('[Service] 启动失败:', error);
    process.exit(1);
  }
}

main();
