/**
 * content/ holds the problem bank (each file an array of problems) plus reference data that is not a
 * problem file. Every loader of the problem bank filters file names through isProblemFile.
 */
export const REFERENCE_FILES: readonly string[] = ['reactions.json'];

export const isProblemFile = (f: string): boolean => f.endsWith('.json') && !REFERENCE_FILES.includes(f);
