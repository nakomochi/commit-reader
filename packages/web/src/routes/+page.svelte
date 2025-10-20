<script lang="ts">
	import { client } from '$lib/client';
	import type { InferResponseType } from 'hono/client';

	// Infer the union of all possible response bodies
	type SearchResponse = InferResponseType<typeof client.api.search.$get>;
	// Extract the specific success response shape from the union
	type SuccessResponse = Extract<SearchResponse, { items: unknown[] }>;
	// Infer the type of a single item from the success response
	type RepoItem = SuccessResponse['items'][number];

	let searchQuery = '';
	let searchResults: RepoItem[] = [];
	let isLoading = false;
	let errorMessage = '';

	async function handleSubmit() {
		isLoading = true;
		errorMessage = '';
		searchResults = [];

		try {
			const res = await client.api.search.$get({ query: { q: searchQuery } });

			if (!res.ok) {
				const errorData = await res.json();
				if (typeof errorData === 'object' && errorData && 'error' in errorData) {
					throw new Error(String(errorData.error));
				} else {
					throw new Error('Failed to fetch search results.');
				}
			}

			const data = await res.json();

			if ('items' in data) {
				searchResults = data.items;
				if (searchResults.length === 0) {
					errorMessage = 'No repositories found.';
				}
			} else {
				throw new Error('Received an unexpected response format from the server.');
			}
		} catch (err) {
			if (err instanceof Error) {
				errorMessage = err.message;
			} else {
				errorMessage = 'An unknown error occurred.';
			}
		} finally {
			isLoading = false;
		}
	}
</script>

<div class="hero min-h-screen bg-base-200">
	<div class="hero-content text-center">
		<div class="max-w-4xl w-full">
			<h1 class="text-5xl font-bold">Commit Reader</h1>
			<p class="py-6">
				Learn from the history of open source software by reading code from the initial commit.
			</p>
			<form onsubmit={handleSubmit} class="form-control mb-8">
				<div class="input-group">
					<input
						type="text"
						bind:value={searchQuery}
						placeholder="Search for a public GitHub repository..."
						class="input input-bordered w-full"
						required
					/>
					<button type="submit" class="btn btn-primary" disabled={isLoading}>
						{#if isLoading}
							<span class="loading loading-spinner"></span>
						{/if}
						Search
					</button>
				</div>
			</form>

			{#if errorMessage && !isLoading}
				<div class="alert alert-warning shadow-lg">
					<div>
						<svg xmlns="http://www.w3.org/2000/svg" class="stroke-current flex-shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
						<span>{errorMessage}</span>
					</div>
				</div>
			{/if}

			<div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
				{#each searchResults as repo (repo.id)}
					<a href="/{repo.full_name}" class="card bg-base-100 shadow-xl hover:shadow-2xl transition-shadow">
						<div class="card-body">
							<h2 class="card-title">
								<div class="avatar mr-2">
									<div class="w-8 rounded-full">
										<img src={repo.owner.avatar_url} alt="{repo.owner.login}'s avatar" />
									</div>
								</div>
								{repo.full_name}
							</h2>
							<p class="text-sm text-base-content text-opacity-70 truncate">{repo.description}</p>
							<div class="card-actions justify-end mt-2">
								<div class="badge badge-outline">{repo.language || 'N/A'}</div>
								<div class="badge badge-outline">⭐ {repo.stargazers_count}</div>
							</div>
						</div>
					</a>
				{/each}
			</div>
		</div>
	</div>
</div>
