import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';

/**
 * Milestone 07 §14 — "basic... deterministic matching and normalization...
 * do not introduce external AI or vector-search infrastructure". Two
 * layers, both pure/deterministic:
 *  1. An exact match on `normalizedTextHash` (sha256 of the normalized
 *     text) — O(1) via the indexed column, used by `QuestionsService` at
 *     create time to short-circuit before even running the near-match pass.
 *  2. A near-match pass (word-set Jaccard similarity) over a bounded
 *     candidate set the caller supplies (e.g. a bank's own versions) — no
 *     full-table scan, no DB extension.
 */
@Injectable()
export class DuplicateDetectionService {
  normalize(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  hash(text: string): string {
    return createHash('sha256').update(this.normalize(text)).digest('hex');
  }

  /** 1.0 = identical word sets; 0.0 = nothing in common. */
  similarity(a: string, b: string): number {
    const setA = new Set(this.normalize(a).split(' ').filter(Boolean));
    const setB = new Set(this.normalize(b).split(' ').filter(Boolean));
    if (setA.size === 0 || setB.size === 0) return 0;
    let intersection = 0;
    for (const word of setA) if (setB.has(word)) intersection += 1;
    const union = setA.size + setB.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  /** Threshold for flagging a "near" (not exact) duplicate for review. */
  readonly NEAR_DUPLICATE_THRESHOLD = 0.75;

  findNearDuplicates<T extends { text: string }>(
    text: string,
    candidates: T[],
  ): (T & { similarity: number })[] {
    return candidates
      .map((c) => ({ ...c, similarity: this.similarity(text, c.text) }))
      .filter((c) => c.similarity >= this.NEAR_DUPLICATE_THRESHOLD)
      .sort((a, b) => b.similarity - a.similarity);
  }
}
