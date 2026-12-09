import { supabase } from '@/lib/supabase';
import { getStrings, useT } from '@/lib/i18n';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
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
  TextField,
  colors,
  radius,
  space,
} from '@/ui';

// --- Order logic below (types → placeOrder) is unchanged from the previous screen. ---
type Listing = { id:string; title:string; emoji:string; category:string; unit:string; price:number; quantity_available:number; grower_display_name:string; locality:string|null; notes:string|null; };
const fee = (subtotal:number) => subtotal >= 499 ? 0 : subtotal >= 299 ? 29 : 49;
/** Text for alerts and errors, read when they happen. */
const cs = () => getStrings().communityCheckout;
const makeOrderId = () => 'CI-' + new Date().getFullYear() + '-' + String(Date.now()).slice(-8) + String(Math.floor(Math.random()*90+10));

export default function CommunityCheckoutScreen() {
  const router = useRouter();
  const w = useT().communityCheckout;
  const { listingId } = useLocalSearchParams<{ listingId?: string }>();
  const orderIdRef = useRef<string | null>(null); const submittingRef = useRef(false);
  const [listing,setListing]=useState<Listing|null>(null); const [quantity,setQuantity]=useState('1');
  const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [address,setAddress]=useState(''); const [area,setArea]=useState(''); const [pin,setPin]=useState('');
  const [locating,setLocating]=useState(false); const [saving,setSaving]=useState(false); const [orderError,setOrderError]=useState(''); const [deliveryLocation,setDeliveryLocation]=useState<{latitude:number;longitude:number;accuracy:number|null} | null>(null);
  useEffect(()=>{ (async()=>{ if(!listingId) return; const {data,error}=await supabase.from('chalega_grower_listings').select('id,title,emoji,category,unit,price,quantity_available,grower_display_name,locality,notes').eq('id',listingId).eq('status','approved').gt('quantity_available',0).maybeSingle(); if(error||!data){Alert.alert(cs().goneTitle,cs().goneBody); router.back(); return;} setListing(data as Listing); })(); },[listingId, router]);
  const parsedQuantity=Number(quantity.trim()); const qty=Number.isInteger(parsedQuantity) && parsedQuantity>=1 && parsedQuantity<=100 ? parsedQuantity : 0; const subtotal=listing ? Number(listing.price)*qty : 0; const delivery=fee(subtotal); const total=subtotal+delivery;
  const pinLocation=async()=>{try{setLocating(true);const p=await Location.requestForegroundPermissionsAsync();if(!p.granted)throw new Error(cs().locationNeeded);const current=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High,mayShowUserSettingsDialog:true});setDeliveryLocation({latitude:current.coords.latitude,longitude:current.coords.longitude,accuracy:current.coords.accuracy||null});Alert.alert(cs().pinnedTitle,cs().pinnedBody(Math.round(current.coords.accuracy||0)));}catch(e:any){Alert.alert(cs().locationFailed,e?.message||cs().enableLocation);}finally{setLocating(false);}};
  const placeOrder=async()=>{if(submittingRef.current)return;setOrderError('');if(!listing)return;if(!Number.isInteger(qty)||qty<1||qty>100){setOrderError(cs().qtyError);return;}if(!name.trim()||!phone.trim()||!address.trim()){setOrderError(cs().requiredError);return;}if(qty>listing.quantity_available){setOrderError(cs().onlyAvailable(listing.quantity_available));return;}submittingRef.current=true;setSaving(true);try{if(!orderIdRef.current)orderIdRef.current=makeOrderId();const {data,error}=await supabase.rpc('create_chalega_community_order',{p_order_id:orderIdRef.current,p_listing_id:listing.id,p_quantity:qty,p_customer_name:name.trim(),p_customer_phone:phone.trim(),p_address:address.trim(),p_area:area.trim(),p_pin:pin.trim(),p_latitude:deliveryLocation?.latitude ?? null,p_longitude:deliveryLocation?.longitude ?? null});if(error||!data?.[0]){setOrderError(error?.message||cs().orderFailed);return;}const o=data[0];router.replace({pathname:'/order-confirmed',params:{orderId:o.order_id,name:name.trim(),total:String(o.total),deliveryDeadline:o.delivery_deadline}});}catch(e:any){setOrderError(e?.message||cs().orderFailed);}finally{submittingRef.current=false;setSaving(false);}};

  // --- UI below is presentation only. ---

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/community-market" />;
  const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

  if (!listingId) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="basket-outline"
            title={w.noListingTitle}
            message={w.noListingBody}
            actionLabel={w.openMarket}
            onAction={() => router.replace('/community-market')}
          />
        </Card>
      </Screen>
    );
  }

  if (!listing) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  const maxQty = Math.min(100, listing.quantity_available);
  const currentQty = qty || 1;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={header}
        footer={
          <View style={styles.footerBar}>
            <View style={styles.flex}>
              <AppText variant="caption" tone="muted">
                {w.payOnDelivery}
              </AppText>
              <AppText variant="heading" style={styles.tabular}>
                {rupees(total)}
              </AppText>
            </View>
            <Button
              label={saving ? w.placing : w.place}
              icon="checkmark"
              loading={saving}
              disabled={saving}
              onPress={() => {
                void placeOrder();
              }}
            />
          </View>
        }
      >
        {/* Listing */}
        <Card>
          <View style={styles.row}>
            <View style={styles.art}>
              <AppText style={styles.emoji}>{listing.emoji}</AppText>
            </View>
            <View style={styles.flex}>
              <AppText variant="subheading">{listing.title}</AppText>
              <View style={styles.grower}>
                <Ionicons name="person-circle-outline" size={16} color={colors.success} />
                <AppText variant="caption" tone="success" style={styles.bold}>
                  {listing.grower_display_name}
                  {listing.locality ? ` · ${listing.locality}` : ''}
                </AppText>
              </View>
              <AppText variant="bodyStrong" tone="primary" style={styles.tabular}>
                {rupees(Number(listing.price))}
                <AppText variant="caption" tone="muted">
                  {' '}
                  / {listing.unit}
                </AppText>
              </AppText>
            </View>
          </View>

          <View style={styles.qtyRow}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{w.quantity}</AppText>
              <AppText variant="caption" tone="muted">
                {w.available(listing.quantity_available)}
              </AppText>
            </View>
            <QuantityStepper
              value={currentQty}
              min={1}
              disabled={saving}
              onDecrement={() => setQuantity(String(Math.max(1, currentQty - 1)))}
              onIncrement={() => setQuantity(String(Math.min(maxQty, currentQty + 1)))}
              label={listing.title}
            />
          </View>
        </Card>

        {/* Delivery details */}
        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          {w.deliverySection}
        </AppText>
        <Card>
          <TextField
            label={w.fullName}
            value={name}
            onChangeText={setName}
            placeholder={w.fullNamePh}
            autoCapitalize="words"
            autoComplete="name"
            editable={!saving}
          />
          <TextField
            label={w.phone}
            value={phone}
            onChangeText={setPhone}
            placeholder={w.phonePh}
            keyboardType="phone-pad"
            autoComplete="tel"
            hint={w.phoneHint}
            editable={!saving}
          />
          <TextField
            label={w.address}
            value={address}
            onChangeText={setAddress}
            placeholder={w.addressPh}
            multiline
            autoComplete="street-address"
            editable={!saving}
          />
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <TextField
                label={w.area}
                value={area}
                onChangeText={setArea}
                placeholder={w.areaPh}
                autoCapitalize="words"
                editable={!saving}
              />
            </View>
            <View style={styles.pinCol}>
              <TextField
                label={w.pin}
                value={pin}
                onChangeText={setPin}
                placeholder={w.pinPh}
                keyboardType="number-pad"
                maxLength={6}
                editable={!saving}
              />
            </View>
          </View>
          <Button
            label={locating ? w.pinning : deliveryLocation ? w.pinnedUpdate : w.useLocation}
            icon={deliveryLocation ? 'checkmark-circle' : 'locate'}
            variant="secondary"
            fullWidth
            loading={locating}
            disabled={locating || saving}
            onPress={pinLocation}
          />
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            {w.gpsNote}
          </AppText>
        </Card>

        {/* Summary */}
        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          {w.summary}
        </AppText>
        <Card>
          <View style={styles.sumRow}>
            <AppText tone="muted">
              {w.items(currentQty, rupees(Number(listing.price)))}
            </AppText>
            <AppText variant="bodyStrong" style={styles.tabular}>
              {rupees(subtotal)}
            </AppText>
          </View>
          <View style={styles.sumRow}>
            <AppText tone="muted">{w.delivery}</AppText>
            <AppText variant="bodyStrong" tone={delivery === 0 ? 'success' : 'default'} style={styles.tabular}>
              {delivery === 0 ? w.free : rupees(delivery)}
            </AppText>
          </View>
          <View style={styles.divider} />
          <View style={styles.sumRow}>
            <AppText variant="subheading">{w.total}</AppText>
            <AppText variant="heading" style={styles.tabular}>
              {rupees(total)}
            </AppText>
          </View>
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            {w.serverNote}
          </AppText>
        </Card>

        {orderError ? (
          <View style={styles.mt16}>
            <ErrorState compact title={w.notPlaced} message={orderError} />
          </View>
        ) : null}

        <AppText variant="caption" tone="subtle" align="center" style={styles.note}>
          {w.growerNote}
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  art: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 32, lineHeight: 38 },
  grower: { flexDirection: 'row', alignItems: 'center', gap: 4, marginVertical: 2 },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  section: { marginTop: space.xxl, marginBottom: space.md },
  twoCol: { flexDirection: 'row', gap: space.md },
  pinCol: { width: 120 },
  sumRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.xs },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space.sm },
  note: { marginTop: space.xl },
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
