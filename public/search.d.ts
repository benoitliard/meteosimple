export function plain(text: string): string;
export function find<T extends { name: string }>(places: T[], query: string, most: number): T[];
