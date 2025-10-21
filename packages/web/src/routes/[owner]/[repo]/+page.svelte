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
	{:else}
		<div class="alert alert-info">
			<div>
				<span>No commits found for this repository. It might be empty.</span>
			</div>
		</div>
	{/if}
</div>