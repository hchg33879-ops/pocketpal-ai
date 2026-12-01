// Zero-setup inference defaults chosen from what the phone actually has free.
// Only applied to settings the user has not changed (the stock value).

export const STOCK_N_CTX = 2048;

/**
 * Context size for coding. Larger context costs KV-cache memory, so it is
 * given only when the memory left after the model's weights can pay for it.
 */
export function autoContextSize(
  availableBytes: number | undefined,
  modelBytes: number | undefined,
): number {
  if (!availableBytes || !modelBytes) {
    return STOCK_N_CTX;
  }
  const headroom = availableBytes - modelBytes;
  if (headroom >= 4e9) {
    return 8192;
  }
  if (headroom >= 2e9) {
    return 4096;
  }
  return STOCK_N_CTX;
}

/**
 * A model that is too big to be held in RAM must be memory-mapped, so Android
 * pages it from storage instead of failing to load. Slower, but it runs.
 */
export function needsMmap(
  availableBytes: number | undefined,
  modelBytes: number | undefined,
): boolean {
  if (!availableBytes || !modelBytes) {
    return false;
  }
  return modelBytes > availableBytes * 0.8;
}
