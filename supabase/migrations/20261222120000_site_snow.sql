-- Admin switch for the seasonal snowfall on the public site (Yönetim → Görünüm).
-- null or true: snow on (in season); false: no snow and no snow button.
-- Reads and writes go through the existing dv_site_config policies (anyone reads, admins update).
alter table public.dv_site_config add column if not exists snow_enabled boolean;
