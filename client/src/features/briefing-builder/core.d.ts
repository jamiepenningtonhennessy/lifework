export interface RequestData {
  title: string; audience: string; outcome: string; resistance: string;
  sourceText: string; urls: string; duration: string; setting: string;
  brand: string; verification: string; scope: string; constraints: string;
}
export interface SourceFile { name: string; size: number; lastModified?: number; }
export const MAX_FILE: number;
export const MAX_TOTAL: number;
export const MAX_FILES: number;
export const DEFAULTS: Readonly<RequestData>;
export const EXAMPLE: Readonly<RequestData>;
export function validateFiles<T extends SourceFile>(existing: T[], incoming: T[]): { accepted: T[]; errors: string[] };
export function parseUrls(value: string): { urls: string[]; errors: string[] };
export function validateStep(step: number, data: RequestData, files?: SourceFile[]): string[];
export function slug(value: string): string;
export function safeFileName(value: string): string;
export function sourceNames(files: SourceFile[]): string[];
export function buildRequest(data: RequestData, files?: SourceFile[], date?: Date): string;
export function handoffReadme(title: string, names: string[]): string;
