<script lang="ts">
	import type { PageData } from './$types';
	import { File, Folder } from '@lucide/svelte';

	export let data: PageData;
</script>

<div class="p-4 md:p-8">
	<div class="breadcrumbs text-sm">
		<ul>
			<li><a href="/">Search</a></li>
			<li><a href="/{data.owner}/{data.repo}">{data.owner}/{data.repo}</a></li>
			<li class="font-semibold">
				<span class="font-mono">{data.commitId.substring(0, 7)}</span>
			</li>
		</ul>
	</div>

	<h1 class="text-3xl font-bold my-4">
		File Tree at <span class="font-mono">{data.commitId.substring(0, 7)}</span>
	</h1>

	{#if data.truncated}
		<div class="alert alert-warning my-4">
			<svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
			<span>Warning: The file tree is too large and has been truncated.</span>
		</div>
	{/if}

	{#if data.tree && data.tree.length > 0}
		<div class="overflow-x-auto">
			<table class="table w-full">
				<thead>
					<tr>
						<th>Type</th>
						<th>Path</th>
				</tr>
			</thead>
				<tbody>
					{#each data.tree as item}
						<tr>
							<td class="w-12">
								<div class="flex items-center space-x-3">
									{#if item.type === 'tree'}
										<Folder class="text-primary" />
									{:else}
										<File class="text-base-content/60" />
									{/if}
								</div>
							</td>
							<td>
								<a href="#" class="hover:underline font-mono">{item.path}</a>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<div class="alert alert-info mt-4">
			<span>No files found in this tree.</span>
		</div>
	{/if}
</div>