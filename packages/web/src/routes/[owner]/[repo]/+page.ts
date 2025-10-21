import type { PageLoad } from './$types';
import { error } from '@sveltejs/kit';
import { client } from '$lib/client';

export const load: PageLoad = async ({ params }) => {

	const res = await client.api.repos[':owner'][':repo'].commits.$get({
		param: params,
	});

	if (!res.ok) {
		const errorData = await res.json();
		const message =
			typeof errorData === 'object' && errorData && 'error' in errorData
				? String(errorData.error)
				: 'Unknown error';
		throw error(res.status, `Failed to load commits: ${message}`);
	}

	const data = await res.json();

	if ('commits' in data) {
		return {
			commits: data.commits,
			owner: params.owner,
			repo: params.repo,
		};
	}

	throw error(500, 'Invalid data structure received from server');
};