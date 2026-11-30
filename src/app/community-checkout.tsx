import { supabase } from '@/lib/supabase';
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
const makeOrderId = () => 'CI-' + new Date().getFullYear() + '-' + String(Date.now()).slice(-8) + String(Math.floor(Math.random()*90+10));

export default function CommunityCheckoutScreen() {
  const router = useRouter();
  const { listingId } = useLocalSearchParams<{ listingId?: string }>();
  const orderIdRef = useRef<string | null>(null); const submittingRef = useRef(false);
  const [listing,setListing]=useState<Listing|null>(null); const [quantity,setQuantity]=useState('1');
  const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [address,setAddress]=useState(''); const [area,setArea]=useState(''); const [pin,setPin]=useState('');
  const [locating,setLocating]=useState(false); const [saving,setSaving]=useState(false); const [orderError,setOrderError]=useState(''); const [deliveryLocation,setDeliveryLocation]=useState<{latitude:number;longitude:number;accuracy:number|null} | null>(null);
  useEffect(()=>{ (async()=>{ if(!listingId) return; const {data,error}=await supabase.from('chalega_grower_listings').select('id,title,emoji,category,unit,price,quantity_available,grower_display_name,locality,notes').eq('id',listingId).eq('status','approved').gt('quantity_available',0).maybeSingle(); if(error||!data){Alert.alert('Community Market','This listing is no longer available.'); router.back(); return;} setListing(data as Listing); })(); },[listingId]);
  const parsedQuantity=Number(quantity.trim()); const qty=Number.isInteger(parsedQuantity) && parsedQuantity>=1 && parsedQuantity<=100 ? parsedQuantity : 0; const subtotal=listing ? Number(listing.price)*qty : 0; const delivery=fee(subtotal); const total=subtotal+delivery;
  const pinLocation=async()=>{try{setLocating(true);const p=await Location.requestForegroundPermissionsAsync();if(!p.granted)throw new Error('Location permission is required.');const current=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High,mayShowUserSettingsDialog:true});setDeliveryLocation({latitude:current.coords.latitude,longitude:current.coords.longitude,accuracy:current.coords.accuracy||null});Alert.alert('Location pinned','GPS captured (±'+Math.round(current.coords.accuracy||0)+'m).');}catch(e:any){Alert.alert('Could not get location',e?.message||'Please enable Location Services.');}finally{setLocating(false);}};
  const placeOrder=async()=>{if(submittingRef.current)return;setOrderError('');if(!listing)return;if(!Number.isInteger(qty)||qty<1||qty>100){setOrderError('Enter a whole quantity from 1 to 100.');return;}if(!name.trim()||!phone.trim()||!address.trim()){setOrderError('Name, phone and address are required.');return;}if(qty>listing.quantity_available){setOrderError('Only '+listing.quantity_available+' are available.');return;}submittingRef.current=true;setSaving(true);try{if(!orderIdRef.current)orderIdRef.current=makeOrderId();const {data,error}=await supabase.rpc('create_chalega_community_order',{p_order_id:orderIdRef.current,p_listing_id:listing.id,p_quantity:qty,p_customer_name:name.trim(),p_customer_phone:phone.trim(),p_address:address.trim(),p_area:area.trim(),p_pin:pin.trim(),p_latitude:deliveryLocation?.latitude ?? null,p_longitude:deliveryLocation?.longitude ?? null});if(error||!data?.[0]){setOrderError(error?.message||'The order could not be placed. Please try again.');return;}const o=data[0];router.replace({pathname:'/order-confirmed',params:{orderId:o.order_id,name:name.trim(),total:String(o.total),deliveryDeadline:o.delivery_deadline}});}catch(e:any){setOrderError(e?.message||'The order could not be placed. Please try again.');}finally{submittingRef.current=false;setSaving(false);}};

  // --- UI below is presentation only. ---

  const header = <ScreenHeader title="Community checkout" subtitle="Cash on delivery" fallbackHref="/community-market" />;
  const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

  if (!listingId) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="basket-outline"
            title="No listing selected"
            message="Choose something from the Community Market to order."
            actionLabel="Open Community Market"
            onAction={() => router.replace('/community-market')}
          />
        </Card>
      </Screen>
    );
  }

  if (!listing) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading community listing…" />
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
                Pay on delivery
              </AppText>
              <AppText variant="heading" style={styles.tabular}>
                {rupees(total)}
              </AppText>
            </View>
            <Button
              label={saving ? 'Placing order…' : 'Place order'}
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
              <AppText variant="bodyStrong">Quantity</AppText>
              <AppText variant="caption" tone="muted">
                {listing.quantity_available} available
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
          Delivery details
        </AppText>
        <Card>
          <TextField
            label="Full name"
            value={name}
            onChangeText={setName}
            placeholder="Your full name"
            autoCapitalize="words"
            autoComplete="name"
            editable={!saving}
          />
          <TextField
            label="Phone number"
            value={phone}
            onChangeText={setPhone}
            placeholder="10-digit mobile number"
            keyboardType="phone-pad"
            autoComplete="tel"
            hint="The delivery partner may call this number."
            editable={!saving}
          />
          <TextField
            label="Delivery address"
            value={address}
            onChangeText={setAddress}
            placeholder="House / flat / street"
            multiline
            autoComplete="street-address"
            editable={!saving}
          />
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <TextField
                label="Area / locality"
                value={area}
                onChangeText={setArea}
                placeholder="Area"
                autoCapitalize="words"
                editable={!saving}
              />
            </View>
            <View style={styles.pinCol}>
              <TextField
                label="PIN code"
                value={pin}
                onChangeText={setPin}
                placeholder="6 digits"
                keyboardType="number-pad"
                maxLength={6}
                editable={!saving}
              />
            </View>
          </View>
          <Button
            label={locating ? 'Pinning location…' : deliveryLocation ? 'Location pinned · update' : 'Use my current location'}
            icon={deliveryLocation ? 'checkmark-circle' : 'locate'}
            variant="secondary"
            fullWidth
            loading={locating}
            disabled={locating || saving}
            onPress={pinLocation}
          />
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            Optional. GPS helps match your order with nearby delivery partners.
          </AppText>
        </Card>

        {/* Summary */}
        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          Summary
        </AppText>
        <Card>
          <View style={styles.sumRow}>
            <AppText tone="muted">
              Items ({currentQty} × {rupees(Number(listing.price))})
            </AppText>
            <AppText variant="bodyStrong" style={styles.tabular}>
              {rupees(subtotal)}
            </AppText>
          </View>
          <View style={styles.sumRow}>
            <AppText tone="muted">Chalega delivery</AppText>
            <AppText variant="bodyStrong" tone={delivery === 0 ? 'success' : 'default'} style={styles.tabular}>
              {delivery === 0 ? 'Free' : rupees(delivery)}
            </AppText>
          </View>
          <View style={styles.divider} />
          <View style={styles.sumRow}>
            <AppText variant="subheading">Total · cash on delivery</AppText>
            <AppText variant="heading" style={styles.tabular}>
              {rupees(total)}
            </AppText>
          </View>
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            The final amount is confirmed by our server when your order is created.
          </AppText>
        </Card>

        {orderError ? (
          <View style={styles.mt16}>
            <ErrorState compact title="Order not placed" message={orderError} />
          </View>
        ) : null}

        <AppText variant="caption" tone="subtle" align="center" style={styles.note}>
          Chalega coordinates delivery. The grower receives an earnings record for the sale and is
          paid through the community settlement process.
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
