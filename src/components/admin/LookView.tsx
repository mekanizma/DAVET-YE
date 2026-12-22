"use client";

import { useEffect, useState } from "react";
import { adminSend } from "./AdminShell";

type Look = { snow: boolean; stored: boolean };

export default function LookView() {
  const [look, setLook] = useState<Look | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    adminSend<Look>("/api/yonetim/gorunum")
      .then(setLook)
      .catch((e: Error) => setError(e.message));
  }, []);

  async function setSnow(snow: boolean) {
    if (!look || busy) return;
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const d = await adminSend<Look>("/api/yonetim/gorunum", { method: "PUT", body: JSON.stringify({ snow }) });
      setLook(d);
      setInfo(d.snow ? "Kaydedildi. Kar efekti açık." : "Kaydedildi. Kar efekti kapalı.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kaydedilemedi");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="adm-h">
        <div>
          <h1>Görünüm</h1>
          <p>Sitenin genel görünümüyle ilgili açma/kapama ayarları.</p>
        </div>
      </header>

      <section className="adm-card">
        <h2>Kar efekti</h2>
        <p className="muted">
          Açıkken 1 Aralık – 28 Şubat arasında sitenin genel sayfalarında kar yağar; ziyaretçi Destek düğmesinin
          üstündeki kar düğmesiyle kendisi için kapatabilir. Kapalıyken ne kar ne de kar düğmesi görünür.
          Değişiklik sitede en geç bir dakika içinde görünür.
        </p>
        {!look && !error && <p className="muted" role="status">Yükleniyor…</p>}
        {look && (
          <div className="adm-toggles" role="radiogroup" aria-label="Kar efekti">
            {[
              { on: true, title: "Açık", hint: "Sezon içinde kar yağar, kar düğmesi görünür" },
              { on: false, title: "Kapalı", hint: "Sitede kar ve kar düğmesi görünmez" },
            ].map((o) => (
              <label key={o.title} className={`adm-toggle${look.snow === o.on ? " is-on" : ""}`}>
                <input
                  type="radio"
                  name="snow"
                  checked={look.snow === o.on}
                  disabled={busy || !look.stored}
                  onChange={() => void setSnow(o.on)}
                />
                <span>
                  <strong>{o.title}</strong>
                  <small>{o.hint}</small>
                </span>
              </label>
            ))}
          </div>
        )}
        {look && !look.stored && (
          <p className="alert alert--warn" role="status">
            Bu ayarı kaydetmek için veritabanı güncellemesi (snow_enabled sütunu) gerekiyor. Uygulanana kadar kar açık kalır.
          </p>
        )}
        {busy && <p className="muted" role="status">Kaydediliyor…</p>}
        {error && <p className="alert alert--error" role="alert">{error}</p>}
        {info && <p className="alert alert--success" role="status">{info}</p>}
      </section>
    </>
  );
}
