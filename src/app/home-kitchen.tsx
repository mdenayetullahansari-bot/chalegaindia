import {getApprovedKitchenItems,getHomeKitchenPricing,HomeKitchenItem,kitchenOrderId}from'@/services/homeKitchenService';
import {supabase}from'@/lib/supabase';
import {useLocalSearchParams,useRouter}from'expo-router';
import React,{useEffect,useState}from'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  QuantityStepper,
  Screen,
  ScreenHeader,
  StatusPill,
  TextField,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

// --- Kitchen load, pricing and order logic (next 5 lines) is unchanged. ---
export default function HomeKitchen(){
 const router=useRouter();const{kitchenId}=useLocalSearchParams<{kitchenId?:string}>();const[k,setK]=useState<any>(null);const[items,setItems]=useState<HomeKitchenItem[]>([]);const[feeRate,setFeeRate]=useState(0);const[completedOrders,setCompletedOrders]=useState(0);const[selected,setSelected]=useState<HomeKitchenItem|null>(null);const[qty,setQty]=useState('1');const[name,setName]=useState('');const[phone,setPhone]=useState('');const[address,setAddress]=useState('');const[area,setArea]=useState('');const[pin,setPin]=useState('');const[saving,setSaving]=useState(false);const[orderError,setOrderError]=useState('');
 useEffect(()=>{(async()=>{if(!kitchenId)return;const[a,b]=await Promise.all([supabase.from('chalega_home_kitchens').select('*').eq('id',kitchenId).eq('status','approved').eq('accepting_orders',true).maybeSingle(),getApprovedKitchenItems(kitchenId)]);if(a.error||!a.data){Alert.alert('Home Kitchen','This kitchen is not available right now.');router.back();return;}setK(a.data);setItems(b);try{const p=await getHomeKitchenPricing(kitchenId);setFeeRate(p.feeRate);setCompletedOrders(p.completedOrders)}catch{setFeeRate(0);setCompletedOrders(0)}})()},[kitchenId]);
 const n=Math.max(1,Math.min(50,Number.parseInt(qty,10)||1));const subtotal=selected?Number(selected.price)*n:0;const platformFee=Math.round(subtotal*feeRate)/100;const delivery=subtotal>=499?0:subtotal>=299?29:49;const customerTotal=subtotal+platformFee+delivery;
 const order=async()=>{if(!selected)return;setOrderError('');if(!name.trim()||!phone.trim()||!address.trim()){setOrderError('Name, phone and full delivery address are required.');return;}if(phone.replace(/\D/g,'').length!==10){setOrderError('Please enter a valid 10-digit mobile number.');return;}if(pin.trim()&&pin.trim().length!==6){setOrderError('Please enter a valid 6-digit PIN code.');return;}setSaving(true);try{const{data:{session}}=await supabase.auth.getSession();if(!session){throw new Error('Your Chalega session has expired. Please sign in again before placing this order.');}const publicOrderId=kitchenOrderId();const{data,error}=await supabase.rpc('create_chalega_home_kitchen_order',{p_order_id:publicOrderId,p_item_id:selected.id,p_quantity:n,p_customer_name:name.trim(),p_customer_phone:phone.trim(),p_delivery_address:address.trim(),p_delivery_area:area.trim(),p_delivery_pin:pin.trim()||null});if(error){console.error('Home Kitchen order RPC error:',error);throw new Error(error.message||'The Home Kitchen order could not be created.');}if(!data||!Array.isArray(data)||!data[0]?.order_id){console.error('Home Kitchen order RPC returned unexpected data:',data);throw new Error('The server did not return a valid order confirmation. No order was confirmed.');}const o=data[0];setSelected(null);router.replace({pathname:'/order-confirmed',params:{orderId:o.order_id,name:name.trim(),total:String(o.total)}})}catch(e:any){const message=e?.message||'Please try again.';console.error('Home Kitchen checkout failed:',e);setOrderError(message);}finally{setSaving(false)}};

  /* ---------------------------------------------------------------- */
  /* UI — presentation only.                                          */
  /* ---------------------------------------------------------------- */

  const rupees = (v: number) => `₹${v.toLocaleString('en-IN')}`;

  if (!kitchenId) {
    return (
      <Screen edges={['top', 'bottom']} header={<ScreenHeader title="Home Kitchen" fallbackHref="/home-kitchens" />}>
        <Card>
          <EmptyState
            icon="restaurant-outline"
            title="No kitchen selected"
            message="Choose a kitchen from Home Kitchens to see its menu."
            actionLabel="Browse Home Kitchens"
            onAction={() => router.replace('/home-kitchens')}
          />
        </Card>
      </Screen>
    );
  }

  if (!k) {
    return (
      <Screen edges={['top', 'bottom']} header={<ScreenHeader title="Home Kitchen" fallbackHref="/home-kitchens" />} scroll={false}>
        <LoadingState label="Loading kitchen…" />
      </Screen>
    );
  }

  /* ---------------- Order form ---------------- */
  if (selected) {
    const maxQty = Math.max(1, Math.min(50, Number(selected.quantity_available) || 50));
    return (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen
          edges={['top', 'bottom']}
          header={<ScreenHeader title="Your order" subtitle={k.kitchen_name} onBack={() => setSelected(null)} />}
          footer={
            <View style={styles.footerBar}>
              <View style={styles.flex}>
                <AppText variant="caption" tone="muted">
                  You pay on delivery
                </AppText>
                <AppText variant="heading" style={styles.tabular}>
                  {rupees(customerTotal)}
                </AppText>
              </View>
              <Button
                label={saving ? 'Placing…' : 'Place order'}
                icon="checkmark"
                loading={saving}
                disabled={saving}
                onPress={order}
              />
            </View>
          }
        >
          <Card>
            <View style={styles.row}>
              <View style={styles.art}>
                <AppText style={styles.emoji}>{selected.emoji}</AppText>
              </View>
              <View style={styles.flex}>
                <AppText variant="subheading">{selected.title}</AppText>
                <AppText variant="caption" tone="muted">
                  {rupees(Number(selected.price))} / {selected.unit}
                </AppText>
              </View>
            </View>
            <View style={styles.qtyRow}>
              <AppText variant="bodyStrong" style={styles.flex}>
                Quantity
              </AppText>
              <QuantityStepper
                value={n}
                min={1}
                disabled={saving}
                onDecrement={() => setQty(String(Math.max(1, n - 1)))}
                onIncrement={() => setQty(String(Math.min(maxQty, n + 1)))}
                label={selected.title}
              />
            </View>
          </Card>

          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            Delivery details
          </AppText>
          <Card>
            <TextField label="Full name" value={name} onChangeText={setName} placeholder="Your full name" autoComplete="name" editable={!saving} />
            <TextField label="Mobile number" value={phone} onChangeText={setPhone} placeholder="10-digit mobile number" keyboardType="phone-pad" autoComplete="tel" editable={!saving} />
            <TextField label="Delivery address" value={address} onChangeText={setAddress} placeholder="House / flat / street" multiline editable={!saving} />
            <View style={styles.twoCol}>
              <View style={styles.flex}>
                <TextField label="Area / locality" value={area} onChangeText={setArea} placeholder="Area" editable={!saving} />
              </View>
              <View style={styles.pinCol}>
                <TextField label="PIN (optional)" value={pin} onChangeText={setPin} placeholder="6 digits" keyboardType="number-pad" maxLength={6} editable={!saving} />
              </View>
            </View>
          </Card>

          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            Price breakdown
          </AppText>
          <Card>
            <PriceRow label="Food price" value={rupees(subtotal)} />
            <PriceRow label={`Chalega marketplace fee (${feeRate}%)`} value={rupees(platformFee)} />
            <PriceRow label="Delivery" value={rupees(delivery)} />
            <View style={styles.divider} />
            <PriceRow label="You pay" value={rupees(customerTotal)} strong />
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {feeRate === 0
                ? 'Launch benefit: 0% Chalega fee for this kitchen’s first 30 completed orders.'
                : feeRate === 5
                  ? 'Growth tier: 5% Chalega fee until this kitchen completes 100 orders.'
                  : 'Standard tier: 8% Chalega community marketplace fee.'}{' '}
              The kitchen keeps its full food price of {rupees(subtotal)}.
            </AppText>
            <AppText variant="caption" tone="subtle" style={styles.mt4}>
              The final amount is confirmed by our server when your order is created.
            </AppText>
          </Card>

          {orderError ? (
            <View style={styles.mt16}>
              <ErrorState
                compact
                title="Order not placed"
                message={`${orderError} Your order was not confirmed.`}
              />
            </View>
          ) : null}
        </Screen>
      </KeyboardAvoidingView>
    );
  }

  /* ---------------- Menu ---------------- */
  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={k.kitchen_name} subtitle="Home Kitchen" fallbackHref="/home-kitchens" />}>
      <Card variant="hero" style={styles.hero}>
        <AppText variant="title" tone="onDark">
          {k.kitchen_name}
        </AppText>
        <AppText variant="caption" tone="onDarkMuted" style={styles.mt4}>
          {k.locality || 'Kolkata'} · {k.cuisine_types?.join(' · ') || 'Home food'}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          {k.bio || 'Fresh home-cooked food for the community.'}
        </AppText>
        <View style={styles.badges}>
          <Badge icon="checkmark-circle" label="Verified" />
          {k.women_led ? <Badge icon="woman" label="Women-led" /> : null}
          <Badge icon="shield-checkmark" label={`FSSAI ${String(k.fssai_status).replace(/_/g, ' ')}`} />
        </View>
      </Card>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        Today’s menu
      </AppText>

      {items.length === 0 ? (
        <Card>
          <EmptyState icon="time-outline" title="The menu is being prepared" message="Please check again later." />
        </Card>
      ) : (
        <View style={styles.list}>
          {items.map((i) => (
            <Card key={i.id}>
              <View style={styles.row}>
                <View style={styles.art}>
                  <AppText style={styles.emoji}>{i.emoji}</AppText>
                </View>
                <View style={styles.flex}>
                  <AppText variant="overline" tone="muted">
                    {i.category}
                  </AppText>
                  <AppText variant="subheading">{i.title}</AppText>
                  {i.description ? (
                    <AppText variant="caption" tone="muted" numberOfLines={2}>
                      {i.description}
                    </AppText>
                  ) : null}
                </View>
              </View>
              <View style={styles.itemFoot}>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" tone="primary" style={styles.tabular}>
                    {rupees(Number(i.price))}
                    <AppText variant="caption" tone="muted"> / {i.unit}</AppText>
                  </AppText>
                  <View style={styles.mt4}>
                    <StatusPill
                      label={`${i.order_mode === 'preorder' ? 'Pre-order' : 'Made today'} · ${i.quantity_available} left`}
                      tone={i.order_mode === 'preorder' ? 'info' : 'points'}
                    />
                  </View>
                </View>
                <Button
                  label="Order"
                  size="sm"
                  icon="arrow-forward"
                  iconPosition="right"
                  onPress={() => {
                    setSelected(i);
                    setQty('1');
                  }}
                />
              </View>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

function Badge({ icon, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string }) {
  return (
    <View style={styles.badge}>
      <Ionicons name={icon} size={13} color={palette.limeBright} />
      <AppText variant="caption" tone="onDark" style={styles.bold}>
        {label}
      </AppText>
    </View>
  );
}

function PriceRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.priceRow}>
      <AppText variant={strong ? 'subheading' : 'body'} tone={strong ? 'default' : 'muted'} style={styles.flex}>
        {label}
      </AppText>
      <AppText variant={strong ? 'heading' : 'bodyStrong'} style={styles.tabular}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  hero: { padding: space.xl, borderRadius: radius.xl },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.lg },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: palette.midnight2,
  },
  section: { marginTop: space.xxl, marginBottom: space.md },
  list: { gap: space.md },
  art: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.pointsSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 28, lineHeight: 34 },
  itemFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  twoCol: { flexDirection: 'row', gap: space.md },
  pinCol: { width: 130 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space.sm },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.gutter,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
