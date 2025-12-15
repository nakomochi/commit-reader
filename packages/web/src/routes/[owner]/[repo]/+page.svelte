<script lang="ts">
	import type { PageData } from './$types';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';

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

	// Helper to parse pagination URLs
	function getPageParamsFromUrl(url: string | null) {
		if (!url) return null;
		try {
			const urlObj = new URL(url);
			const after = urlObj.searchParams.get('after');
			const before = urlObj.searchParams.get('before');
			const per_page = urlObj.searchParams.get('per_page');
			return { after, before, per_page };
		} catch (e) {
			console.error('Failed to parse pagination URL:', e);
			return null;
		}
	}

	const prevPageParams = getPageParamsFromUrl(data.prevPageUrl);
	const nextPageParams = getPageParamsFromUrl(data.nextPageUrl);

	function buildHref(params: { after?: string | null; before?: string | null; per_page?: string | null } | null) {
		if (!params) return null;
		const searchParams = new URLSearchParams();
		if (params.after) searchParams.set('after', params.after);
		if (params.before) searchParams.set('before', params.before);
		if (params.per_page) searchParams.set('per_page', params.per_page);
		return `/${data.owner}/${data.repo}?${searchParams.toString()}`;
	}

	const prevHref = buildHref(prevPageParams);
	const nextHref = buildHref(nextPageParams);

	// Page size selector
	let currentPerPage = $page.url.searchParams.get('per_page') || '30';

	function changePageSize(newSize: string) {
		const url = new URL($page.url);
		url.searchParams.set('per_page', newSize);
		// Reset to first page when changing page size
		url.searchParams.delete('after');
		url.searchParams.delete('before');
		goto(url.toString());
	}
</script>

<div class="p-4 md:p-8">
	<div class="breadcrumbs text-sm">
		<ul>
			<li><a href="/">Search</a></li>
			<li><span class="font-semibold">{data.owner}/{data.repo}</span></li>
		</ul>
	</div>

	<h1 class="text-3xl font-bold my-4">Commits for {data.owner}/{data.repo}</h1>

	{#if data.totalCount !== undefined}
		<p class="text-sm opacity-70 mb-2">Total commits: {data.totalCount}</p>
	{/if}

	<div class="flex justify-between items-center mb-4">
		<div class="form-control">
			<label class="label">
				<span class="label-text">Commits per page:</span>
			</label>
			<select
				class="select select-bordered select-sm"
				value={currentPerPage}
				onchange={(e) => changePageSize(e.currentTarget.value)}
			>
				<option value="10">10</option>
				<option value="20">20</option>
				<option value="30">30</option>
				<option value="50">50</option>
				<option value="100">100</option>
			</select>
		</div>
	</div>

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