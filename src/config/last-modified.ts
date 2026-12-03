import { execFileSync } from 'node:child_process';

/** First publication date of the site; also the last resort when git metadata is unavailable. */
export const PUBLISHED_DATE = '2026-10-01';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/u;

function gitDay(args: string[]): string | undefined {
	try {
		const out = execFileSync('git', args, { encoding: 'utf8' }).trim();
		return ISO_DAY.test(out) ? out : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The one "last updated" date of a page: the git commit date (YYYY-MM-DD) of its source file,
 * else of the latest commit, else the publication date. Head.astro (JSON-LD dateModified,
 * article:modified_time) and Footer.astro (the visible date) both read it, so they always agree.
 */
export function lastModifiedOf(filePath?: string): string {
	const fileDay = filePath
		? gitDay(['log', '-1', '--format=%cs', '--', filePath])
		: undefined;
	return fileDay ?? gitDay(['log', '-1', '--format=%cs']) ?? PUBLISHED_DATE;
}
