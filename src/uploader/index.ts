/**
 * 上传管理模块
 * 队列管理、并发控制、重试机制
 */

import { OSSClient, UploadResult } from '../oss/client';
import { FileChangeEvent, FileEventType } from '../watcher';
import { WatchConfig } from '../config';
import * as path from 'path';
import * as fs from 'fs';
import { EventEmitter } from 'events';

export interface UploadTask {
  event: FileChangeEvent;
  retryCount: number;
  maxRetries: number;
  createdAt: Date;
}

export interface UploadStats {
  total: number;
  success: number;
  failed: number;
  pending: number;
}

/**
 * 上传管理器
 * - 事件防抖
 * - 队列管理
 * - 并发控制
 * - 失败重试
 */
export class UploadManager extends EventEmitter {
  private ossClient: OSSClient;
  private queue: UploadTask[];
  private processing: Set<string>;
  private concurrency: number;
  private retryDelay: number;
  private stats: UploadStats;
  private debounceTimers: Map<string, NodeJS.Timeout>;

  constructor(
    ossClient: OSSClient,
    watchConfig: WatchConfig
  ) {
    super();
    this.ossClient = ossClient;
    this.queue = [];
    this.processing = new Set();
    this.concurrency = 5; // 最大并发数
    this.retryDelay = 1000; // 重试间隔（毫秒）
    this.stats = {
      total: 0,
      success: 0,
      failed: 0,
      pending: 0,
    };
    this.debounceTimers = new Map();
  }

  /**
   * 处理文件变化事件
   * - 添加到队列
   * - 防抖处理
   * - 过滤目录
   */
  handleFileChange(event: FileChangeEvent): void {
    // 只处理 add 和 change 事件
    if (event.type === 'unlink') {
      // 删除文件 - 暂时跳过 OSS 删除
      console.log(`[Uploader] 跳过删除: ${event.relativePath}`);
      return;
    }

    // 过滤目录（只处理文件）
    try {
      const stats = fs.statSync(event.filePath);
      if (!stats.isFile()) {
        console.log(`[Uploader] 跳过目录: ${event.relativePath}`);
        return;
      }
    } catch {
      console.log(`[Uploader] 文件不存在: ${event.relativePath}`);
      return;
    }

    const key = event.relativePath;

    // 防抖：相同文件在短时间内多次修改，只上传最后一次
    if (this.debounceTimers.has(key)) {
      clearTimeout(this.debounceTimers.get(key)!);
    }

    const timer = setTimeout(() => {
      this.debounceTimers.delete(key);
      this.addToQueue(event);
    }, 100); // 100ms 防抖

    this.debounceTimers.set(key, timer);
  }

  /**
   * 添加到上传队列
   */
  private addToQueue(event: FileChangeEvent): void {
    // 检查队列中是否已存在该文件的任务（防重复）
    const existingTask = this.queue.find(
      (t) => t.event.relativePath === event.relativePath
    );
    if (existingTask) {
      console.log(`[Uploader] 队列中已存在，跳过: ${event.relativePath}`);
      return;
    }

    const task: UploadTask = {
      event,
      retryCount: 0,
      maxRetries: 3,
      createdAt: new Date(),
    };

    this.queue.push(task);
    this.stats.total++;
    this.stats.pending++;

    console.log(`[Uploader] 加入队列: ${event.relativePath}`);

    // 尝试处理队列
    this.processQueue();
  }

  /**
   * 处理上传队列
   */
  private async processQueue(): Promise<void> {
    // 检查并发数
    if (this.processing.size >= this.concurrency) {
      return;
    }

    // 找到可处理的任务
    const taskIndex = this.queue.findIndex(
      (t) => !this.processing.has(t.event.relativePath)
    );

    if (taskIndex === -1) {
      return;
    }

    // 从队列中取出任务
    const [task] = this.queue.splice(taskIndex, 1);
    this.processing.add(task.event.relativePath);
    this.stats.pending--;

    try {
      const result = await this.uploadFile(task);

      if (result.success) {
        this.stats.success++;
        this.emit('upload-success', result);
      } else {
        this.handleFailure(task, result.error!);
      }
    } catch (error) {
      this.handleFailure(task, error as Error);
    } finally {
      this.processing.delete(task.event.relativePath);
      // 继续处理队列
      this.processQueue();
    }
  }

  /**
   * 执行文件上传
   */
  private async uploadFile(task: UploadTask): Promise<UploadResult> {
    const { event } = task;
    const ossPath = event.relativePath;

    console.log(`[Uploader] 开始上传: ${ossPath}`);

    return this.ossClient.upload(event.filePath, ossPath);
  }

  /**
   * 处理上传失败
   */
  private async handleFailure(task: UploadTask, error: Error): Promise<void> {
    this.stats.failed++;

    if (task.retryCount < task.maxRetries) {
      task.retryCount++;
      console.log(
        `[Uploader] 上传失败，准备重试 (${
          task.retryCount
        }/${task.maxRetries}): ${task.event.relativePath}`
      );

      // 延迟后重新加入队列
      setTimeout(() => {
        this.queue.push(task);
        this.stats.pending++;
        this.processQueue();
      }, this.retryDelay);
    } else {
      console.error(
        `[Uploader] 上传失败，已达到最大重试次数: ${task.event.relativePath}`
      );
      this.emit('upload-failed', { task, error });
    }
  }

  /**
   * 获取上传统计
   */
  getStats(): UploadStats {
    return { ...this.stats };
  }

  /**
   * 等待队列完成
   */
  async waitForIdle(): Promise<void> {
    return new Promise((resolve) => {
      const check = () => {
        if (this.queue.length === 0 && this.processing.size === 0) {
          resolve();
        } else {
          setTimeout(check, 100);
        }
      };
      check();
    });
  }

  /**
   * 清空队列
   */
  clearQueue(): void {
    this.queue = [];
    this.stats.pending = 0;
    console.log('[Uploader] 队列已清空');
  }

  /**
   * 关闭管理器
   */
  async close(): Promise<void> {
    // 等待队列完成
    await this.waitForIdle();
    // 清空防抖定时器
    this.debounceTimers.forEach((timer) => clearTimeout(timer));
    this.debounceTimers.clear();
  }
}

export default UploadManager;
