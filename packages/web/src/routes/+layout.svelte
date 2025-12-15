<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import { onMount } from 'svelte';
	import { client } from '$lib/client';
	import { LogIn, LogOut } from '@lucide/svelte';

	let { children } = $props();

	let user = $state<{ authenticated: boolean; username?: string } | null>(null);
	let loading = $state(true);

	async function checkAuth() {
		try {
			const res = await client.auth.user.$get();
			if (res.ok) {
				const data = await res.json();
				user = data;
			} else {
				user = { authenticated: false };
			}
		} catch (e) {
			user = { authenticated: false };
		} finally {
			loading = false;
		}
	}

	async function login() {
		try {
			const res = await client.auth.github.$get();
			if (res.ok) {
				const data = await res.json();
				if ('authUrl' in data) {
					window.location.href = data.authUrl;
				}
			}
		} catch (e) {
			console.error('Login failed:', e);
		}
	}

	async function logout() {
		try {
			window.location.href = 'http://localhost:8787/auth/logout';
		} catch (e) {
			console.error('Logout failed:', e);
		}
	}

	onMount(() => {
		checkAuth();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="min-h-screen flex flex-col">
	<header class="navbar bg-base-200 shadow-lg">
		<div class="flex-1">
			<a href="/" class="btn btn-ghost text-xl">Commit Reader</a>
		</div>
		<div class="flex-none">
			{#if loading}
				<span class="loading loading-spinner loading-sm"></span>
			{:else if user?.authenticated}
				<div class="flex items-center gap-2">
					<span class="text-sm">Hello, {user.username}!</span>
					<button onclick={logout} class="btn btn-sm btn-ghost">
						<LogOut size={16} />
						Logout
					</button>
				</div>
			{:else}
				<button onclick={login} class="btn btn-sm btn-primary">
					<LogIn size={16} />
					Login with GitHub
				</button>
			{/if}
		</div>
	</header>

	<main class="flex-1">
		{@render children?.()}
	</main>
</div>
