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
	GITHUB_CLIENT_ID?: string;
	GITHUB_CLIENT_SECRET?: string;
	JWT_SECRET?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// JWT Helper Functions using Web Crypto API
async function generateJWT(
	payload: Record<string, unknown>,
	secret: string,
): Promise<string> {
	const header = { alg: "HS256", typ: "JWT" };
	const encodedHeader = btoa(JSON.stringify(header))
		.replace(/=/g, "")
		.replace(/\+/g, "-")
		.replace(/\//g, "_");
	const encodedPayload = btoa(JSON.stringify(payload))
		.replace(/=/g, "")
		.replace(/\+/g, "-")
		.replace(/\//g, "_");

	const data = `${encodedHeader}.${encodedPayload}`;
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);

	const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
	const encodedSignature = btoa(String.fromCharCode(...new Uint8Array(signature)))
		.replace(/=/g, "")
		.replace(/\+/g, "-")
		.replace(/\//g, "_");

	return `${data}.${encodedSignature}`;
}

async function verifyJWT(
	token: string,
	secret: string,
): Promise<Record<string, unknown> | null> {
	try {
		const parts = token.split(".");
		if (parts.length !== 3) return null;

		const [encodedHeader, encodedPayload, encodedSignature] = parts;
		const data = `${encodedHeader}.${encodedPayload}`;

		const encoder = new TextEncoder();
		const key = await crypto.subtle.importKey(
			"raw",
			encoder.encode(secret),
			{ name: "HMAC", hash: "SHA-256" },
			false,
			["verify"],
		);

		const signature = Uint8Array.from(
			atob(encodedSignature.replace(/-/g, "+").replace(/_/g, "/")),
			(c) => c.charCodeAt(0),
		);

		const valid = await crypto.subtle.verify(
			"HMAC",
			key,
			signature,
			encoder.encode(data),
		);

		if (!valid) return null;

		const payload = JSON.parse(
			atob(encodedPayload.replace(/-/g, "+").replace(/_/g, "/")),
		);
		return payload;
	} catch (e) {
		console.error("JWT verification error:", e);
		return null;
	}
}

// Helper to extract JWT from cookie or Authorization header
function extractToken(req: Request): string | null {
	// Check Authorization header
	const authHeader = req.headers.get("Authorization");
	if (authHeader?.startsWith("Bearer ")) {
		return authHeader.substring(7);
	}

	// Check cookie
	const cookie = req.headers.get("Cookie");
	if (cookie) {
		const match = cookie.match(/auth_token=([^;]+)/);
		if (match) return match[1];
	}

	return null;
}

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
			credentials: true,
		}),
	)
	.get("/", (c) => {
		return c.text("Commit Reader API service is running.");
	})
	.get("/auth/github", (c) => {
		const clientId = c.env.GITHUB_CLIENT_ID;
		if (!clientId) {
			return c.json({ error: "GitHub OAuth not configured" }, 500);
		}

		const redirectUri = `${new URL(c.req.url).origin}/auth/github/callback`;
		const scope = "repo,read:user";
		const state = crypto.randomUUID();

		const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&state=${state}`;

		return c.json({ authUrl: githubAuthUrl });
	})
	.get("/auth/github/callback", async (c) => {
		const code = c.req.query("code");
		const clientId = c.env.GITHUB_CLIENT_ID;
		const clientSecret = c.env.GITHUB_CLIENT_SECRET;
		const jwtSecret = c.env.JWT_SECRET || "default-secret-change-me";

		if (!code || !clientId || !clientSecret) {
			return c.json({ error: "Invalid OAuth callback" }, 400);
		}

		try {
			// Exchange code for access token
			const tokenResponse = await fetch(
				"https://github.com/login/oauth/access_token",
				{
					method: "POST",
					headers: {
						Accept: "application/json",
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						client_id: clientId,
						client_secret: clientSecret,
						code: code,
					}),
				},
			);

			const tokenData = await tokenResponse.json();
			if (!tokenResponse.ok || !tokenData.access_token) {
				return c.json({ error: "Failed to get access token" }, 400);
			}

			const accessToken = tokenData.access_token;

			// Get user info
			const userResponse = await fetch("https://api.github.com/user", {
				headers: {
					Authorization: `Bearer ${accessToken}`,
					Accept: "application/vnd.github.v3+json",
				},
			});

			const userData = await userResponse.json();
			if (!userResponse.ok) {
				return c.json({ error: "Failed to get user info" }, 400);
			}

			// Generate JWT
			const jwt = await generateJWT(
				{
					githubToken: accessToken,
					username: userData.login,
					userId: userData.id,
					exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30, // 30 days
				},
				jwtSecret,
			);

			// Return HTML that sets cookie and redirects
			const html = `
				<!DOCTYPE html>
				<html>
				<head>
					<script>
						document.cookie = "auth_token=${jwt}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax";
						window.location.href = "http://localhost:5173/";
					</script>
				</head>
				<body>
					<p>Redirecting...</p>
				</body>
				</html>
			`;

			return c.html(html);
		} catch (e) {
			console.error("OAuth error:", e);
			return c.json({ error: "OAuth flow failed" }, 500);
		}
	})
	.get("/auth/user", async (c) => {
		const token = extractToken(c.req.raw);
		const jwtSecret = c.env.JWT_SECRET || "default-secret-change-me";

		if (!token) {
			return c.json({ authenticated: false }, 401);
		}

		const payload = await verifyJWT(token, jwtSecret);
		if (!payload) {
			return c.json({ authenticated: false }, 401);
		}

		return c.json({
			authenticated: true,
			username: payload.username,
			userId: payload.userId,
		});
	})
	.post("/auth/logout", (c) => {
		const html = `
			<!DOCTYPE html>
			<html>
			<head>
				<script>
					document.cookie = "auth_token=; path=/; max-age=0";
					window.location.href = "http://localhost:5173/";
				</script>
			</head>
			<body>
				<p>Logging out...</p>
			</body>
			</html>
		`;
		return c.html(html);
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
	.get("/api/repos/:owner/:repo/commits", async (c) => {
		const { owner, repo } = c.req.param();
		const after = c.req.query("after") || null;
		const before = c.req.query("before") || null;
		const perPage = parseInt(c.req.query("per_page") || "30", 10);

		// Get GitHub token from JWT if available, otherwise use default token
		const token = extractToken(c.req.raw);
		const jwtSecret = c.env.JWT_SECRET || "default-secret-change-me";
		let githubToken = c.env.GITHUB_TOKEN;

		if (token) {
			const payload = await verifyJWT(token, jwtSecret);
			if (payload && payload.githubToken) {
				githubToken = payload.githubToken as string;
			}
		}

		// GraphQL query to fetch commits in chronological order (oldest first)
		const graphqlQuery = {
			query: `
				query($owner: String!, $name: String!, $first: Int, $after: String, $last: Int, $before: String) {
					repository(owner: $owner, name: $name) {
						defaultBranchRef {
							target {
								... on Commit {
									history(first: $first, after: $after, last: $last, before: $before) {
										pageInfo {
											hasNextPage
											hasPreviousPage
											endCursor
											startCursor
										}
										totalCount
										nodes {
											oid
											message
											committedDate
											author {
												name
												date
												user {
													avatarUrl
													login
												}
											}
										}
									}
								}
							}
						}
					}
				}
			`,
			variables: {
				owner,
				name: repo,
				...(before
					? { last: perPage, before }
					: { first: perPage, after }),
			},
		};

		try {
			const response = await fetch("https://api.github.com/graphql", {
				method: "POST",
				headers: {
					Authorization: githubToken ? `Bearer ${githubToken}` : "",
					"Content-Type": "application/json",
					"User-Agent": "commit-reader-app",
				},
				body: JSON.stringify(graphqlQuery),
			});

			if (!response.ok) {
				const errorBody = await response.json();
				return c.json(
					{
						error: `Failed to fetch commits from GitHub GraphQL API for ${owner}/${repo}`,
						details: errorBody,
					},
					response.status,
				);
			}

			const result = await response.json();

			if (result.errors) {
				return c.json(
					{
						error: "GraphQL query error",
						details: result.errors,
					},
					400,
				);
			}

			const history =
				result.data?.repository?.defaultBranchRef?.target?.history;

			if (!history) {
				return c.json({ commits: [], nextPageUrl: null, prevPageUrl: null });
			}

			const { nodes, pageInfo } = history;
			const origin = new URL(c.req.url).origin;

			const processedCommits = nodes.map((commit: any) => ({
				sha: commit.oid,
				message: commit.message,
				author: {
					name: commit.author?.name || "N/A",
					date: commit.author?.date || commit.committedDate,
				},
				avatar_url: commit.author?.user?.avatarUrl,
			}));

			// Construct pagination URLs
			let nextPageUrl: string | null = null;
			let prevPageUrl: string | null = null;

			if (pageInfo.hasNextPage && pageInfo.endCursor) {
				nextPageUrl = `${origin}/api/repos/${owner}/${repo}/commits?after=${encodeURIComponent(pageInfo.endCursor)}&per_page=${perPage}`;
			}

			if (pageInfo.hasPreviousPage && pageInfo.startCursor) {
				prevPageUrl = `${origin}/api/repos/${owner}/${repo}/commits?before=${encodeURIComponent(pageInfo.startCursor)}&per_page=${perPage}`;
			}

			return c.json({
				commits: processedCommits,
				nextPageUrl,
				prevPageUrl,
				totalCount: history.totalCount,
			});
		} catch (e) {
			console.error("Error fetching commits:", e);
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
