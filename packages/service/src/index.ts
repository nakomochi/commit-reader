import { Hono } from 'hono';
import { cors } from 'hono/cors';
import * as v from 'valibot';

// Schemas for GitHub API responses
const GithubRepoSchema = v.object({
	id: v.number(),
	full_name: v.string(),
	description: v.nullable(v.string()),
	stargazers_count: v.number(),
	language: v.nullable(v.string()),
	owner: v.object({
		login: v.string(),
		avatar_url: v.string(),
	}),
});

const GithubSearchResponseSchema = v.object({
	items: v.array(GithubRepoSchema),
});

const GithubCommitSchema = v.object({
	sha: v.string(),
	commit: v.object({
		message: v.string(),
		author: v.nullable(
			v.object({
				name: v.optional(v.string()),
				date: v.optional(v.string()),
			})
		),
		committer: v.nullable(
			v.object({
				name: v.optional(v.string()),
				date: v.optional(v.string()),
			})
		),
	}),
	author: v.nullable(
		v.object({
			avatar_url: v.optional(v.string()),
		})
	),
});

const GithubCommitsResponseSchema = v.array(GithubCommitSchema);

// Bindings are defined in wrangler.jsonc
type Bindings = {
	// e.g. DB: D1Database
	GITHUB_TOKEN?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// Helper function to parse GitHub's Link header for pagination
const parseLinkHeader = (header: string | null): { [key: string]: string } => {
	if (!header) {
		return {};
	}
	const links: { [key: string]: string } = {};
	const parts = header.split(',');
	parts.forEach((part) => {
		const section = part.split(';');
		if (section.length !== 2) {
			return;
		}
		const url = section[0].replace(/<(.*)>/, '$1').trim();
		const name = section[1].replace(/rel="(.*)"/, '$1').trim();
		links[name] = url;
	});
	return links;
};

const route = app
	.use(cors({
		origin: ["http://localhost:5173"],
	}))
	.get('/', (c) => {
		return c.text('Commit Reader API service is running.');
	})
	.get('/api/search', async (c) => {
		const query = c.req.query('q');

		if (!query) {
			return c.json({ error: "Search query 'q' is required" }, 400);
		}

		const githubApiUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(
			query
		)}&per_page=10`;

		const headers: HeadersInit = {
		      'User-Agent': 'commit-reader-app',
		      Accept: 'application/vnd.github.v3+json',
		    };
		    if (c.env.GITHUB_TOKEN) {
		      headers.Authorization = `Bearer ${c.env.GITHUB_TOKEN}`;
		    }

		try {
		      const response = await fetch(githubApiUrl, { headers });
			if (!response.ok) {
				const errorBody = await response.json();
				return c.json({ error: 'Failed to fetch from GitHub API', details: errorBody });
			}

			const data = await response.json();
			const validatedData = v.parse(GithubSearchResponseSchema, data);

			const items = validatedData.items.map((item) => ({
				id: item.id,
				full_name: item.full_name,
				description: item.description,
				stargazers_count: item.stargazers_count,
				language: item.language,
				owner: {
					login: item.owner.login,
					avatar_url: item.owner.avatar_url,
				},
			}));

			return c.json({ items });
		} catch (e) {
			console.error(e);
			return c.json({ error: 'Internal server error' }, 500);
		}
	})
	.get('/api/repos/:owner/:repo/commits', async (c) => {
		const owner = c.req.param('owner');
		const repo = c.req.param('repo');
		let allCommits: v.InferOutput<typeof GithubCommitsResponseSchema> = [];
		let nextUrl: string | null = `https://api.github.com/repos/${owner}/${repo}/commits?per_page=100`;

		try {
			while (nextUrl) {
				const response = await fetch(nextUrl, {
					headers: {
						'User-Agent': 'commit-reader-app',
						Accept: 'application/vnd.github.v3+json',
						Authorization: c.env.GITHUB_TOKEN ? `Bearer ${c.env.GITHUB_TOKEN}` : '',
					},
				});

				if (!response.ok) {
					const errorBody = await response.json();
					return c.json(
						{ error: `Failed to fetch commits from GitHub API for ${owner}/${repo}`, details: errorBody },
						response
					);
				}

				const commitsPage = await response.json();
				if (!Array.isArray(commitsPage)) {
					return c.json({ commits: [] });
				}
				const validatedCommits = v.parse(GithubCommitsResponseSchema, commitsPage);
				allCommits = allCommits.concat(validatedCommits);

				const linkHeader = response.headers.get('Link');
				const links = parseLinkHeader(linkHeader);
				nextUrl = links.next || null;
			}

			const processedCommits = allCommits.map((commit) => ({
				sha: commit.sha,
				message: commit.commit.message,
				author: {
					name: commit.commit.author?.name || 'N/A',
					date: commit.commit.author?.date,
				},
				committer: {
					name: commit.commit.committer?.name || 'N/A',
					date: commit.commit.committer?.date,
				},
				avatar_url: commit.author?.avatar_url,
			}));

			return c.json({ commits: processedCommits.reverse() });
		} catch (e) {
			console.error(e);
			return c.json({ error: 'Internal server error while fetching commits' }, 500);
		}
	});

export default route;
export type AppType = typeof route;

