"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { useAdminQuery } from "./AdminShell";
import { foldTr, formatTL } from "@/lib/format";
import type { AdminUser } from "@/lib/adminUsers";

type FilterId = "" | "siparis" | "odeme" | "dogrulanmamis" | "yonetici";

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "", label: "Tümü" },
  { id: "siparis", label: "Sipariş verenler" },
  { id: "odeme", label: "Ödeme yapanlar" },
  { id: "dogrulanmamis", label: "E-postası doğrulanmamış" },
  { id: "yonetici", label: "Yöneticiler" },
];

const PAGE = 60;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const PROVIDER_LABEL: Record<string, string> = {
  email: "E-posta",
  google: "Google",
  apple: "Apple",
  facebook: "Facebook",
  phone: "Telefon",
};

function when(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" });
}

function matches(user: AdminUser, filter: FilterId): boolean {
  switch (filter) {
    case "siparis":
      return user.orders > 0;
    case "odeme":
      return user.paidOrders > 0;
    case "dogrulanmamis":
      return !user.confirmed;
    case "yonetici":
      return user.role === "admin";
    default:
      return true;
  }
}

export default function UsersView() {
  const query = useAdminQuery<{ users: AdminUser[] }>("/api/yonetim/kullanicilar");
  const users = query.data?.users ?? null;
  const [filter, setFilter] = useState<FilterId>("");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const term = useDeferredValue(foldTr(q.trim()));

  const stats = useMemo(() => {
    if (!users) return null;
    const since = Date.now() - WEEK_MS;
    return {
      total: users.length,
      week: users.filter((u) => Date.parse(u.createdAt) >= since).length,
      buyers: users.filter((u) => u.paidOrders > 0).length,
      unconfirmed: users.filter((u) => !u.confirmed).length,
    };
  }, [users]);

  const list = useMemo(() => {
    if (!users) return null;
    return users.filter((u) => {
      if (!matches(u, filter)) return false;
      if (!term) return true;
      return foldTr(`${u.name} ${u.email} ${u.phone}`).includes(term);
    });
  }, [users, filter, term]);

  return (
    <>
      <header className="adm-h">
        <div>
          <h1>Kullanıcılar</h1>
          <p>Siteye kayıt olan hesaplar, giriş bilgileri ve sipariş özetleriyle burada listelenir.</p>
        </div>
      </header>

      {stats && (
        <div className="adm-stats adm-stats--4">
          <div className="adm-stat">
            <span>Toplam hesap</span>
            <strong>{stats.total}</strong>
          </div>
          <div className="adm-stat">
            <span>Son 7 günde</span>
            <strong>{stats.week}</strong>
          </div>
          <div className="adm-stat adm-stat--ok">
            <span>Ödeme yapan</span>
            <strong>{stats.buyers}</strong>
          </div>
          <div className={`adm-stat${stats.unconfirmed ? " adm-stat--alert" : ""}`}>
            <span>Doğrulanmamış</span>
            <strong>{stats.unconfirmed}</strong>
          </div>
        </div>
      )}

      <div className="adm-filters" role="tablist" aria-label="Kullanıcı süzgeci">
        {FILTERS.map((f) => (
          <button
            key={f.id || "all"}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            className={`adm-chip${filter === f.id ? " is-on" : ""}`}
            onClick={() => {
              setFilter(f.id);
              setShown(PAGE);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <input
        className="adm-search"
        type="search"
        placeholder="Ad, e-posta veya telefon"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setShown(PAGE);
        }}
        aria-label="Kullanıcı ara"
      />

      {query.error && <p className="alert alert--error" role="alert">{query.error}</p>}

      {list === null ? (
        query.error ? null : <p role="status">Yükleniyor…</p>
      ) : list.length === 0 ? (
        <p className="muted">Bu süzgeçte kullanıcı yok.</p>
      ) : (
        <>
          <p className="muted" role="status" style={{ margin: "0 0 10px", fontSize: "0.85rem" }}>
            {list.length} hesap{list.length > shown ? `, ilk ${shown} tanesi gösteriliyor` : ""}
          </p>
          <div className="ord-list">
            {list.slice(0, shown).map((u) => (
              <article key={u.id} className="ord usr">
                <div>
                  <div className="ord__top">
                    <strong className="usr__name">{u.name || u.email || "İsimsiz hesap"}</strong>
                    <span className="usr__pills">
                      {u.role === "admin" && <span className="pill pill--bildirildi">Yönetici</span>}
                      {u.banned && <span className="pill pill--reddedildi">Engelli</span>}
                      <span className={`pill pill--${u.confirmed ? "onaylandi" : "bekliyor"}`}>
                        {u.confirmed ? "Doğrulandı" : "Doğrulanmadı"}
                      </span>
                    </span>
                  </div>
                  <small>
                    {u.email ? <a href={`mailto:${u.email}`}>{u.email}</a> : "E-posta yok"}
                    {u.phone ? ` · ${u.phone}` : ""}
                    {` · ${PROVIDER_LABEL[u.provider] ?? u.provider}`}
                  </small>
                  <dl className="usr__meta">
                    <div>
                      <dt>Kayıt</dt>
                      <dd className="num">{when(u.createdAt)}</dd>
                    </div>
                    <div>
                      <dt>Son giriş</dt>
                      <dd className="num">{when(u.lastSignInAt)}</dd>
                    </div>
                    <div>
                      <dt>Sipariş</dt>
                      <dd className="num">
                        {u.orders}
                        {u.paidOrders ? ` (${u.paidOrders} ödendi)` : ""}
                      </dd>
                    </div>
                    <div>
                      <dt>Ödenen tutar</dt>
                      <dd className="num">{formatTL(u.paidTotal)}</dd>
                    </div>
                  </dl>
                  {u.orders > 0 && u.email ? (
                    <div className="ord__bot" style={{ marginTop: 10 }}>
                      <small>Son sipariş: {when(u.lastOrderAt)}</small>
                      <Link className="btn btn--outline btn--sm" href={`/yonetim/siparisler?q=${encodeURIComponent(u.email)}`}>
                        Siparişleri
                      </Link>
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
          {list.length > shown && (
            <div style={{ display: "flex", justifyContent: "center", marginTop: 14 }}>
              <button type="button" className="btn btn--outline btn--sm" onClick={() => setShown((n) => n + PAGE)}>
                Daha fazla göster
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
