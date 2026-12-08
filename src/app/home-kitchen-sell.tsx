import {addHomeKitchenItem,getMyHomeKitchen,getMyHomeKitchenItems,getMyHomeKitchenOrders,updateMyHomeKitchenOrderStatus,submitMyHomeKitchenCompliance,setMyHomeKitchenAcceptingOrders,setMyHomeKitchenItemInventory,getMyHomeKitchenDashboard,HomeKitchen,HomeKitchenItem,saveHomeKitchen}from'@/services/homeKitchenService';
import {useRouter}from'expo-router';
import { getStrings, useT } from '@/lib/i18n';
import { orderStatusWord } from '@/lib/i18n/orderWords';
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

/** Alert text, read when the alert shows. */
const al = () => getStrings().kitchenSell.alerts;

// --- Seller logic below (CUISINES → add) is unchanged apart from text. CUISINES are stored values. ---
const CUISINES=['Bengali','North Indian','Mughlai','Punjabi','South Indian','Healthy','Vegetarian','Baking','Snacks'];
export default function HomeKitchenSell(){
 const router=useRouter();const[k,setK]=useState<HomeKitchen|null>(null);const[items,setItems]=useState<HomeKitchenItem[]>([]);const[orders,setOrders]=useState<any[]>([]);const[loading,setLoading]=useState(true);const[saving,setSaving]=useState(false);const[dash,setDash]=useState<any>(null);
 const[kitchenName,setKitchenName]=useState('');const[displayName,setDisplayName]=useState('');const[locality,setLocality]=useState('');const[bio,setBio]=useState('');const[fssai,setFssai]=useState('');const[women,setWomen]=useState(false);const[cuisines,setCuisines]=useState<string[]>([]);
 const[title,setTitle]=useState('');const[desc,setDesc]=useState('');const[price,setPrice]=useState('');const[qty,setQty]=useState('');const[emoji,setEmoji]=useState('🍛');const[unit,setUnit]=useState('plate');const[fssaiRef,setFssaiRef]=useState('');const[fssaiDate,setFssaiDate]=useState('');const[hygieneNotes,setHygieneNotes]=useState('');
 const load=useCallback(async()=>{setLoading(true);try{const x=await getMyHomeKitchen();setK(x);if(x){setKitchenName(x.kitchen_name);setDisplayName(x.display_name);setLocality(x.locality||'');setBio(x.bio||'');setFssai(x.fssai_number||'');setFssaiRef(x.fssai_document_ref||'');setFssaiDate(x.fssai_valid_until||'');setHygieneNotes(x.hygiene_notes||'');setWomen(x.women_led);setCuisines(x.cuisine_types||[]);setItems(await getMyHomeKitchenItems(x.id));setOrders(await getMyHomeKitchenOrders(x.id));setDash(await getMyHomeKitchenDashboard())}}catch(e){console.log(e)}finally{setLoading(false)}},[]);
 useEffect(()=>{load()},[load]);
 const save=async()=>{if(!kitchenName.trim()||!displayName.trim()||!locality.trim()||cuisines.length===0){Alert.alert(al().completeTitle,al().completeBody);return;}setSaving(true);try{await saveHomeKitchen({kitchen_name:kitchenName.trim(),display_name:displayName.trim(),locality:locality.trim(),bio:bio.trim(),fssai_number:fssai.trim(),fssai_status:fssai.trim()?'pending':'unverified',women_led:women,cuisine_types:cuisines});Alert.alert(al().submittedTitle,al().submittedBody);await load()}catch(e:any){Alert.alert(al().saveFailed,e?.message||al().tryAgain)}finally{setSaving(false)}};
 const submitCompliance=async()=>{if(!fssai.trim()){Alert.alert(al().fssaiTitle,al().fssaiBody);return;}setSaving(true);try{await submitMyHomeKitchenCompliance({fssaiNumber:fssai.trim(),documentRef:fssaiRef.trim(),validUntil:fssaiDate.trim()||undefined,hygieneNotes:hygieneNotes.trim()||undefined});Alert.alert(al().complianceTitle,al().complianceBody);await load()}catch(e:any){Alert.alert(al().complianceFailed,e?.message||al().tryAgain)}finally{setSaving(false)}};
 const toggleOrders=async()=>{setSaving(true);try{await setMyHomeKitchenAcceptingOrders(!k?.accepting_orders);await load()}catch(e:any){Alert.alert(al().toggleFailed,e?.message||al().toggleBody)}finally{setSaving(false)}};
 const setStock=async(item:HomeKitchenItem,next:number)=>{if(!Number.isInteger(next)||next<0||next>10000)return;setSaving(true);try{await setMyHomeKitchenItemInventory(item.id,next);await load()}catch(e:any){Alert.alert(al().stockFailed,e?.message||al().tryAgain)}finally{setSaving(false)}};
 const add=async()=>{const p=Number(price),q=Number(qty);if(!k||!title.trim()||!Number.isFinite(p)||p<=0||!Number.isInteger(q)||q<1){Alert.alert(al().itemTitle,al().itemBody);return;}setSaving(true);try{await addHomeKitchenItem(k.id,{title,description:desc,emoji,price:p,quantity_available:q,unit});setTitle('');setDesc('');setPrice('');setQty('');Alert.alert(al().menuSubmittedTitle,al().menuSubmittedBody);await load()}catch(e:any){Alert.alert(al().addFailed,e?.message||al().tryAgain)}finally{setSaving(false)}};

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Order status calls are the same as before. */
  /* ---------------------------------------------------------------- */

  const t = useT();
  const w = t.kitchenSell;
  const statusWord = (s: string) => t.kitchens.kitchenStatus[s] ?? t.kitchens.fssaiStatus[s] ?? s.replace(/_/g, ' ');
  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/home-kitchens" />;
  const rupees = (v: unknown) => `₹${Number(v ?? 0).toLocaleString('en-IN')}`;
  const tone = (s: string): Tone =>
    s === 'approved' || s === 'verified' ? 'success' : s === 'rejected' ? 'danger' : s === 'pending' ? 'warning' : 'neutral';

  const advance = async (orderId: string, next: 'accepted' | 'preparing' | 'ready', failTitle: string) => {
    try {
      await updateMyHomeKitchenOrderStatus(orderId, next);
      await load();
    } catch (e: any) {
      Alert.alert(failTitle, e?.message || al().tryAgainShort);
    }
  };

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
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
              {w.legalNote}
            </AppText>
          </View>
        </Card>

        {!k ? (
          /* ---------------- Apply ---------------- */
          <>
            <SectionHeader title={w.applySection} />
            <Card>
              <TextField label={w.kitchenName} value={kitchenName} onChangeText={setKitchenName} placeholder={w.kitchenNamePh} />
              <TextField label={w.yourName} value={displayName} onChangeText={setDisplayName} placeholder={w.yourNamePh} />
              <TextField label={w.locality} value={locality} onChangeText={setLocality} placeholder={w.localityPh} />
              <TextField label={w.story} value={bio} onChangeText={setBio} placeholder={w.storyPh} multiline />
              <AppText variant="caption" style={styles.label}>
                {w.cookLabel}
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
                        {w.cuisines[x] ?? x}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
              <TextField label={w.fssaiOpt} value={fssai} onChangeText={setFssai} placeholder={w.fssaiOptPh} />
              <Pressable
                onPress={() => setWomen((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: women }}
                aria-checked={women}
                style={[styles.toggle, women && styles.chipOn]}
              >
                <Ionicons name={women ? 'checkbox' : 'square-outline'} size={20} color={women ? colors.primary : colors.textMuted} />
                <AppText variant="bodyStrong">{w.womenLed}</AppText>
              </Pressable>
              <Button label={saving ? w.submitting : w.submitKitchen} loading={saving} disabled={saving} fullWidth onPress={save} />
            </Card>
          </>
        ) : (
          /* ---------------- Dashboard ---------------- */
          <>
            <Card style={styles.mt16}>
              <AppText variant="title">{k.kitchen_name}</AppText>
              <AppText variant="caption" tone="muted">
                {k.locality || t.kitchens.kolkata}
              </AppText>
              <View style={styles.pills}>
                <StatusPill label={w.kitchenPill(statusWord(k.status))} tone={tone(k.status)} />
                <StatusPill label={w.fssaiPill(statusWord(k.fssai_status))} tone={tone(k.fssai_status)} />
                <StatusPill label={w.hygienePill(statusWord(k.hygiene_status))} tone={tone(k.hygiene_status)} />
              </View>
              <View style={[styles.row, styles.mt16]}>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{k.accepting_orders ? w.openForOrders : w.notTaking}</AppText>
                  <AppText variant="caption" tone="muted">
                    {w.needs}
                  </AppText>
                </View>
                <Button
                  label={k.accepting_orders ? w.pause : w.open}
                  size="sm"
                  variant={k.accepting_orders ? 'secondary' : 'primary'}
                  disabled={saving}
                  onPress={toggleOrders}
                />
              </View>
            </Card>

            {/* Business */}
            <SectionHeader title={w.business} />
            <View style={styles.grid}>
              <Metric label={w.completed} value={String(dash?.completed_orders ?? 0)} />
              <Metric label={w.active} value={String(dash?.active_orders ?? 0)} />
              <Metric label={w.revenue} value={rupees(dash?.food_revenue)} />
              <Metric label={w.earnings} value={rupees(dash?.estimated_completed_earnings)} />
            </View>
            <AppText variant="caption" tone="subtle" style={styles.mt8}>
              {w.feeNote}
            </AppText>

            {/* Orders */}
            <SectionHeader title={w.ordersSection} />
            {orders.length === 0 ? (
              <Card>
                <EmptyState icon="receipt-outline" title={w.noOrdersTitle} message={w.noOrdersBody} />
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
                          {o.customer_name} · {o.delivery_area || t.kitchens.kolkata} · {o.quantity} ×
                        </AppText>
                      </View>
                      <StatusPill label={orderStatusWord(t, String(o.status))} tone={o.status === 'pending' ? 'warning' : 'primary'} />
                    </View>
                    <View style={styles.money}>
                      <AppText variant="caption" tone="muted">
                        {w.youEarn} <AppText variant="caption" style={styles.bold}>{rupees(o.kitchen_earnings ?? o.food_total)}</AppText>
                        {'  ·  '}{w.customerPays(rupees(o.total))}
                      </AppText>
                      <AppText variant="caption" tone="subtle">
                        {w.feeLine(rupees(o.platform_fee), rupees(o.delivery_fee))}
                      </AppText>
                    </View>
                    {o.status === 'pending' ? (
                      <Button label={w.accept} size="sm" icon="checkmark" onPress={() => advance(o.order_id, 'accepted', w.acceptFailed)} style={styles.mt12} />
                    ) : o.status === 'accepted' ? (
                      <Button label={w.startPreparing} size="sm" icon="flame" onPress={() => advance(o.order_id, 'preparing', w.updateFailed)} style={styles.mt12} />
                    ) : o.status === 'preparing' ? (
                      <Button label={w.markReady} size="sm" icon="bag-check" onPress={() => advance(o.order_id, 'ready', w.updateFailed)} style={styles.mt12} />
                    ) : null}
                  </Card>
                ))}
              </View>
            )}

            {/* Menu */}
            <SectionHeader title={w.menuSection} />
            {items.length === 0 ? (
              <Card>
                <EmptyState icon="restaurant-outline" title={w.noItemsTitle} message={w.noItemsBody} />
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
                        <StatusPill label={statusWord(i.status)} tone={tone(i.status)} />
                      </View>
                    </View>
                    <QuantityStepper
                      size="sm"
                      value={i.quantity_available}
                      min={0}
                      disabled={saving}
                      onDecrement={() => setStock(i, Math.max(0, i.quantity_available - 1))}
                      onIncrement={() => setStock(i, i.quantity_available + 1)}
                      label={w.portionsLabel(i.title)}
                    />
                  </View>
                ))}
              </Card>
            )}

            <SectionHeader title={w.addSection} />
            <Card>
              <TextField label={w.dishName} value={title} onChangeText={setTitle} placeholder={w.dishNamePh} />
              <TextField label={w.description} value={desc} onChangeText={setDesc} placeholder={w.descriptionPh} />
              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <TextField label={w.price} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="180" />
                </View>
                <View style={styles.flex}>
                  <TextField label={w.portions} value={qty} onChangeText={setQty} keyboardType="number-pad" placeholder="10" />
                </View>
              </View>
              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <TextField label={w.unit} value={unit} onChangeText={setUnit} placeholder={w.unitPh} />
                </View>
                <View style={styles.emojiCol}>
                  <TextField label={w.emoji} value={emoji} onChangeText={setEmoji} placeholder="🍛" />
                </View>
              </View>
              <AppText variant="caption" tone="subtle" style={styles.mb12}>
                {w.reviewNote}
              </AppText>
              <Button label={saving ? w.submitting : w.addItem} icon="add" loading={saving} disabled={saving} fullWidth onPress={add} />
            </Card>

            {/* Compliance */}
            <SectionHeader title={w.safetySection} />
            <Card>
              {k.fssai_rejection_reason ? (
                <AppText variant="caption" tone="danger" style={styles.mb12}>
                  {w.fssaiReject(k.fssai_rejection_reason)}
                </AppText>
              ) : null}
              {k.hygiene_rejection_reason ? (
                <AppText variant="caption" tone="danger" style={styles.mb12}>
                  {w.hygieneReject(k.hygiene_rejection_reason)}
                </AppText>
              ) : null}
              <TextField label={w.fssaiNumber} value={fssai} onChangeText={setFssai} placeholder={w.fssaiNumberPh} />
              <TextField label={w.docRef} value={fssaiRef} onChangeText={setFssaiRef} placeholder={w.docRefPh} />
              <TextField label={w.validity} value={fssaiDate} onChangeText={setFssaiDate} placeholder="YYYY-MM-DD" />
              <TextField label={w.hygieneNotes} value={hygieneNotes} onChangeText={setHygieneNotes} placeholder={w.hygieneNotesPh} multiline />
              <Button label={saving ? w.submitting : w.submitReview} variant="secondary" loading={saving} disabled={saving} fullWidth onPress={submitCompliance} />
            </Card>
          </>
        )}

        <Button
          label={w.back}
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
