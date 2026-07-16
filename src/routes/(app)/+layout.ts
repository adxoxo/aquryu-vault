import { redirect } from '@sveltejs/kit';
import { supabase } from '$lib/supabase';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async () => {
	const { data } = await supabase.auth.getSession();
	if (!data.session) redirect(307, '/login');
	return { session: data.session };
};
