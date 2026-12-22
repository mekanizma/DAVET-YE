"use client";

import { useEffect } from "react";
import { languagesFor } from "@/i18n/product";
import { marketing } from "@/i18n/marketing";
import { useLocale } from "@/i18n/provider";
import { saveDraft, type InvitationDraft } from "@/lib/storage";
import type { Errors } from "./validate";

export default function StepLanguages({ draft, errors }: { draft: InvitationDraft; errors: Errors }) {
  const locale = useLocale();
  const en = locale === "en";
  const copy = marketing(locale);
  const languages = languagesFor(locale);
  const primary = draft.languages[0] || "tr";

  // "Ek Dil" is no longer sold: an invitation is published in one language. Drop extra
  // languages left in an older draft so they are not sent with the order.
  useEffect(() => {
    if (draft.languages.length > 1) saveDraft({ languages: [primary] });
  }, [draft.languages.length, primary]);

  const current = languages.find((l) => l.code === primary) ?? languages[0];
  const included = en ? "Included" : "Dahil";

  return (
    <div className="lang-step">
      <section>
        <h2>{en ? "Main language" : "Ana dil"}</h2>
        <p>
          {primary === "tr"
            ? (en ? `${included}. The invitation is published in this language.` : `${included}. Davetiye bu dilde yayınlanır.`)
            : (en ? `${copy.free}. The invitation is published in this language.` : `${copy.free}. Davetiye bu dilde yayınlanır.`)}
        </p>
        <label className="lang-select">
          <span className="sr-only">{en ? "Main language" : "Ana dil"}</span>
          <select value={primary} onChange={(e) => saveDraft({ languages: [e.target.value] })}>
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.flag} {l.native}{l.code === "tr" ? ` · ${included}` : ""}
              </option>
            ))}
          </select>
          <span className="lang-select__face" aria-hidden="true">{current.flag} {current.native}{current.code === "tr" ? ` · ${included}` : ""}</span>
        </label>
      </section>
      {errors.languages && <p className="field__error" role="alert">{errors.languages}</p>}
    </div>
  );
}
