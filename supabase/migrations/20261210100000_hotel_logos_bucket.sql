-- Hotel logos for guest mail: a public picture folder.
-- The hotel's logo (set by the provider in the console) is kept inside the hotel's own cloud data as an embedded image, which mail apps
-- do not show. The mail functions copy it once into this folder (service role only) and put its web address in the mail header.
-- Public read is needed so the guest's mail app can load the picture; nothing but logos is kept here and only the server writes to it.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('hotel-logos', 'hotel-logos', true, 524288, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update
      set public = true, file_size_limit = 524288, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];
  end if;
end $$;
