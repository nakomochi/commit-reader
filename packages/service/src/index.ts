import { Hono } from "hono";
import { cors } from "hono/cors";
import { vValidator } from "@hono/valibot-validator";
import * as v from "valibot";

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
			}),
		),
		committer: v.nullable(
			v.object({
				name: v.optional(v.string()),
				date: v.optional(v.string()),
			}),
		),
	}),
	author: v.nullable(
		v.object({
			avatar_url: v.optional(v.string()),
		}),
	),
});

const GithubCommitsResponseSchema = v.array(GithubCommitSchema);

const CommitsQuerySchema = v.object({
	page: v.string(),
	per_page: v.string(),
});

const GitTreeItemSchema = v.object({
	path: v.string(),
	type: v.picklist(["blob", "tree"]),
	sha: v.string(),
	size: v.optional(v.number()),
});

const GitTreeResponseSchema = v.object({
	sha: v.string(),
	tree: v.array(GitTreeItemSchema),
	truncated: v.boolean(),
});

// Bindings are defined in wrangler.jsonc
type Bindings = {
	GITHUB_TOKEN?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// Helper function to parse GitHub's Link header for pagination
const parseLinkHeader = (header: string | null): { [key: string]: string } => {
	if (!header) {
		return {};
	}
	const links: { [key: string]: string } = {};
	const parts = header.split(",");
	parts.forEach((part) => {
		const section = part.split(";");
		if (section.length !== 2) {
			return;
		}
		const url = section[0].replace(/<(.*)>/, "$1").trim();
		const name = section[1].replace(/rel="(.*)"/, "$1").trim();
		links[name] = url;
	});
	return links;
};

const route = app
	.use(
		cors({
			origin: ["http://localhost:5173"],
		}),
	)
	.get("/", (c) => {
		return c.text("Commit Reader API service is running.");
	})
	.get("/api/search", async (c) => {
		const query = c.req.query("q");

		if (!query) {
			return c.json({ error: "Search query 'q' is required" }, 400);
		}

		const githubApiUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(
			query,
		)}&per_page=10`;

		const headers: Record<string, string> = {
			"User-Agent": "commit-reader-app",
			Accept: "application/vnd.github.v3+json",
		};
		if (c.env.GITHUB_TOKEN) {
			headers.Authorization = `Bearer ${c.env.GITHUB_TOKEN}`;
		}

		try {
			const response = await fetch(githubApiUrl, { headers });
			if (!response.ok) {
				const errorBody = await response.json();
				return c.json({
					error: "Failed to fetch from GitHub API",
					details: errorBody,
				});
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
			return c.json({ error: "Internal server error" }, 500);
		}
	})
	.get("/api/repos/:owner/:repo/commits", 
		vValidator("query", CommitsQuerySchema),
		async (c) => {
		const { owner, repo } = c.req.param();
		const query = v.parse(CommitsQuerySchema, c.req.query());
		const uiPage = parseInt(query.page || "1", 10);
		const perPage = parseInt(query.per_page || "30", 10); // Default to 30 commits per page

		let githubLastPage = 1;

		// Step 1: Determine the last page number from GitHub's perspective
		try {
			const initialResponse = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits?per_page=${perPage}&page=1`, {
				headers: {
					"User-Agent": "commit-reader-app",
					Accept: "application/vnd.github.v3+json",
					Authorization: c.env.GITHUB_TOKEN
						? `Bearer ${c.env.GITHUB_TOKEN}`
						: "",
				},
			});

			if (!initialResponse.ok) {
				const errorBody = await initialResponse.json();
				return c.json(
					{
						error: `Failed to get initial commit page info for ${owner}/${repo}`,
						details: errorBody,
					},
					initialResponse,
				);
			}

			const linkHeader = initialResponse.headers.get("Link");
			const links = parseLinkHeader(linkHeader);
			if (links.last) {
				const lastUrl = new URL(links.last);
				githubLastPage = parseInt(lastUrl.searchParams.get("page") || "1", 10);
			}
		} catch (e) {
			console.error("Error determining GitHub last page:", e);
			// Proceed with default githubLastPage = 1 if error occurs
		}

		// Step 2: Calculate GitHub's `page` to request
		const githubPageToFetch = Math.max(1, githubLastPage - (uiPage - 1));

		const githubApiUrl = `https://api.github.com/repos/${owner}/${repo}/commits?page=${githubPageToFetch}&per_page=${perPage}`;

		try {
			const response = await fetch(githubApiUrl, {
				headers: {
					"User-Agent": "commit-reader-app",
					Accept: "application/vnd.github.v3+json",
					Authorization: c.env.GITHUB_TOKEN
						? `Bearer ${c.env.GITHUB_TOKEN}`
						: "",
				},
			});

			if (!response.ok) {
				const errorBody = await response.json();
				return c.json(
					{
						error: `Failed to fetch commits from GitHub API for ${owner}/${repo}`,
						details: errorBody,
					},
					response,
				);
			}

			const commitsPage = await response.json();
			if (!Array.isArray(commitsPage)) {
				return c.json({ commits: [], nextPageUrl: null, prevPageUrl: null });
			}
			const validatedCommits = v.parse(
				GithubCommitsResponseSchema,
				commitsPage,
			);

			// const linkHeader = response.headers.get("Link");
			// const githubLinks = parseLinkHeader(linkHeader);

			// Step 4: Adjust nextPageUrl and prevPageUrl for UI
			let uiNextPageUrl: string | null = null;
			let uiPrevPageUrl: string | null = null;
			const origin = new URL(c.req.url).origin;

			if (uiPage < githubLastPage) { // If not on the last UI page (which is GitHub's first page)
				uiNextPageUrl = `${origin}/api/repos/${owner}/${repo}/commits?page=${uiPage + 1}&per_page=${perPage}`;
			}
			if (uiPage > 1) { // If not on the first UI page
				uiPrevPageUrl = `${origin}/api/repos/${owner}/${repo}/commits?page=${uiPage - 1}&per_page=${perPage}`;
			}

			const processedCommits = validatedCommits.map((commit) => ({
				sha: commit.sha,
				message: commit.commit.message,
				author: {
					name: commit.commit.author?.name || "N/A",
					date: commit.commit.author?.date,
				},
				committer: {
					name: commit.commit.committer?.name || "N/A",
					date: commit.commit.committer?.date,
				},
				avatar_url: commit.author?.avatar_url,
			}));

			return c.json({
				commits: processedCommits.reverse(), // Reverse to show oldest first on this page
				nextPageUrl: uiNextPageUrl,
				prevPageUrl: uiPrevPageUrl,
			});
		} catch (e) {
			console.error(e);
			return c.json(
				{ error: "Internal server error while fetching commits" },
				500,
			);
		}
	})
	.get("/api/repos/:owner/:repo/trees/:commitId", async (c) => {
		const { owner, repo, commitId } = c.req.param();
		const githubApiUrl = `https://api.github.com/repos/${owner}/${repo}/git/trees/${commitId}?recursive=1`;

		try {
			const response = await fetch(githubApiUrl, {
				headers: {
					"User-Agent": "commit-reader-app",
					Accept: "application/vnd.github.v3+json",
					Authorization: c.env.GITHUB_TOKEN
						? `Bearer ${c.env.GITHUB_TOKEN}`
						: "",
				},
			});
			if (!response.ok) {
				const errorBody = await response.json();
				return c.json({
					error: `Failed to fetch tree for ${commitId}`,
					details: errorBody,
				});
			}
			const data = await response.json();
			const validatedData = v.parse(GitTreeResponseSchema, data);
			return c.json({
				tree: validatedData.tree,
				truncated: validatedData.truncated,
			});
		} catch (e) {
			console.error(e);
			return c.json(
				{ error: "Internal server error while fetching tree" },
				500,
			);
		}
	});

export default route;
export type AppType = typeof route;
