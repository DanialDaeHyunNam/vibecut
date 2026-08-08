import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: { getAppPath: () => "/tmp" } }));
vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
	createSdkMcpServer: () => ({}),
	query: () => ({}),
}));

const { vendoredClaudeBinaryCandidates } = await import("./claudeCode");

describe("vendoredClaudeBinaryCandidates", () => {
	it("prefers the unpacked copy in a packaged build", () => {
		// The archive path is also listed by asar and passes fs.existsSync, but
		// spawning it fails with ENOTDIR — the unpacked copy must win.
		expect(
			vendoredClaudeBinaryCandidates(
				"/Applications/Vibecut.app/Contents/Resources/app.asar",
				"darwin",
				"arm64",
			),
		).toEqual([
			"/Applications/Vibecut.app/Contents/Resources/app.asar.unpacked/node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude",
			"/Applications/Vibecut.app/Contents/Resources/app.asar/node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude",
		]);
	});

	it("yields a single path in dev, where there is no asar", () => {
		expect(vendoredClaudeBinaryCandidates("/work/cinerec", "darwin", "arm64")).toEqual([
			"/work/cinerec/node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude",
		]);
	});

	it("looks for claude.exe on windows", () => {
		expect(vendoredClaudeBinaryCandidates("C:\\app", "win32", "x64")[0]).toContain("claude.exe");
	});
});
