import config from './config.json'

// config.json bevat alleen openbare gegevens. De publishable key mag in de code staan;
// een secret- of service_role-sleutel mag daar NOOIT komen.
// De omgevingsvariabelen zijn alleen voor de schermtests.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? config.supabaseUrl
export const SUPABASE_PUBLISHABLE_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? config.supabasePublishableKey
export const isConfigured = SUPABASE_URL !== '' && SUPABASE_PUBLISHABLE_KEY !== ''
