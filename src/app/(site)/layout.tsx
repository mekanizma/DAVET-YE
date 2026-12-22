import CookieBanner from "@/components/CookieBanner";
import JsonLd from "@/components/JsonLd";
import SiteFooter from "@/components/SiteFooter";
import SiteFrame from "@/components/SiteFrame";
import SiteHeader, { type HeaderAccount } from "@/components/SiteHeader";
import SiteSnow from "@/components/SiteSnow";
import { getLocale } from "@/i18n/server";
import { siteGraph } from "@/lib/seo";
import { getSiteLook } from "@/lib/store";
import { supabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServer } from "@/lib/supabase/server";

async function headerAccount(): Promise<HeaderAccount> {
  if (!supabaseConfigured()) return null;
  try {
    const supabase = await createSupabaseServer();
    // The header only shows a name, so the session JWT is verified locally (getClaims and the cached
    // signing keys) instead of asking Supabase Auth on every page view.
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub) return null;
    const meta = claims.user_metadata as Record<string, unknown> | undefined;
    const raw = meta?.full_name;
    return { name: typeof raw === "string" ? raw.trim() : "" };
  } catch {
    return null;
  }
}

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [account, locale, look] = await Promise.all([headerAccount(), getLocale(), getSiteLook()]);
  return (
    <SiteFrame
      header={<SiteHeader account={account} />}
      footer={<SiteFooter />}
      banner={<CookieBanner />}
    >
      <JsonLd data={siteGraph(locale)} />
      <SiteSnow enabled={look.snow} />
      {children}
    </SiteFrame>
  );
}
