export interface LineLinkScheduler {
  scheduleRequestExpiration(expiresAt: number, requestId: string): Promise<void>;
}
