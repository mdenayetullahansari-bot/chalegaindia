
create or replace function public.reconcile_razorpay_payment(
  p_order_id uuid,
  p_user_id uuid,
  p_razorpay_order_id text,
  p_payment_id text,
  p_amount_paise bigint,
  p_currency text,
  p_payment_method text,
  p_payment_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_payment_record public.payment_records%rowtype;
  v_payment_record_exists boolean := false;
  v_amount_rupees numeric(10,2);
begin
  -- Accept only a verified captured INR payment from the server.
  if p_order_id is null
     or p_user_id is null
     or nullif(pg_catalog.btrim(p_razorpay_order_id), '') is null
     or nullif(pg_catalog.btrim(p_payment_id), '') is null
     or p_amount_paise is null
     or p_amount_paise <= 0
     or p_currency is distinct from 'INR'
     or p_payment_status is distinct from 'captured'
  then
    raise exception 'Invalid payment reconciliation input';
  end if;

  if p_amount_paise > 9999999999 then
    raise exception 'Payment amount exceeds supported range';
  end if;

  v_amount_rupees := p_amount_paise::numeric / 100;

  -- Lock the order so concurrent recovery requests serialize.
  select o.*
    into v_order
    from public.orders as o
   where o.id = p_order_id
     and o.user_id = p_user_id
   for update;

  if not found then
    raise exception 'Order not found or not owned by user';
  end if;

  if v_order.payment_method is distinct from 'Razorpay'
     or v_order.razorpay_order_id is distinct from p_razorpay_order_id
  then
    raise exception 'Order payment details do not match';
  end if;

  if v_order.total <= 0
     or v_order.total * 100 <> p_amount_paise
  then
    raise exception 'Payment amount does not match order total';
  end if;

  if v_order.payment_status not in ('pending', 'paid') then
    raise exception 'Order payment status cannot be reconciled';
  end if;

  if v_order.payment_status = 'paid'
     and v_order.razorpay_payment_id is distinct from p_payment_id
  then
    raise exception 'Order is already paid with a different payment';
  end if;

  -- Never reuse a Razorpay payment ID across different orders.
  select pr.*
    into v_payment_record
    from public.payment_records as pr
   where pr.razorpay_payment_id = p_payment_id
   for update;

  v_payment_record_exists := found;

  if v_payment_record_exists then
    if v_payment_record.order_id is distinct from p_order_id
       or v_payment_record.razorpay_order_id is distinct from p_razorpay_order_id
       or v_payment_record.provider is distinct from 'razorpay'
       or v_payment_record.amount is distinct from v_amount_rupees
       or v_payment_record.currency is distinct from p_currency
       or v_payment_record.payment_method is distinct from p_payment_method
       or v_payment_record.status is distinct from 'captured'
    then
      raise exception 'Existing payment record conflicts with verified payment';
    end if;
  end if;

  -- This update preserves existing database triggers.
  -- Any later failure rolls back this update and its trigger effects.
  if v_order.payment_status <> 'paid' then
    update public.orders
       set payment_status = 'paid',
           razorpay_payment_id = p_payment_id,
           updated_at = pg_catalog.now()
     where id = p_order_id;
  end if;

  if not v_payment_record_exists then
    insert into public.payment_records (
      order_id,
      provider,
      razorpay_order_id,
      razorpay_payment_id,
      amount,
      currency,
      payment_method,
      status
    )
    values (
      p_order_id,
      'razorpay',
      p_razorpay_order_id,
      p_payment_id,
      v_amount_rupees,
      p_currency,
      p_payment_method,
            'captured'
    )
    on conflict (razorpay_payment_id) do nothing;

    if not found then
      select pr.*
        into v_payment_record
        from public.payment_records as pr
       where pr.razorpay_payment_id = p_payment_id;

      if not found
         or v_payment_record.order_id is distinct from p_order_id
         or v_payment_record.razorpay_order_id is distinct from p_razorpay_order_id
         or v_payment_record.provider is distinct from 'razorpay'
         or v_payment_record.amount is distinct from v_amount_rupees
         or v_payment_record.currency is distinct from p_currency
         or v_payment_record.payment_method is distinct from p_payment_method
         or v_payment_record.status is distinct from 'captured'
      then
        raise exception 'Concurrent payment record conflicts with verified payment';
      end if;
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'recovered', true,
    'payment_record_saved', true,
    'order_id', v_order.order_id,
    'razorpay_payment_id', p_payment_id
  );
end;
$function$;

revoke all on function public.reconcile_razorpay_payment(
  uuid, uuid, text, text, bigint, text, text, text
) from public, anon, authenticated;

grant execute on function public.reconcile_razorpay_payment(
  uuid, uuid, text, text, bigint, text, text, text
) to service_role;
