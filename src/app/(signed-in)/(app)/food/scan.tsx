import { normalizeBarcode } from '@shared/gtin.ts';
import { CameraView, useCameraPermissions, type BarcodeScanningResult, type BarcodeType } from 'expo-camera';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Camera, Flashlight, FlashlightOff, Keyboard, PencilLine, ScanBarcode, Search, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { LoadingState } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { lookupBarcode, sanitizeFoodItem, type RemoteStatus } from '@/features/nutrition/food-search';
import { foodPickRequestFor } from '@/features/nutrition/food-picker';
import { useData } from '@/services/data/DataProvider';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e'];

type Params = { meal?: string; day?: string; pick?: string; from?: string };

type Outcome =
  | { kind: 'invalid' }
  | { kind: 'not_found'; code: string }
  | { kind: 'problem'; code: string; status: Exclude<RemoteStatus, 'ok' | 'not_found'> };

function problemText(status: Exclude<RemoteStatus, 'ok' | 'not_found'>): { title: string; message: string } {
  switch (status) {
    case 'offline':
      return { title: "You're offline", message: "This product isn't saved on this device yet. Try again when you're connected, or create it yourself." };
    case 'rate_limited':
      return { title: 'Too many lookups', message: 'Wait a minute, then try again.' };
    case 'local':
      return { title: 'Barcode lookup is off', message: "This build isn't connected to the food databases. You can still create the food from its label." };
    default:
      return { title: 'Lookup unavailable', message: 'The food databases did not respond. Try again in a moment.' };
  }
}

export default function ScanScreen() {
  const params = useLocalSearchParams<Params>();
  const [request] = useState(() => foodPickRequestFor(params.pick));
  const { repos } = useData();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [cameraError, setCameraError] = useState(false);
  // Scanners report the same code many times a second; only the first one counts.
  const handling = useRef(false);

  const targetParams = request ? { pick: request.id, from: params.from === 'search' ? 'search' : 'scan' } : { ...(params.meal ? { meal: params.meal } : {}), ...(params.day ? { day: params.day } : {}) };

  const openFood = (id: string) => {
    router.replace({ pathname: '/food/[id]', params: { id, ...targetParams } });
  };

  const lookUp = async (raw: string) => {
    const code = normalizeBarcode(raw);
    if (!code) {
      haptics.warning();
      setOutcome({ kind: 'invalid' });
      return;
    }
    setBusy(true);
    setOutcome(null);
    try {
      // The person's own foods come first: they work offline and reflect their own label.
      const mine = await repos.nutrition.customFoods.findByBarcode(code.canonical);
      if (mine) {
        haptics.success();
        openFood(`custom:${mine.id}`);
        return;
      }
      const result = await lookupBarcode(code.canonical);
      if (result.item) {
        haptics.success();
        await repos.nutrition.foodCache.remember([result.item]).catch(() => undefined);
        openFood(result.item.id);
        return;
      }
      if (result.status !== 'ok' && result.status !== 'not_found') {
        // Offline or unavailable: a product looked up before may still be on this device.
        for (const candidate of code.candidates) {
          const cached = await repos.nutrition.foodCache.get(`off:${candidate}`);
          const item = cached ? sanitizeFoodItem(cached) : null;
          if (item) {
            haptics.success();
            openFood(item.id);
            return;
          }
        }
        haptics.warning();
        setOutcome({ kind: 'problem', code: code.canonical, status: result.status });
        return;
      }
      haptics.warning();
      setOutcome({ kind: 'not_found', code: code.canonical });
    } catch {
      setOutcome({ kind: 'problem', code: code.canonical, status: 'unavailable' });
    } finally {
      setBusy(false);
    }
  };

  const onScanned = (scan: BarcodeScanningResult) => {
    if (handling.current || busy || outcome) return;
    handling.current = true;
    haptics.selection();
    void lookUp(scan.data.slice(0, 32)).finally(() => {
      handling.current = false;
    });
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/nutrition'));
  const scanAgain = () => {
    setOutcome(null);
    setManual('');
  };
  const createFood = (code: string | null) =>
    router.replace({ pathname: '/food/custom', params: { ...(code ? { barcode: code } : {}), ...(request ? {} : targetParams) } });

  const cameraAllowed = permission?.granted === true;
  const showCamera = cameraAllowed && focused && !cameraError && !manualOpen;

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom + SPACING.md }]} testID="scan-screen">
      <View style={styles.header}>
        <IconButton icon={X} accessibilityLabel="Close scanner" onPress={close} testID="scan-close" />
        <Text variant="cardTitle" style={styles.title} accessibilityRole="header">
          Scan a barcode
        </Text>
        {showCamera ? (
          <IconButton
            icon={torch ? FlashlightOff : Flashlight}
            accessibilityLabel={torch ? 'Turn off the light' : 'Turn on the light'}
            selected={torch}
            onPress={() => setTorch((v) => !v)}
            testID="scan-torch"
          />
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      <View style={styles.body}>
        {manualOpen ? null : !permission ? (
          <LoadingState label="Checking camera access" />
        ) : !cameraAllowed ? (
          <Card style={styles.card}>
            <Camera size={28} color={colors.textSecondary} />
            <Text variant="cardTitle">Allow camera access</Text>
            <Text variant="supporting" color="textSecondary">
              FORM uses the camera only to read barcodes. Nothing is recorded or uploaded.
            </Text>
            {permission.canAskAgain ? (
              <Button label="Allow camera" onPress={() => void requestPermission()} testID="scan-allow" />
            ) : Platform.OS !== 'web' ? (
              <Button label="Open settings" variant="secondary" onPress={() => void Linking.openSettings()} testID="scan-settings" />
            ) : (
              <Text variant="supporting" color="textSecondary">
                Allow camera access in your browser’s site settings, then reload.
              </Text>
            )}
          </Card>
        ) : cameraError ? (
          <InlineAlert title="The camera didn't start" message="Enter the numbers under the barcode instead." testID="scan-camera-error" />
        ) : showCamera ? (
          <View style={[styles.preview, { borderColor: colors.border }]}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
              onBarcodeScanned={busy || outcome ? undefined : onScanned}
              onMountError={() => setCameraError(true)}
              accessibilityLabel="Camera preview. Point it at a barcode."
            />
            <View pointerEvents="none" style={styles.frameWrap}>
              <View style={[styles.frame, { borderColor: colors.accent }]} />
            </View>
          </View>
        ) : null}

        {busy ? <LoadingState inline label="Looking up the product" /> : null}

        {outcome?.kind === 'invalid' ? (
          <InlineAlert title="Not a food barcode" message="That code isn't a valid product barcode. Try again, or type the numbers." testID="scan-invalid" />
        ) : null}

        {outcome?.kind === 'not_found' ? (
          <Card style={styles.card} testID="scan-not-found">
            <ScanBarcode size={28} color={colors.textSecondary} />
            <Text variant="cardTitle">Product not found</Text>
            <Text variant="supporting" color="textSecondary">
              Barcode {outcome.code} isn’t in the food databases yet. Create it once from the label and FORM will find it next time.
            </Text>
            <Button label="Create this food" icon={PencilLine} onPress={() => createFood(outcome.code)} testID="scan-create" />
            <Button label="Search by name" icon={Search} variant="secondary" onPress={close} />
          </Card>
        ) : null}

        {outcome?.kind === 'problem' ? (
          <Card style={styles.card} testID="scan-problem">
            <Text variant="cardTitle">{problemText(outcome.status).title}</Text>
            <Text variant="supporting" color="textSecondary">
              {problemText(outcome.status).message}
            </Text>
            {outcome.status !== 'local' ? <Button label="Try again" onPress={() => void lookUp(outcome.code)} testID="scan-retry" /> : null}
            <Button label="Create this food" icon={PencilLine} variant="secondary" onPress={() => createFood(outcome.code)} />
          </Card>
        ) : null}

        {manualOpen ? (
          <Card style={styles.card}>
            <TextField
              label="Barcode number"
              value={manual}
              onChangeText={(t) => setManual(t.replace(/\D/g, '').slice(0, 14))}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={14}
              autoFocus
              returnKeyType="search"
              onSubmitEditing={() => void lookUp(manual)}
              helper="The 8 to 14 digits printed under the bars."
              testID="scan-manual-input"
            />
            <Button label="Look up" onPress={() => void lookUp(manual)} disabled={manual.length < 8 || busy} loading={busy} testID="scan-manual-submit" />
          </Card>
        ) : null}
      </View>

      <View style={styles.footer}>
        {outcome ? <Button label="Scan again" variant="secondary" onPress={scanAgain} testID="scan-again" /> : null}
        <Button
          label={manualOpen ? 'Use the camera' : 'Type the barcode'}
          icon={manualOpen ? Camera : Keyboard}
          variant="ghost"
          onPress={() => {
            setManualOpen((v) => !v);
            setOutcome(null);
          }}
          testID="scan-toggle-manual"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: SPACING.screen, gap: SPACING.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { flex: 1, textAlign: 'center' },
  headerSpacer: { width: 44 },
  body: { flex: 1, gap: SPACING.md, justifyContent: 'center' },
  card: { gap: SPACING.md, alignItems: 'stretch' },
  preview: { flex: 1, maxHeight: 480, borderRadius: RADII.card, overflow: 'hidden', borderWidth: 1 },
  frameWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: '78%', height: 150, borderWidth: 3, borderRadius: RADII.md },
  footer: { gap: SPACING.sm },
});
