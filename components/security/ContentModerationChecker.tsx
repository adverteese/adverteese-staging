import { toast } from 'sonner';

export interface ContentModerationResult {
  isValid: boolean;
  warnings: string[];
  score: number; // 0-100, higher is more suspicious
}

export class ContentModerationChecker {
  private static readonly MAX_CONTENT_LENGTH = 50000;
  private static readonly SUSPICIOUS_PATTERNS = [
    /(.)\1{20,}/g, // Repeated characters
    /<script[^>]*>.*?<\/script>/gi, // Script tags
    /javascript:/gi, // JavaScript URLs
    /data:text\/html/gi, // Data URLs
    /eval\(/gi, // Eval functions
    /document\.cookie/gi, // Cookie access
    /window\.location/gi, // Location manipulation
    /innerHTML\s*=/gi, // innerHTML manipulation
  ];

  private static readonly REPETITIVE_CONTENT_THRESHOLD = 0.7;
  private static readonly MAX_DUPLICATE_LINES = 10;

  static checkContent(content: string, title?: string): ContentModerationResult {
    const warnings: string[] = [];
    let score = 0;

    // Check content length
    if (content.length > this.MAX_CONTENT_LENGTH) {
      warnings.push(`Content exceeds maximum length (${this.MAX_CONTENT_LENGTH} characters)`);
      score += 30;
    }

    // Check for suspicious patterns
    for (const pattern of this.SUSPICIOUS_PATTERNS) {
      if (pattern.test(content)) {
        warnings.push('Content contains potentially unsafe patterns');
        score += 40;
        break;
      }
    }

    // Check for repetitive content
    const repetitiveScore = this.checkRepetitiveContent(content);
    if (repetitiveScore > this.REPETITIVE_CONTENT_THRESHOLD) {
      warnings.push('Content appears to be repetitive or spam-like');
      score += Math.floor(repetitiveScore * 30);
    }

    // Check for excessive duplicate lines
    const duplicateLines = this.countDuplicateLines(content);
    if (duplicateLines > this.MAX_DUPLICATE_LINES) {
      warnings.push(`Too many duplicate lines (${duplicateLines})`);
      score += 20;
    }

    // Check title if provided
    if (title) {
      if (title.length > 200) {
        warnings.push('Title is too long');
        score += 10;
      }

      if (this.SUSPICIOUS_PATTERNS.some((pattern) => pattern.test(title))) {
        warnings.push('Title contains suspicious patterns');
        score += 25;
      }
    }

    // Check for potential injection attempts
    if (this.checkInjectionPatterns(content)) {
      warnings.push('Content contains potential injection patterns');
      score += 50;
    }

    const isValid = score < 50 && warnings.length === 0;

    return {
      isValid,
      warnings,
      score: Math.min(score, 100),
    };
  }

  private static checkRepetitiveContent(content: string): number {
    const lines = content.split('\n').filter((line) => line.trim().length > 0);
    if (lines.length < 5) return 0;

    const uniqueLines = new Set(lines);
    const repetitiveRatio = 1 - uniqueLines.size / lines.length;

    return repetitiveRatio;
  }

  private static countDuplicateLines(content: string): number {
    const lines = content.split('\n');
    const lineCount = new Map<string, number>();

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length > 10) {
        // Only count substantial lines
        lineCount.set(trimmed, (lineCount.get(trimmed) || 0) + 1);
      }
    }

    let duplicates = 0;
    for (const count of lineCount.values()) {
      if (count > 1) {
        duplicates += count - 1;
      }
    }

    return duplicates;
  }

  private static checkInjectionPatterns(content: string): boolean {
    const injectionPatterns = [
      /union\s+select/gi,
      /drop\s+table/gi,
      /insert\s+into/gi,
      /delete\s+from/gi,
      /update\s+set/gi,
      /<iframe[^>]*src\s*=/gi,
      /<object[^>]*data\s*=/gi,
      /<embed[^>]*src\s*=/gi,
    ];

    return injectionPatterns.some((pattern) => pattern.test(content));
  }

  static async moderateAndLog(
    content: string,
    title?: string,
    userId?: string,
  ): Promise<ContentModerationResult> {
    const result = this.checkContent(content, title);

    if (!result.isValid || result.score > 30) {
      // Log suspicious content for admin review
      console.warn('Suspicious content detected:', {
        score: result.score,
        warnings: result.warnings,
        userId,
        contentLength: content.length,
        timestamp: new Date().toISOString(),
      });

      if (result.score > 50) {
        toast.error('Content rejected due to security concerns');
      } else if (result.warnings.length > 0) {
        toast.warning('Content flagged for review');
      }
    }

    return result;
  }
}
