/**
 * 同步状态管理模块
 * 记录已上传的文件状态，避免重复上传
 */

import * as fs from 'fs';
import * as path from 'path';

export interface SyncState {
  version: number;
  lastSyncTime: string;
  syncedFiles: {
    [relativePath: string]: {
      lastUploadTime: string;
      etag?: string;
    };
  };
}

export interface SyncStateManagerOptions {
  /** 程序运行目录（用于存放状态文件） */
  rootDir?: string;
  stateFileName?: string;
}

const DEFAULT_STATE_FILE_NAME = '.sync-state.json';

/**
 * 同步状态管理器
 */
export class SyncStateManager {
  private stateFilePath: string;
  private state: SyncState;
  private fileExists: boolean;

  constructor(options: SyncStateManagerOptions = {}) {
    // 使用程序运行目录（process.cwd()），而不是项目根目录
    // 这样状态文件不会触发文件监控
    this.stateFilePath = path.resolve(options.rootDir || process.cwd(), options.stateFileName || DEFAULT_STATE_FILE_NAME);
    const result = this.loadOrCreate();
    this.state = result.state;
    this.fileExists = result.fileExists;
  }

  /**
   * 加载或创建状态文件
   */
  private loadOrCreate(): { state: SyncState; fileExists: boolean } {
    try {
      if (fs.existsSync(this.stateFilePath)) {
        const content = fs.readFileSync(this.stateFilePath, 'utf-8');
        return {
          state: JSON.parse(content),
          fileExists: true,
        };
      }
    } catch (error) {
      console.warn('[SyncState] 无法读取状态文件，将创建新的:', error);
    }

    // 创建新的状态文件
    const newState: SyncState = {
      version: 1,
      lastSyncTime: new Date().toISOString(),
      syncedFiles: {},
    };

    this.save(newState);
    return {
      state: newState,
      fileExists: false,
    };
  }

  /**
   * 保存状态文件
   */
  private save(state: SyncState): void {
    try {
      fs.writeFileSync(this.stateFilePath, JSON.stringify(state, null, 2), 'utf-8');
    } catch (error) {
      console.error('[SyncState] 保存状态文件失败:', error);
    }
  }

  /**
   * 检查同步状态文件是否存在
   */
  exists(): boolean {
    return this.fileExists;
  }

  /**
   * 检查文件是否已同步
   */
  isFileSynced(relativePath: string): boolean {
    return relativePath in this.state.syncedFiles;
  }

  /**
   * 标记文件为已同步
   */
  markAsSynced(relativePath: string, etag?: string): void {
    this.state.syncedFiles[relativePath] = {
      lastUploadTime: new Date().toISOString(),
      etag,
    };
    this.save(this.state);
  }

  /**
   * 批量标记文件为已同步
   */
  markMultipleAsSynced(relativePaths: string[]): void {
    const now = new Date().toISOString();
    for (const relativePath of relativePaths) {
      this.state.syncedFiles[relativePath] = {
        lastUploadTime: now,
      };
    }
    this.save(this.state);
  }

  /**
   * 移除文件的同步记录（用于删除操作）
   */
  removeSyncedFile(relativePath: string): void {
    delete this.state.syncedFiles[relativePath];
    this.save(this.state);
  }

  /**
   * 获取所有已同步的文件路径
   */
  getSyncedFiles(): string[] {
    return Object.keys(this.state.syncedFiles);
  }

  /**
   * 获取状态文件路径
   */
  getStateFilePath(): string {
    return this.stateFilePath;
  }

  /**
   * 获取同步状态
   */
  getState(): SyncState {
    return this.state;
  }
}

export default SyncStateManager;
