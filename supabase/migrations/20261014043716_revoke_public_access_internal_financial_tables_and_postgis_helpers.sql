-- Remove exposed direct access to internal financial and delivery-planning tables.
-- Keep service_role and database-owner privileges unchanged.
REVOKE ALL PRIVILEGES ON TABLE
  public.chalega_financial_settlements,
  public.chalega_delivery_economics_scenarios,
  public.chalega_delivery_pricing_scenarios
FROM anon, authenticated;

-- Restore the intended restriction on PostGIS metadata helper RPCs.
-- Keep service_role execution intact.
REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text, boolean) FROM PUBLIC, anon, authenticated;
