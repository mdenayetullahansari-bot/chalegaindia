
-- Step 2H: tighten remaining Data API exposure without relocating PostGIS.
-- Supabase documents that public.spatial_ref_sys is extension-owned metadata and
-- that moving PostGIS out of public is a separate, higher-risk operation.
revoke insert, update, delete on table public.spatial_ref_sys from anon, authenticated;
grant select on table public.spatial_ref_sys to anon, authenticated;

-- ST_EstimatedExtent is a PostGIS SECURITY DEFINER C function. It is not used
-- by the Chalega client API, so do not expose it through PostgREST.
revoke execute on function public.st_estimatedextent(text, text) from public, anon, authenticated;
revoke execute on function public.st_estimatedextent(text, text, text) from public, anon, authenticated;
revoke execute on function public.st_estimatedextent(text, text, text, boolean) from public, anon, authenticated;

-- These delivery/finance calculation helpers are not called by the current
-- client code and do not need to be exposed to signed-in users.
revoke execute on function public.calculate_delivery_partner_earnings(numeric, numeric, numeric, numeric, numeric, numeric) from public, authenticated;
revoke execute on function public.calculate_chalega_settlement(numeric, numeric, numeric, numeric, numeric, boolean, boolean) from public, authenticated;
revoke execute on function public.simulate_delivery_unit_economics(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric) from public, authenticated;
revoke execute on function public.evaluate_delivery_pricing_scenario(text) from public, authenticated;
revoke execute on function public.find_compatible_delivery_jobs(uuid, integer, numeric) from public, authenticated;
revoke execute on function public.find_eligible_delivery_partners(uuid, integer) from public, authenticated;
revoke execute on function public.preview_delivery_batch(uuid[], integer) from public, authenticated;
