import {addHomeKitchenItem,getMyHomeKitchen,getMyHomeKitchenItems,getMyHomeKitchenOrders,updateMyHomeKitchenOrderStatus,submitMyHomeKitchenCompliance,setMyHomeKitchenAcceptingOrders,setMyHomeKitchenItemInventory,getMyHomeKitchenDashboard,HomeKitchen,HomeKitchenItem,saveHomeKitchen}from'@/services/homeKitchenService';
import {useRouter}from'expo-router';
import React,{useCallback,useEffect,useState}from'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  LoadingState,
  QuantityStepper,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  colors,
  radius,
  space,
} from '@/ui';
import type { Tone } from '@/ui';

// --- Seller logic below (CUISINES → add) is unchanged. ---
const CUISINES=['Bengali','North Indian','Mughlai','Punjabi','South Indian','Healthy','Vegetarian','Baking','Snacks'];
export default function HomeKitchenSell(){
 const router=useRouter();const[k,setK]=useState<HomeKitchen|null>(null);const[items,setItems]=useState<HomeKitchenItem[]>([]);const[orders,setOrders]=useState<any[]>([]);const[loading,setLoading]=useState(true);const[saving,setSaving]=useState(false);const[dash,setDash]=useState<any>(null);
 const[kitchenName,setKitchenName]=useState('');const[displayName,setDisplayName]=useState('');const[locality,setLocality]=useState('');const[bio,setBio]=useState('');const[fssai,setFssai]=useState('');const[women,setWomen]=useState(false);const[cuisines,setCuisines]=useState<string[]>([]);
 const[title,setTitle]=useState('');const[desc,setDesc]=useState('');const[price,setPrice]=useState('');const[qty,setQty]=useState('');const[emoji,setEmoji]=useState('🍛');const[unit,setUnit]=useState('plate');const[fssaiRef,setFssaiRef]=useState('');const[fssaiDate,setFssaiDate]=useState('');const[hygieneNotes,setHygieneNotes]=useState('');
 const load=useCallback(async()=>{setLoading(true);try{const x=await getMyHomeKitchen();setK(x);if(x){setKitchenName(x.kitchen_name);setDisplayName(x.display_name);setLocality(x.locality||'');setBio(x.bio||'');setFssai(x.fssai_number||'');setFssaiRef(x.fssai_document_ref||'');setFssaiDate(x.fssai_valid_until||'');setHygieneNotes(x.hygiene_notes||'');setWomen(x.women_led);setCuisines(x.cuisine_types||[]);setItems(await getMyHomeKitchenItems(x.id));setOrders(await getMyHomeKitchenOrders(x.id));setDash(await getMyHomeKitchenDashboard())}}catch(e){console.log(e)}finally{setLoading(false)}},[]);
 useEffect(()=>{load()},[load]);
 const save=async()=>{if(!kitchenName.trim()||!displayName.trim()||!locality.trim()||cuisines.length===0){Alert.alert('Complete your kitchen','Kitchen name, your name, locality and at least one cuisine are required.');return;}setSaving(true);try{await saveHomeKitchen({kitchen_name:kitchenName.trim(),display_name:displayName.trim(),locality:locality.trim(),bio:bio.trim(),fssai_number:fssai.trim(),fssai_status:fssai.trim()?'pending':'unverified',women_led:women,cuisine_types:cuisines});Alert.alert('Application submitted','Your Home Kitchen is now pending CHALEGA review.');await load()}catch(e:any){Alert.alert('Could not save',e?.message||'Please try again.')}finally{setSaving(false)}};
 const submitCompliance=async()=>{if(!fssai.trim()){Alert.alert('FSSAI required','Enter your FSSAI registration/licence number before submitting.');return;}setSaving(true);try{await submitMyHomeKitchenCompliance({fssaiNumber:fssai.trim(),documentRef:fssaiRef.trim(),validUntil:fssaiDate.trim()||undefined,hygieneNotes:hygieneNotes.trim()||undefined});Alert.alert('Compliance submitted','Your FSSAI and hygiene information is now pending CHALEGA review.');await load()}catch(e:any){Alert.alert('Could not submit compliance',e?.message||'Please try again.')}finally{setSaving(false)}};
 const toggleOrders=async()=>{setSaving(true);try{await setMyHomeKitchenAcceptingOrders(!k?.accepting_orders);await load()}catch(e:any){Alert.alert('Cannot change order status',e?.message||'FSSAI, hygiene and an approved item in stock are required.')}finally{setSaving(false)}};
 const setStock=async(item:HomeKitchenItem,next:number)=>{if(!Number.isInteger(next)||next<0||next>10000)return;setSaving(true);try{await setMyHomeKitchenItemInventory(item.id,next);await load()}catch(e:any){Alert.alert('Could not update stock',e?.message||'Please try again.')}finally{setSaving(false)}};
 const add=async()=>{const p=Number(price),q=Number(qty);if(!k||!title.trim()||!Number.isFinite(p)||p<=0||!Number.isInteger(q)||q<1){Alert.alert('Complete the menu item','Add a name, valid price and whole-number quantity.');return;}setSaving(true);try{await addHomeKitchenItem(k.id,{title,description:desc,emoji,price:p,quantity_available:q,unit});setTitle('');setDesc('');setPrice('');setQty('');Alert.alert('Menu submitted','This item is pending review. It will go live after approval.');await load()}catch(e:any){Alert.alert('Could not add item',e?.message||'Please try again.')}finally{setSaving(false)}};

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Order status calls are the same as before. */
  /* ---------------------------------------------------------------- */

  const header = <ScreenHeader title="Your Home Kitchen" subtitle="Seller dashboard" fallbackHref="/home-kitchens" />;
  const rupees = (v: unknown) => `₹${Number(v ?? 0).toLocaleString('en-IN')}`;
  const tone = (s: string): Tone =>
    s === 'approved' || s === 'verified' ? 'success' : s === 'rejected' ? 'danger' : s === 'pending' ? 'warning' : 'neutral';

  const advance = async (orderId: string, next: 'accepted' | 'preparing' | 'ready', failTitle: string) => {
    try {
      await updateMyHomeKitchenOrderStatus(orderId, next);
      await load();
    } catch (e: any) {
      Alert.alert(failTitle, e?.message || 'Try again');
    }
  };

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your kitchen…" />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header}>
        <Card variant="muted">
          <View style={styles.row}>
            <Ionicons name="shield-checkmark" size={22} color={colors.success} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              Chalega reviews every kitchen before customers can order. Don’t accept food orders
              without the required legal permissions.
            </AppText>
          </View>
        </Card>

        {!k ? (
          /* ---------------- Apply ---------------- */
          <>
            <SectionHeader title="Tell us about your kitchen" />
            <Card>
              <TextField label="Kitchen name" value={kitchenName} onChangeText={setKitchenName} placeholder="e.g. Ayesha’s Kitchen" />
              <TextField label="Your name" value={displayName} onChangeText={setDisplayName} placeholder="Your full name" />
              <TextField label="Locality" value={locality} onChangeText={setLocality} placeholder="e.g. Entally" />
              <TextField label="Your food story (optional)" value={bio} onChangeText={setBio} placeholder="What do you love cooking?" multiline />
              <AppText variant="caption" style={styles.label}>
                What do you cook?
              </AppText>
              <View style={styles.chips}>
                {CUISINES.map((x) => {
                  const on = cuisines.includes(x);
                  return (
                    <Pressable
                      key={x}
                      onPress={() => setCuisines((v) => (v.includes(x) ? v.filter((y) => y !== x) : [...v, x]))}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      aria-checked={on}
                      style={[styles.chip, on && styles.chipOn]}
                    >
                      <AppText variant="caption" style={[styles.bold, { color: on ? colors.primary : colors.text }]}>
                        {x}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
              <TextField label="FSSAI number (if already registered)" value={fssai} onChangeText={setFssai} placeholder="Registration / licence number" />
              <Pressable
                onPress={() => setWomen((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: women }}
                aria-checked={women}
                style={[styles.toggle, women && styles.chipOn]}
              >
                <Ionicons name={women ? 'checkbox' : 'square-outline'} size={20} color={women ? colors.primary : colors.textMuted} />
                <AppText variant="bodyStrong">Women-led kitchen</AppText>
              </Pressable>
              <Button label={saving ? 'Submitting…' : 'Submit Home Kitchen'} loading={saving} disabled={saving} fullWidth onPress={save} />
            </Card>
          </>
        ) : (
          /* ---------------- Dashboard ---------------- */
          <>
            <Card style={styles.mt16}>
              <AppText variant="title">{k.kitchen_name}</AppText>
              <AppText variant="caption" tone="muted">
                {k.locality || 'Kolkata'}
              </AppText>
              <View style={styles.pills}>
                <StatusPill label={`Kitchen: ${k.status}`} tone={tone(k.status)} />
                <StatusPill label={`FSSAI: ${k.fssai_status}`} tone={tone(k.fssai_status)} />
                <StatusPill label={`Hygiene: ${k.hygiene_status}`} tone={tone(k.hygiene_status)} />
              </View>
              <View style={[styles.row, styles.mt16]}>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{k.accepting_orders ? 'Open for orders' : 'Not taking orders'}</AppText>
                  <AppText variant="caption" tone="muted">
                    Needs FSSAI, hygiene approval and an approved item in stock.
                  </AppText>
                </View>
                <Button
                  label={k.accepting_orders ? 'Pause' : 'Open'}
                  size="sm"
                  variant={k.accepting_orders ? 'secondary' : 'primary'}
                  disabled={saving}
                  onPress={toggleOrders}
                />
              </View>
            </Card>

            {/* Business */}
            <SectionHeader title="Your business" />
            <View style={styles.grid}>
              <Metric label="Completed orders" value={String(dash?.completed_orders ?? 0)} />
              <Metric label="Active orders" value={String(dash?.active_orders ?? 0)} />
              <Metric label="Food revenue" value={rupees(dash?.food_revenue)} />
              <Metric label="Est. earnings" value={rupees(dash?.estimated_completed_earnings)} />
            </View>
            <AppText variant="caption" tone="subtle" style={styles.mt8}>
              You keep your listed food price. Chalega adds a marketplace fee to the customer’s bill:
              0% for your first 30 completed orders, 5% for orders 31–100, then 8%. No joining or
              monthly fee.
            </AppText>

            {/* Orders */}
            <SectionHeader title="Customer orders" />
            {orders.length === 0 ? (
              <Card>
                <EmptyState icon="receipt-outline" title="No customer orders yet" message="New orders will appear here." />
              </Card>
            ) : (
              <View style={styles.list}>
                {orders.map((o) => (
                  <Card key={o.order_id}>
                    <View style={styles.head}>
                      <View style={styles.flex}>
                        <AppText variant="bodyStrong" selectable numberOfLines={1}>
                          {o.order_id}
                        </AppText>
                        <AppText variant="caption" tone="muted">
                          {o.customer_name} · {o.delivery_area || 'Kolkata'} · {o.quantity} ×
                        </AppText>
                      </View>
                      <StatusPill label={String(o.status).replace(/_/g, ' ')} tone={o.status === 'pending' ? 'warning' : 'primary'} />
                    </View>
                    <View style={styles.money}>
                      <AppText variant="caption" tone="muted">
                        You earn <AppText variant="caption" style={styles.bold}>{rupees(o.kitchen_earnings ?? o.food_total)}</AppText>
                        {'  ·  '}Customer pays {rupees(o.total)}
                      </AppText>
                      <AppText variant="caption" tone="subtle">
                        Chalega fee {rupees(o.platform_fee)} · Delivery {rupees(o.delivery_fee)}
                      </AppText>
                    </View>
                    {o.status === 'pending' ? (
                      <Button label="Accept order" size="sm" icon="checkmark" onPress={() => advance(o.order_id, 'accepted', 'Could not accept')} style={styles.mt12} />
                    ) : o.status === 'accepted' ? (
                      <Button label="Start preparing" size="sm" icon="flame" onPress={() => advance(o.order_id, 'preparing', 'Could not update')} style={styles.mt12} />
                    ) : o.status === 'preparing' ? (
                      <Button label="Mark ready" size="sm" icon="bag-check" onPress={() => advance(o.order_id, 'ready', 'Could not update')} style={styles.mt12} />
                    ) : null}
                  </Card>
                ))}
              </View>
            )}

            {/* Menu */}
            <SectionHeader title="Your menu" />
            {items.length === 0 ? (
              <Card>
                <EmptyState icon="restaurant-outline" title="No menu items yet" message="Add your first dish below." />
              </Card>
            ) : (
              <Card padded={false}>
                {items.map((i, idx) => (
                  <View key={i.id} style={[styles.menuRow, idx > 0 && styles.divider]}>
                    <AppText style={styles.emoji}>{i.emoji}</AppText>
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {i.title}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {rupees(i.price)} / {i.unit}
                      </AppText>
                      <View style={styles.mt4}>
                        <StatusPill label={i.status.replace(/_/g, ' ')} tone={tone(i.status)} />
                      </View>
                    </View>
                    <QuantityStepper
                      size="sm"
                      value={i.quantity_available}
                      min={0}
                      disabled={saving}
                      onDecrement={() => setStock(i, Math.max(0, i.quantity_available - 1))}
                      onIncrement={() => setStock(i, i.quantity_available + 1)}
                      label={`${i.title} portions`}
                    />
                  </View>
                ))}
              </Card>
            )}

            <SectionHeader title="Add a dish" />
            <Card>
              <TextField label="Dish name" value={title} onChangeText={setTitle} placeholder="e.g. Chicken Kosha" />
              <TextField label="Short description" value={desc} onChangeText={setDesc} placeholder="What makes it special?" />
              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <TextField label="Price (₹)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="180" />
                </View>
                <View style={styles.flex}>
                  <TextField label="Portions" value={qty} onChangeText={setQty} keyboardType="number-pad" placeholder="10" />
                </View>
              </View>
              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <TextField label="Unit" value={unit} onChangeText={setUnit} placeholder="plate / box / kg" />
                </View>
                <View style={styles.emojiCol}>
                  <TextField label="Emoji" value={emoji} onChangeText={setEmoji} placeholder="🍛" />
                </View>
              </View>
              <AppText variant="caption" tone="subtle" style={styles.mb12}>
                New dishes go live after Chalega review.
              </AppText>
              <Button label={saving ? 'Submitting…' : 'Add menu item'} icon="add" loading={saving} disabled={saving} fullWidth onPress={add} />
            </Card>

            {/* Compliance */}
            <SectionHeader title="Food safety & verification" />
            <Card>
              {k.fssai_rejection_reason ? (
                <AppText variant="caption" tone="danger" style={styles.mb12}>
                  FSSAI: {k.fssai_rejection_reason}
                </AppText>
              ) : null}
              {k.hygiene_rejection_reason ? (
                <AppText variant="caption" tone="danger" style={styles.mb12}>
                  Hygiene: {k.hygiene_rejection_reason}
                </AppText>
              ) : null}
              <TextField label="FSSAI registration / licence number" value={fssai} onChangeText={setFssai} placeholder="Number" />
              <TextField label="Certificate / document reference (optional)" value={fssaiRef} onChangeText={setFssaiRef} placeholder="Reference" />
              <TextField label="Validity date (optional)" value={fssaiDate} onChangeText={setFssaiDate} placeholder="YYYY-MM-DD" />
              <TextField label="Hygiene / kitchen notes" value={hygieneNotes} onChangeText={setHygieneNotes} placeholder="How you keep your kitchen safe" multiline />
              <Button label={saving ? 'Submitting…' : 'Submit for review'} variant="secondary" loading={saving} disabled={saving} fullWidth onPress={submitCompliance} />
            </Card>
          </>
        )}

        <Button
          label="Back to Home Kitchens"
          variant="ghost"
          icon="arrow-back"
          fullWidth
          onPress={() => router.push('/home-kitchens')}
          style={styles.mt16}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="metricSm" numberOfLines={1} adjustsFontSizeToFit style={styles.tabular}>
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
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg },
  chip: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: space.lg,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  metric: {
    width: '48%',
    flexGrow: 1,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 2,
  },
  list: { gap: space.md },
  money: {
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    gap: 2,
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  emoji: { fontSize: 26, lineHeight: 32 },
  twoCol: { flexDirection: 'row', gap: space.md },
  emojiCol: { width: 90 },
});
