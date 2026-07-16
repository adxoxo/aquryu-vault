import { redirect } from '@sveltejs/kit';
import { supabase } from '$lib/supabase';
import type { PageLoad } from './$types';

export const load: PageLoad = async () => {
	const { data } = await supabase.auth.getSession();
	if (data.session) redirect(307, '/');
	return {};
};
