<script lang="ts">
	import { modKeyLabel } from '$lib/keyboard';
</script>

<span
	class="hidden items-center gap-0.5 text-xs font-normal text-current opacity-60 sm:inline-flex"
	aria-hidden="true"
>
	<kbd
		class="text-xxs rounded border border-black/25 bg-black/10 px-1 py-0.5 font-sans leading-none"
		>{modKeyLabel()}</kbd
	>
	<kbd
		class="text-xxs rounded border border-black/25 bg-black/10 px-1 py-0.5 font-sans leading-none"
		>↵</kbd
	>
</span>
