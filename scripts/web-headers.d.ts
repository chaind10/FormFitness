export function supabaseOrigin(value: string | undefined | null): string | null;
export function contentSecurityPolicy(options?: { supabaseUrl?: string | null }): string;
export function securityHeaders(options?: { supabaseUrl?: string | null }): Record<string, string>;
export function toHeadersFile(headers: Record<string, string>): string;
