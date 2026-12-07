import { createClient } from '@supabase/supabase-js';            // 1

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;            // 2
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = createClient(supabaseUrl, supabaseKey);   // 3