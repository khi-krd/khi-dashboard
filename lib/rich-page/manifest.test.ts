import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The rich-page folder is the same in khi-webiste and khi-dashboard. If this
 * fails, a file was edited without running `node scripts/sync-rich-page.mjs`
 * in the website repo — the editor and the public page would drift apart.
 */
describe("shared rich-page folder", () => {
	const dir = import.meta.dirname;
	const manifest = JSON.parse(
		readFileSync(join(dir, "MANIFEST.json"), "utf8"),
	) as Record<string, string>;

	it("lists every file in the folder", () => {
		const files = readdirSync(dir)
			.filter((name) => name !== "MANIFEST.json")
			.sort();
		expect(Object.keys(manifest).sort()).toEqual(files);
	});

	it("matches the manifest byte for byte", () => {
		for (const [name, hash] of Object.entries(manifest)) {
			const actual = createHash("sha256")
				.update(readFileSync(join(dir, name)))
				.digest("hex");
			expect(actual, name).toBe(hash);
		}
	});
});
