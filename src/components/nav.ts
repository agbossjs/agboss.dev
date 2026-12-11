// Site navigation — shared by the header mega menu and the footer sitemap.
// Items without `href` render as "soon" (visible in the design, not clickable yet).
import { RELEASE_META } from '../config/release';

export interface NavLink {
	label: string;
	href?: string;
	note?: string;
}

export interface NavGroup {
	title?: string;
	links: NavLink[];
}

export interface NavItem {
	label: string;
	href?: string; // top-level link without a dropdown
	blurb?: string; // one line shown at the left of the dropdown panel
	groups?: NavGroup[];
	soon?: boolean;
}

export const NAV: NavItem[] = [
	{
		label: 'Why AGBoss',
		blurb: 'A typed language for agent harnesses: verified before they run, correct when things go wrong, proven by tests.',
		groups: [
			{
				links: [
					{ label: 'Why a language (Vision)', href: '/vision/' },
					{ label: 'Guarantees & what we do not claim', href: '/guarantees/' },
					{ label: '17 Executable Proofs', href: '/examples/verified-examples/' },
					{ label: 'Why AGBoss (Manifesto)', href: '/why/' },
					{ label: 'Interactive Feature Explorer', href: '/features/' },
					{ label: '7 Architectural Principles', href: '/concepts/architecture/' },
					{ label: '5-Loop Verification Funnel', href: '/concepts/verification-funnel/' },
					{ label: 'AI Coding Skills (AGENTS.md)', href: '/concepts/ai-coding-skills/' },
					{ label: 'Progressive Crystallization', href: '/concepts/progressive-crystallization/' },
					{ label: 'About AGBoss', href: '/about/' },
				],
			},
			{
				title: 'Architecture & Patterns',
				links: [
					{ label: 'Canonical Topology & Quorums (HDSL)', href: '/concepts/workflow/' },
					{ label: 'Path-Scoped SSA Dataflow', href: '/concepts/path-scope/' },
					{ label: 'Transactional Sagas & Rollback', href: '/guides/error-handling-and-rollback/' },
					{ label: 'Multi-Instance, Leases & SQLite', href: '/guides/persistence-and-recovery/' },
					{ label: 'Channels, Pauses & Webhooks', href: '/guides/channels-and-pauses/' },
					{ label: 'Prefix Cache Invariance & PII', href: '/guides/security-and-pii/' },
				],
			},
		],
	},
	{ label: 'Architecture', href: '/concepts/architecture/' },
	{
		label: 'Learn',
		blurb: 'From an empty folder to a multi-instance, cost-capped, deterministic agent application.',
		groups: [
			{
				title: 'Getting started',
				links: [
					{ label: 'Introduction', href: '/getting-started/introduction/' },
					{ label: 'Installation', href: '/getting-started/installation/' },
					{ label: 'Quickstart', href: '/getting-started/quick-start/' },
					{ label: 'job-scout & flow-patterns', href: '/examples/verified-examples/' },
					{ label: 'Showcase: Distributed Recovery', href: '/examples/distributed-agent-recovery/' },
					{ label: "What's new in 0.1.2", href: '/upgrading-to-0-1-2/' },
					{ label: 'Changelog & releases', href: '/changelog/' },
				],
			},
			{
				title: 'Testing & Evaluation (5 Loops)',
				links: [
					{ label: '5-Loop Verification Funnel', href: '/concepts/verification-funnel/' },
					{ label: 'Loop 0–1: Unit Runners, testWith & VCR', href: '/guides/testing-agents/' },
					{ label: 'Loop 2–4: Evals, pass^k & Calibration', href: '/guides/evaluation-and-profiles/' },
					{ label: 'Loop B: Progressive Crystallization', href: '/concepts/progressive-crystallization/' },
				],
			},
			{
				title: 'Production Guides',
				links: [
					{ label: 'Parallel, quorums & child workflows', href: '/guides/parallel-quorums-and-child-workflows/' },
					{ label: 'Channels, pauses & webhooks', href: '/guides/channels-and-pauses/' },
					{ label: 'Multi-instance, leases & SQLite', href: '/guides/persistence-and-recovery/' },
					{ label: 'Error handling & rollback', href: '/guides/error-handling-and-rollback/' },
					{ label: 'FinOps & model providers', href: '/guides/finops-and-providers/' },
					{ label: 'PII policies & guardrails', href: '/guides/security-and-pii/' },
					{ label: 'Memory & compaction', href: '/guides/memory-and-compaction/' },
					{ label: 'Observability & tracing', href: '/guides/observability-and-tracing/' },
					{ label: 'MCP, RAG & A2A protocols', href: '/guides/mcp-rag-and-a2a/' },
				],
			},
		],
	},
	{
		label: 'Docs',
		blurb: `Core concepts, HarnessDSL (HDSL) syntax, categorized decorator reference, CLI, and release notes (${RELEASE_META.displayVersion}).`,
		groups: [
			{
				title: 'Core Concepts',
				links: [
					{ label: 'Interactive Feature Explorer', href: '/features/' },
					{ label: '7 Architectural Principles', href: '/concepts/architecture/' },
					{ label: '5-Loop Verification Funnel', href: '/concepts/verification-funnel/' },
					{ label: 'AI Coding Skills (AGENTS.md)', href: '/concepts/ai-coding-skills/' },
					{ label: 'Progressive Crystallization', href: '/concepts/progressive-crystallization/' },
					{ label: '@Application & lifecycle', href: '/concepts/application/' },
					{ label: 'Decorators & Role Segregation', href: '/concepts/decorators/' },
					{ label: 'Workflow HDSL & Topology', href: '/concepts/workflow/' },
					{ label: 'Path Scope (SSA) & Provenance', href: '/concepts/path-scope/' },
					{ label: 'DI & Custom Overrides', href: '/concepts/dependency-injection/' },
					{ label: 'Contexts & authorization', href: '/concepts/contexts/' },
					{ label: 'Environments, secrets & units', href: '/concepts/environments/' },
				],
			},
			{
				title: 'App, Workflow & Flow Nodes',
				links: [
					{ label: '@Application', href: '/reference/application/' },
					{ label: '@Workflow', href: '/reference/workflow/' },
					{ label: '@WorkflowStart', href: '/reference/workflow-start/' },
					{ label: '@WorkflowFinish', href: '/reference/workflow-finish/' },
					{ label: '@HealthCheck', href: '/reference/health-check/' },
					{ label: '@Agent', href: '/reference/agent/' },
					{ label: '@Action', href: '/reference/action/' },
					{ label: '@Router', href: '/reference/router/' },
					{ label: '@Arbiter', href: '/reference/arbiter/' },
					{ label: '@Memory', href: '/reference/memory/' },
				],
			},
			{
				title: 'Tools, Quality, DI & Governance',
				links: [
					{ label: '@Tool', href: '/reference/tool/' },
					{ label: '@ToolInterceptor', href: '/reference/tool-interceptor/' },
					{ label: '@Judge', href: '/reference/judge/' },
					{ label: '@Injectable', href: '/reference/injectable/' },
					{ label: 'DTO Field Decorators', href: '/reference/dto/' },
					{ label: '@ModelProvider', href: '/reference/model-provider/' },
					{ label: 'DecisionModel', href: '/reference/decision-model/' },
					{ label: '@DatabaseStorage', href: '/reference/database-storage/' },
					{ label: '@Budget', href: '/reference/budget/' },
					{ label: '@PiiPolicy', href: '/reference/pii-policy/' },
					{ label: '@InputGuardrail & @OutputGuardrail', href: '/reference/guardrail/' },
					{ label: '@ToolApproval & @ExternalTask', href: '/reference/pause-target/' },
					{ label: '@Channel', href: '/reference/channel/' },
					{ label: '@ChannelInterpreter', href: '/reference/channel-interpreter/' },
				],
			},
			{
				title: 'Knowledge, Protocols & CLI',
				links: [
					{ label: '@Rag', href: '/reference/rag/' },
					{ label: '@McpServer', href: '/reference/mcp/' },
					{ label: '@McpEndpoint', href: '/reference/mcp-endpoint/' },
					{ label: '@A2AAgent', href: '/reference/a2a-agent/' },
					{ label: '@A2AEndpoint', href: '/reference/a2a-endpoint/' },
					{ label: 'CLI (agboss)', href: '/cli/' },
					{ label: `${RELEASE_META.displayVersion} Changelog`, href: '/changelog/' },
				],
			},
		],
	},
	{ label: 'Roadmap', href: '/roadmap/' },
	{
		label: 'Community',
		blurb: 'Ask, contribute, follow along.',
		groups: [
			{ links: [{ label: 'Overview', href: '/community/' }] },
			{
				title: 'Join the conversation',
				links: [
					{ label: 'GitHub', href: 'https://github.com/agbossjs/agboss' },
					{ label: 'X', href: 'https://x.com/agbossjs' },
					{ label: 'LinkedIn', href: 'https://www.linkedin.com/company/agbossjs' },
					{ label: 'YouTube', href: 'https://www.youtube.com/@agbossjs' },
				],
			},
		],
	},
	{
		label: 'Enterprise',
		soon: true,
		blurb: 'Support for teams running AGBoss in production. Coming.',
		groups: [
			{ links: [{ label: 'Overview', href: '/enterprise/' }] },
			{
				title: 'Planned',
				links: [
					{ label: 'Long-term support', href: '/enterprise/#lts' },
					{ label: 'Day-0 security patches', href: '/enterprise/#patches' },
					{ label: 'Automated upgrades', href: '/enterprise/#upgrades' },
					{ label: 'Governance & compliance', href: '/enterprise/#governance' },
				],
			},
		],
	},
];
