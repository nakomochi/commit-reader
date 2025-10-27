import type { PageLoad } from './$types';
import { error } from '@sveltejs/kit';
import { client } from '$lib/client';

export const load: PageLoad = async ({ params, fetch }) => {

	const res = await client.api.repos[':owner'][':repo'].trees[':commitId'].$get({
		param: {
			owner: params.owner,
			repo: params.repo,
			commitId: params.commitId,
		},
	}, {
		fetch: fetch
	});

	if (!res.ok) {
		const errorData = await res.json();
		const message =
			typeof errorData === 'object' && errorData && 'error' in errorData
				? String(errorData.error)
				: 'Unknown error';
		throw error(res.status, `Failed to load file tree: ${message}`);
	}

	const data = await res.json();

	if ('tree' in data) {
		return {
			tree: data.tree,
			truncated: data.truncated,
			owner: params.owner,
			repo: params.repo,
			commitId: params.commitId,
		};
	}

	throw error(500, 'Invalid data structure received from server');
};