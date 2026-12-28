-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Creates a PRIVATE storage bucket and lets each logged-in user read and write
-- only their own folder (the folder name is their user id).

insert into storage.buckets (id, name, public)
values ('pos-data', 'pos-data', false)
on conflict (id) do nothing;

create policy "pos-data: read own folder"
on storage.objects for select to authenticated
using (bucket_id = 'pos-data' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "pos-data: upload to own folder"
on storage.objects for insert to authenticated
with check (bucket_id = 'pos-data' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "pos-data: update own folder"
on storage.objects for update to authenticated
using (bucket_id = 'pos-data' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'pos-data' and (storage.foldername(name))[1] = auth.uid()::text);
