import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { lookupBarcode } from '@/data/foods';
import { mealFor, type FoodItem } from '@/domain/log';
import { useLog } from '@/state/LogContext';
import { Button, Screen } from '@/ui/components';
import { PortionPicker } from '@/ui/food';
import { space, type, usePalette } from '@/ui/theme';

/** Barcode scan: one code, look it up, pick a portion, back to the food screen. */
export default function Scan() {
  const p = usePalette();
  const { logFood } = useLog();
  const [permission, requestPermission] = useCameraPermissions();
  const [item, setItem] = useState<FoodItem | null>(null);
  const [status, setStatus] = useState<'scanning' | 'looking' | 'missing' | 'error'>('scanning');
  const handled = useRef(false);

  const onScan = async ({ data }: BarcodeScanningResult) => {
    // The camera fires many times per second; take the first code only.
    if (handled.current) return;
    handled.current = true;
    setStatus('looking');
    try {
      const found = await lookupBarcode(data);
      if (found) setItem(found);
      else setStatus('missing');
    } catch {
      setStatus('error');
    }
  };

  const again = () => {
    handled.current = false;
    setItem(null);
    setStatus('scanning');
  };

  if (!permission) return <Screen><ActivityIndicator color={p.muted} /></Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <Text style={[type.body, { color: p.ink }]}>Telic needs the camera to read food barcodes. Nothing is recorded or saved.</Text>
        <Button title="Allow camera" onPress={requestPermission} />
      </Screen>
    );
  }

  if (item) {
    return (
      <Screen>
        <PortionPicker
          item={item}
          defaultMeal={mealFor(new Date())}
          onAdd={(qty, meal) => {
            logFood(item, qty, 'barcode', meal);
            router.back();
          }}
          onCancel={again}
        />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.page }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
        onBarcodeScanned={status === 'scanning' ? onScan : undefined}
      />
      <View style={{ padding: space.m, gap: space.s }}>
        {status === 'scanning' && <Text style={[type.body, { color: p.ink }]}>Point the camera at the barcode.</Text>}
        {status === 'looking' && <ActivityIndicator color={p.muted} />}
        {status === 'missing' && (
          <>
            <Text style={[type.body, { color: p.ink }]}>That barcode is not in the food database yet. Search by name or use quick add.</Text>
            <Button title="Scan another" onPress={again} />
          </>
        )}
        {status === 'error' && (
          <>
            <Text style={[type.body, { color: p.ink }]}>Could not reach the food database. Check your connection.</Text>
            <Button title="Try again" onPress={again} />
          </>
        )}
      </View>
    </View>
  );
}
