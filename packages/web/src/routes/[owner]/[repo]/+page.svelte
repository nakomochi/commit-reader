<script lang="ts">
	import type { PageData } from './$types';

	export let data: PageData;

	// Helper to format date strings
	function formatDate(dateString: string | undefined) {
		if (!dateString) return 'N/A';
		return new Date(dateString).toLocaleDateString('en-US', {
			year: 'numeric',
			month: 'short',
			day: 'numeric',
		});
	}

	// Helper to parse GitHub API pagination URLs
	function getPageParamsFromUrl(url: string | null) {
		if (!url) return null;
		try {
			console.log('Parsing pagination URL:', url);
			const urlObj = new URL(url);
			const page = urlObj.searchParams.get('page');
			const per_page = urlObj.searchParams.get('per_page');
			return { page, per_page };
		} catch (e) {
			console.error('Failed to parse pagination URL:', e);
			return null;
		}
	}

	const prevPageParams = getPageParamsFromUrl(data.prevPageUrl);
	const nextPageParams = getPageParamsFromUrl(data.nextPageUrl);

	const prevHref = prevPageParams ? `/${data.owner}/${data.repo}?page=${prevPageParams.page}&per_page=${prevPageParams.per_page}` : null;
	const nextHref = nextPageParams ? `/${data.owner}/${data.repo}?page=${nextPageParams.page}&per_page=${nextPageParams.per_page}` : null;
</script>

<div class="p-4 md:p-8">
	<div class="breadcrumbs text-sm">
		<ul>
			<li><a href="/">Search</a></li>
			<li><span class="font-semibold">{data.owner}/{data.repo}</span></li>
		</ul>
	</div>

	<h1 class="text-3xl font-bold my-4">Commits for {data.owner}/{data.repo}</h1>

	{#if data.commits && data.commits.length > 0}
		<div class="overflow-x-auto">
			<table class="table table-zebra w-full">
				<thead>
					<tr>
						<th>Commit</th>
						<th>Author</th>
						<th>Date</th>
					</tr>
				</thead>
				<tbody>
					{#each data.commits as commit}
						<tr>
							<td>
								<div class="flex items-center space-x-3">
									<div class="avatar">
										<div class="mask mask-squircle w-12 h-12">
											<img
												src={commit.avatar_url || `https://github.com/identicons/${commit.author.name}.png`}
												alt="{commit.author.name}'s avatar"
											/>
										</div>
									</div>
									<div>
										<div class="font-bold hover:underline">
											<a href="/{data.owner}/{data.repo}/commit/{commit.sha}" class="tooltip" data-tip={commit.sha}>
												{commit.message.split('\n')[0]}
											</a>
										</div>
										<div class="text-sm opacity-50 font-mono">{commit.sha.substring(0, 7)}</div>
									</div>
								</div>
							</td>
							<td>{commit.author.name}</td>
							<td>{formatDate(commit.author.date)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<div class="join grid grid-cols-2 w-full mt-4">
			<a href={prevHref} class="join-item btn btn-outline" class:btn-disabled={!prevHref}>Previous page</a>
			<a href={nextHref} class="join-item btn btn-outline" class:btn-disabled={!nextHref}>Next page</a>
		</div>
	{:else}
		<div class="alert alert-info">
			<div>
				<span>No commits found for this repository. It might be empty.</span>
			</div>
		</div>
	{/if}
</div>