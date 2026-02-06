/**
 * OSS 客户端模块
 * 封装阿里云 OSS 上传操作
 */

import OSS from 'ali-oss';
import { OSSConfig } from '../config';

export interface UploadResult {
  success: boolean;
  filePath: string;
  ossUrl: string;
  error?: Error;
}

export class OSSClient {
  private client: OSS;
  private bucket: string;
  private region: string;
  private dirName: string;

  constructor(config: OSSConfig) {
    this.client = new OSS({
      region: config.region,
      accessKeyId: config.accessKeyId,
      accessKeySecret: config.accessKeySecret,
      bucket: config.bucket,
    });
    this.bucket = config.bucket;
    this.region = config.region;
    this.dirName = config.dirName || '';
  }

  /**
   * 获取 OSS 存储路径
   * 添加 dirName 前缀
   */
  private getOssPath(relativePath: string): string {
    const normalizedPath = relativePath.replace(/\\/g, '/');
    if (this.dirName) {
      return `${this.dirName}/${normalizedPath}`;
    }
    return normalizedPath;
  }

  /**
   * 上传文件到 OSS
   * @param localPath 本地文件绝对路径
   * @param ossPath OSS 存储路径（相对于 bucket 根目录）
   */
  async upload(localPath: string, ossPath: string): Promise<UploadResult> {
    try {
      // 获取带有 dirName 前缀的路径
      const normalizedPath = this.getOssPath(ossPath).replace(/\\/g, '/');

      const result = await this.client.put(normalizedPath, localPath);

      // 生成公开访问 URL
      const ossUrl = `https://${this.bucket}.${this.region}.aliyuncs.com/${normalizedPath}`;

      return {
        success: true,
        filePath: normalizedPath,
        ossUrl,
      };
    } catch (error) {
      return {
        success: false,
        filePath: ossPath,
        ossUrl: '',
        error: error as Error,
      };
    }
  }

  /**
   * 删除 OSS 上的文件
   */
  async delete(ossPath: string): Promise<{ success: boolean; error?: Error }> {
    try {
      const normalizedPath = this.getOssPath(ossPath).replace(/\\/g, '/');
      await this.client.delete(normalizedPath);
      return { success: true };
    } catch (error) {
      return { success: false, error: error as Error };
    }
  }

  /**
   * 检查文件是否存在
   */
  async exists(ossPath: string): Promise<boolean> {
    try {
      const normalizedPath = this.getOssPath(ossPath).replace(/\\/g, '/');
      await this.client.head(normalizedPath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 获取文件 URL
   */
  getUrl(ossPath: string): string {
    const normalizedPath = this.getOssPath(ossPath).replace(/\\/g, '/');
    return `https://${this.bucket}.${this.region}.aliyuncs.com/${normalizedPath}`;
  }
}

export default OSSClient;
