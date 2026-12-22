type Editions = { blog: Record<string, string>; localizedBlog: Record<string, Record<string, string>> };
export function renameRetired<T extends Editions>(bundle: T): T;
