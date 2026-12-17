// @ts-check
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLlmsTxt from 'starlight-llms-txt';
import starlightVersions from 'starlight-versions';
import { RELEASE_META } from './src/config/release.ts';

/**
 * Resolves the git commit date (YYYY-MM-DD) for the source doc backing a sitemap URL.
 * Returns undefined if no git commit exists for the file so <lastmod> is omitted rather than faked.
 * @param {string} locUrl
 */
function gitLastModForUrl(locUrl) {
	try {
		const u = new URL(locUrl);
		const slug = u.pathname.replace(/^\/+|\/+$/g, '') || 'index';
		const docsDir = path.resolve(process.cwd(), 'src/content/docs');
		const candidates = [
			path.join(docsDir, `${slug}.md`),
			path.join(docsDir, `${slug}.mdx`),
			path.join(docsDir, slug, 'index.md'),
			path.join(docsDir, slug, 'index.mdx'),
		];
		const sourceFile = candidates.find((p) => fs.existsSync(p));
		if (!sourceFile) return undefined;
		const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', sourceFile], {
			encoding: 'utf8',
		}).trim();
		return /^\d{4}-\d{2}-\d{2}$/u.test(out) ? out : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Post-build hook that enriches @astrojs/sitemap output with per-file git <lastmod> tags
 * and writes /sitemap.xml alongside /sitemap-index.xml.
 */
function geoSitemapEnricher() {
	return {
		name: 'agboss-geo-sitemap',
		hooks: {
			'astro:build:done': async ({ dir }) => {
				const outDir = fileURLToPath(dir);
				const s0 = path.join(outDir, 'sitemap-0.xml');
				const sMain = path.join(outDir, 'sitemap.xml');
				if (fs.existsSync(s0)) {
					const xml = fs.readFileSync(s0, 'utf8');
					const enriched = xml.replace(
						/<loc>([^<]+)<\/loc>(?!\s*<lastmod>)/g,
						(_match, loc) => {
							const lastMod = gitLastModForUrl(loc);
							return lastMod ? `<loc>${loc}</loc><lastmod>${lastMod}</lastmod>` : `<loc>${loc}</loc>`;
						},
					);
					fs.writeFileSync(s0, enriched, 'utf8');
					fs.writeFileSync(sMain, enriched, 'utf8');
				}
				function walkHtml(dirPath) {
					for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
						const full = path.join(dirPath, entry.name);
						if (entry.isDirectory()) {
							walkHtml(full);
						} else if (entry.isFile() && entry.name.endsWith('.html')) {
							const html = fs.readFileSync(full, 'utf8');
							const updated = html
								.replace(/<div class="expressive-code">/g, '<div class="expressive-code" role="complementary">')
								.replace(/<table>/g, '<table role="complementary">');
							if (updated !== html) {
								fs.writeFileSync(full, updated, 'utf8');
							}
						}
					}
				}
				walkHtml(outDir);
			},
		},
	};
}

/**
 * starlight-llms-txt applies its `exclude` option to llms-small.txt only, so llms-full.txt would also contain the
 * archived 0.1.0 and 0.1.1 docs. This Vite transform makes llms-full.txt honour the same `exclude` (set on the plugin below).
 */
function llmsFullHonoursExclude() {
	return {
		name: 'agboss-llms-full-exclude',
		transform(code, id) {
			if (!id.replaceAll('\\', '/').endsWith('/starlight-llms-txt/llms-full.txt.ts')) return undefined;
			if (!code.includes('minify: false,')) throw new Error('starlight-llms-txt changed: re-check llmsFullHonoursExclude');
			return `import { starlightLllmsTxtContext as __ctx } from 'virtual:starlight-llms-txt/context';\n${code.replace('minify: false,', 'minify: false, exclude: __ctx.exclude,')}`;
		},
	};
}

// https://astro.build/config
export default defineConfig({
	site: 'https://agboss.dev',
	vite: { plugins: [llmsFullHonoursExclude()] },
	redirects: {
		'/examples/job-scout': '/examples/verified-examples/',
		// the 0.1.1 upgrade page is part of the archived 0.1.1 docs; the current docs have the 0.1.2 one
		'/upgrading-to-0-1-1': '/0.1.1/upgrading-to-0-1-1/',
		// 0.1.1 renamed or removed these pages' subjects (hard break, no compatibility with 0.1.0)
		'/reference/compaction': '/reference/memory/',
		'/reference/channel-role': '/reference/pause-target/',
		'/reference/reply-interpreter': '/reference/channel-interpreter/',
		'/reference/mcp-expose': '/reference/mcp-endpoint/',
		'/reference/on-answer': '/reference/arbiter/',
		'/reference/bind-tool': '/reference/tool/',
		'/reference/mcp-tool': '/reference/mcp/',
	},
	integrations: [
		starlight({
			title: 'AGBoss',
			description:
				'AGBoss is HarnessDSL: a typed language for agent harnesses, embedded in TypeScript and compiled to LangGraph. Its compiler rejects a harness that would break in production before any model is called, and its runtime keeps its guarantees when things fail.',
			logo: {
				light: './src/assets/agboss-mark-light.svg',
				dark: './src/assets/agboss-mark-dark.svg',
				alt: 'AGBoss',
			},
			social: [
				{ icon: 'github', label: 'GitHub', href: 'https://github.com/agbossjs/agboss' },
				{ icon: 'twitter', label: 'Twitter', href: 'https://x.com/agbossjs' },
				{ icon: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/company/agbossjs' },
			],
			favicon: '/favicon.svg',
			head: [
				{ tag: 'link', attrs: { rel: 'icon', href: '/favicon.ico', sizes: '32x32' } },
				{ tag: 'meta', attrs: { property: 'og:type', content: 'website' } },
				{ tag: 'meta', attrs: { property: 'og:site_name', content: 'AGBoss' } },
				{ tag: 'meta', attrs: { property: 'og:image', content: 'https://agboss.dev/og-image.png' } },
				{ tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
				{ tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
				{ tag: 'meta', attrs: { property: 'og:image:alt', content: 'AGBoss — HarnessDSL, a typed language for agent harnesses' } },
				{ tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
				{ tag: 'meta', attrs: { name: 'twitter:image', content: 'https://agboss.dev/og-image.png' } },
			],
			editLink: {
				baseUrl: 'https://github.com/agbossjs/agboss.dev/edit/main/',
			},
			sidebar: [
				{
					label: 'Getting Started',
					items: [
						{ label: "What's new in 0.1.2", slug: 'upgrading-to-0-1-2' },
						{ label: 'Why a language', slug: 'vision' },
						{ label: 'Guarantees', slug: 'guarantees' },
						{ label: 'Introduction', slug: 'getting-started/introduction' },
						{ label: 'Installation', slug: 'getting-started/installation' },
						{ label: 'Quick start', slug: 'getting-started/quick-start' },
						{ label: 'Interactive Feature Explorer', slug: 'features' },
					],
				},
				{
					label: 'Core Concepts',
					items: [
						{ label: '7 Architectural Principles', slug: 'concepts/architecture' },
						{ label: 'AI Coding Skills (AGENTS.md)', slug: 'concepts/ai-coding-skills' },
						{ label: 'Progressive Crystallization', slug: 'concepts/progressive-crystallization' },
						{ label: 'Application & Lifecycle', slug: 'concepts/application' },
						{ label: 'Decorators & Role Segregation', slug: 'concepts/decorators' },
						{ label: 'Workflow HDSL & Topology', slug: 'concepts/workflow' },
						{ label: 'Path Scope (SSA) & Provenance', slug: 'concepts/path-scope' },
						{ label: 'DI & Custom Overrides', slug: 'concepts/dependency-injection' },
						{ label: 'Contexts & Authorization', slug: 'concepts/contexts' },
						{ label: 'Environments, Secrets & Units', slug: 'concepts/environments' },
					],
				},
				{
					label: 'Testing & Evaluation (5 Loops)',
					items: [
						{ label: '5-Loop Verification Funnel', slug: 'concepts/verification-funnel' },
						{ label: 'Loop 0–1: Unit Runners, testWith & VCR', slug: 'guides/testing-agents' },
						{ label: 'Loop 2–4: Evals, pass^k & Calibration', slug: 'guides/evaluation-and-profiles' },
					],
				},
				{
					label: 'Production Guides',
					items: [
						{ label: 'Parallel, Quorums & Child Workflows', slug: 'guides/parallel-quorums-and-child-workflows' },
						{ label: 'Channels, Pauses & Webhooks', slug: 'guides/channels-and-pauses' },
						{ label: 'Multi-Instance, Leases & SQLite', slug: 'guides/persistence-and-recovery' },
						{ label: 'Error Handling & Rollback', slug: 'guides/error-handling-and-rollback' },
						{ label: 'FinOps & Model Providers', slug: 'guides/finops-and-providers' },
						{ label: 'PII Policies & Guardrails', slug: 'guides/security-and-pii' },
						{ label: 'Memory & Compaction', slug: 'guides/memory-and-compaction' },
						{ label: 'Observability & Tracing', slug: 'guides/observability-and-tracing' },
						{ label: 'MCP, RAG & A2A Protocols', slug: 'guides/mcp-rag-and-a2a' },
					],
				},
				{
					label: 'A2A Extension Specifications',
					items: [
						{ label: 'Mesh extension (a2a/mesh/v1)', slug: 'a2a/mesh/v1' },
						{ label: 'Skills extension (a2a/skills/v1)', slug: 'a2a/skills/v1' },
					],
				},
				{
					label: 'Decorators: App & Workflow',
					items: [
						{ label: '@Application', slug: 'reference/application' },
						{ label: '@Workflow', slug: 'reference/workflow' },
						{ label: '@WorkflowStart', slug: 'reference/workflow-start' },
						{ label: '@WorkflowFinish', slug: 'reference/workflow-finish' },
						{ label: '@HealthCheck', slug: 'reference/health-check' },
					],
				},
				{
					label: 'Decorators: Flow & Routing',
					items: [
						{ label: '@Agent', slug: 'reference/agent' },
						{ label: '@Action', slug: 'reference/action' },
						{ label: '@Router', slug: 'reference/router' },
						{ label: '@Arbiter', slug: 'reference/arbiter' },
						{ label: '@Memory', slug: 'reference/memory' },
					],
				},
				{
					label: 'Decorators: Tools, Quality & DI',
					items: [
						{ label: '@Tool', slug: 'reference/tool' },
						{ label: '@ToolInterceptor', slug: 'reference/tool-interceptor' },
						{ label: '@Judge', slug: 'reference/judge' },
						{ label: '@Injectable', slug: 'reference/injectable' },
						{ label: 'DTO Field Decorators', slug: 'reference/dto' },
					],
				},
				{
					label: 'Decorators: Governance & Safety',
					items: [
						{ label: '@ModelProvider', slug: 'reference/model-provider' },
						{ label: 'DecisionModel', slug: 'reference/decision-model' },
						{ label: '@DatabaseStorage', slug: 'reference/database-storage' },
						{ label: '@Budget', slug: 'reference/budget' },
						{ label: '@PiiPolicy', slug: 'reference/pii-policy' },
						{ label: '@InputGuardrail & @OutputGuardrail', slug: 'reference/guardrail' },
						{ label: '@ToolApproval & @ExternalTask', slug: 'reference/pause-target' },
						{ label: '@Channel', slug: 'reference/channel' },
						{ label: '@ChannelInterpreter', slug: 'reference/channel-interpreter' },
					],
				},
				{
					label: 'Decorators: Knowledge & Protocols',
					items: [
						{ label: '@Rag', slug: 'reference/rag' },
						{ label: '@McpServer', slug: 'reference/mcp' },
						{ label: '@McpEndpoint', slug: 'reference/mcp-endpoint' },
						{ label: '@A2AAgent', slug: 'reference/a2a-agent' },
						{ label: '@A2AEndpoint', slug: 'reference/a2a-endpoint' },
					],
				},
				{
					label: 'CLI, Examples & Releases',
					items: [
						{ label: 'agboss CLI', slug: 'cli' },
						{ label: '17 Verified Examples', slug: 'examples/verified-examples' },
						{ label: 'Showcase: Distributed Agent Recovery', slug: 'examples/distributed-agent-recovery' },
						{ label: 'Changelog & Releases', slug: 'changelog' },
						{ label: 'About AGBoss', slug: 'about' },
					],
				},
			],
			customCss: ['./src/styles/agboss-theme.css', './src/styles/pages.css'],
			components: {
				Head: './src/components/Head.astro',
				ThemeSelect: './src/components/ThemeToggle.astro',
				Header: './src/components/Header.astro',
				Footer: './src/components/Footer.astro',
			},
			plugins: [
				// 0.1.0 and 0.1.1 (published on npm) live as snapshots under src/content/docs/<version> (URLs /<version>/...)
				// with their own sidebars in src/content/versions/<version>.json; the current docs (0.1.3) stay at the
				// unprefixed URLs.
				starlightVersions({
					current: { label: RELEASE_META.displayVersion },
					versions: [
						{ slug: '0.1.1', label: 'v0.1.1' },
						{ slug: '0.1.0', label: 'v0.1.0' },
					],
				}),
				starlightLlmsTxt({
					// llms.txt describes the current docs only: the archived 0.1.0 and 0.1.1 snapshots are not duplicated into it.
					exclude: ['0.1.0', '0.1.0/**', '0.1.1', '0.1.1/**'],
					projectName: 'AGBoss (HarnessDSL)',
					description:
						'AGBoss is HarnessDSL: a typed language for agent harnesses, embedded in TypeScript and compiled to LangGraph. A harness is written as typed decorator components (agents, routers, actions, tools, budgets) and flow paths. The compiler, agboss check, rejects a harness that would break in production before any model is called, and the runtime keeps its guarantees under failure: saga compensation, budgets, PII masking, human pauses and multi-instance leases. Verified before they run. Correct when things go wrong. Built to evolve for years.',
					details:
						'Install with `npm exec --yes --package=@agboss/cli@0.1.3 -- agboss create my-app`. Ten Apache-2.0 packages at 0.1.3: @agboss/core (runtime), @agboss/cli (compiler, generator, dev tools), @agboss/langfuse (Langfuse tracing), the stores @agboss/postgres, @agboss/mongodb, @agboss/redis and @agboss/mysql for several instances, and the pause channels @agboss/github, @agboss/telegram and @agboss/slack. Workflows use one chained call per line (`onStart(Start).toAgent(Agent).toFinish(Finish)`), DTOs are validated field-decorated classes (`@agboss/core/dto`), settings come from `defineEnv`, and tests run offline with `testWith(App)`, `testAgent(Agent)` and `testUnit(Component)` from `@agboss/core/testing`.',
					customSets: [
						{
							label: 'Core Concepts & HarnessDSL (HDSL)',
							paths: ['getting-started/**', 'concepts/**'],
							description: 'What AGBoss is, installation, the application and workflow model, Path Scope, decorators and dependency injection.',
						},
						{
							label: 'Production, FinOps, Security & Testing Guides',
							paths: ['guides/**'],
							description: 'Testing with testWith, testAgent and testUnit, @EvalSuite and pass@k / pass^k, error handling and rollback, channels and two-phase pauses, FinOps budgets, PII policies, SQLite durability, ChildPlacement.AnyWorker work-stealing, Langfuse tracing, MCP, RAG, A2A mesh + agboss hub, and AI coding skills.',
						},
						{
							label: 'API Reference, CLI & Changelog',
							paths: ['reference/**', 'cli', 'changelog'],
							description: 'Complete decorator contracts, HarnessDSL (HDSL) flow methods, standard DTOs, agboss CLI commands, and release changelog.',
						},
						{
							label: 'Examples',
							paths: ['examples/**'],
							description: '17 standalone verified applications in agbossjs/agboss-examples (01-hello-agboss through 17-browser-bot-bypass), the Distributed Agent Recovery multi-process showcase (agbossjs/distributed-agent-recovery), plus flow-patterns.',
						},
					],
					optionalLinks: [
						{
							label: 'AGBoss Framework GitHub Repository',
							url: 'https://github.com/agbossjs/agboss',
							description: 'Source code, issue tracker, and examples/flow-patterns.',
						},
						{
							label: 'AGBoss Verified Examples Repository',
							url: 'https://github.com/agbossjs/agboss-examples',
							description: '17 standalone verified applications (01-hello-agboss through 17-browser-bot-bypass: path scope, sagas, clusters, the A2A and MCP mesh, the LangGraph migration, job-scout, routing, quorums, safe payments, payment gateways, RAG reranking, Kubernetes with PostgreSQL, MongoDB with Redis, and browsers).',
						},
						{
							label: 'AGBoss Distributed Agent Recovery Showcase',
							url: 'https://github.com/agbossjs/distributed-agent-recovery',
							description: 'Multi-process distributed AI release pipeline demonstrating ChildPlacement.AnyWorker load balancing, LIFO saga compensation, live AI recovery planning, checkpoint takeover, and two-layer zombie worker lease fencing.',
						},
						{
							label: 'Why AGBoss',
							url: 'https://agboss.dev/why/',
							description: 'Architectural overview comparing AGBoss with raw orchestration libraries and hosted agent platforms.',
						},
						{
							label: 'AGBoss Roadmap',
							url: 'https://agboss.dev/roadmap/',
							description: 'Shipped capabilities and upcoming milestones.',
						},
					],
				}),
			],
		}),
		geoSitemapEnricher(),
	],
});
