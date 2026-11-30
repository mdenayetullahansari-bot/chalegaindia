
-- Secure Community Market inventory updates.
-- Restocking must not automatically republish a sold-out listing.

BEGIN;

CREATE OR REPLACE FUNCTION public.set_my_community_listing_inventory(
    p_listing_id uuid,
    p_quantity integer
)
RETURNS public.chalega_grower_listings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_listing public.chalega_grower_listings%ROWTYPE;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Sign in required';
    END IF;

    IF p_listing_id IS NULL THEN
        RAISE EXCEPTION 'Listing ID is required';
    END IF;

    IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 10000 THEN
        RAISE EXCEPTION 'Quantity must be between 1 and 10000';
    END IF;

    SELECT l.*
      INTO v_listing
      FROM public.chalega_grower_listings AS l
     WHERE l.id = p_listing_id
       AND l.user_id = v_user_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Listing not found or not owned by your account';
    END IF;

    IF v_listing.status NOT IN ('approved', 'sold_out', 'paused') THEN
        RAISE EXCEPTION
            'Only approved, sold-out, or paused listings can have inventory changed';
    END IF;

    UPDATE public.chalega_grower_listings AS l
       SET quantity_available = p_quantity,
           updated_at = pg_catalog.now()
     WHERE l.id = p_listing_id
     RETURNING l.* INTO v_listing;

    -- Keep the current status; administrator approval is still required.
    RETURN v_listing;
END;
$function$;

-- Remove broad UPDATE privileges from authenticated clients.
REVOKE UPDATE ON TABLE public.chalega_grower_listings
    FROM authenticated;

-- Also remove any separate column-level UPDATE grants.
DO $block$
DECLARE
    v_column record;
BEGIN
    FOR v_column IN
        SELECT a.attname
          FROM pg_catalog.pg_attribute AS a
         WHERE a.attrelid =
               'public.chalega_grower_listings'::pg_catalog.regclass
           AND a.attnum > 0
           AND NOT a.attisdropped
    LOOP
        EXECUTE pg_catalog.format(
            'REVOKE UPDATE (%I) ON TABLE public.chalega_grower_listings FROM authenticated',
            v_column.attname
        );
    END LOOP;
END;
$block$;

-- Preserve the validated grower Pause / Resume status flow.
GRANT UPDATE (status)
    ON TABLE public.chalega_grower_listings
    TO authenticated;

-- Only signed-in users may call the inventory function.
REVOKE ALL ON FUNCTION
    public.set_my_community_listing_inventory(uuid, integer)
    FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.set_my_community_listing_inventory(uuid, integer)
    TO authenticated;

COMMIT;
