// Project settings. Fill these in before launch.
export const APP_NAME = "Selah";
/** Where "Support this project" goes (GitHub Sponsors, Open Collective, ...). Empty hides the button. */
export const DONATE_URL = "";
/** Public source code link, once the repository is public. Empty hides it. */
export const SOURCE_URL = "";

/**
 * Accounts (Supabase). Both values are public by design: the publishable key only allows what the
 * database's row-level security rules allow. They can also come from the build environment
 * (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY). Empty means accounts are off and AI stays locked.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || "";
export const SUPABASE_PUBLISHABLE_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
