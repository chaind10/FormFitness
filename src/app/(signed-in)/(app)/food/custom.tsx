import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch, type Control } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { sanitizeFieldText } from '@/components/ui/NumberField';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { foodArtFor } from '@/features/nutrition/art/food-art';
import { FoodArt } from '@/features/nutrition/components/FoodArt';
import { customFoodFormFrom, customFoodFormFromItem, CustomFoodFormSchema, formToInput, OPTIONAL_NUTRIENT_FIELDS, type CustomFoodForm } from '@/features/nutrition/custom-food-form';
import { useCustomFood, useRemoveCustomFood, useSaveCustomFood } from '@/features/nutrition/hooks';
import { FOOD_ID_RE, useFoodItem } from '@/features/nutrition/resolve';
import { energyMismatchWarning, type CustomFoodInput } from '@/features/nutrition/schemas';
import type { CustomFoodRecord } from '@/features/nutrition/types';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

type Params = { id?: string; barcode?: string; meal?: string; day?: string; copy?: string; serving?: string };

const ID_RE = /^[A-Za-z0-9-]{1,64}$/;
/** Only database foods are copied; your own foods and recipes are edited instead. */
const COPYABLE = /^(usda|off|bundled):/;
const BARCODE_PARAM_RE = /^\d{6,14}$/;

export default function CustomFoodScreen() {
  const params = useLocalSearchParams<Params>();
  const id = typeof params.id === 'string' && ID_RE.test(params.id) ? params.id : undefined;
  const existing = useCustomFood(id);
  // "Save as custom food" from a database food: start from its values.
  const copyId = !id && typeof params.copy === 'string' && FOOD_ID_RE.test(params.copy) && COPYABLE.test(params.copy) ? params.copy : undefined;
  const copied = useFoodItem(copyId);

  if (params.id !== undefined && !id) {
    return <Missing />;
  }
  if (copyId) {
    if (copied.isPending) {
      return (
        <Screen>
          <ScreenHeader title="Create a food." back backLabel="Back" />
          <LoadingState />
        </Screen>
      );
    }
    const item = copied.data?.item;
    if (item) return <CustomFoodEditor key={copyId} record={null} initial={customFoodFormFromItem(item, typeof params.serving === 'string' ? params.serving : null)} params={params} />;
  }
  if (id) {
    if (existing.isPending) {
      return (
        <Screen>
          <ScreenHeader title="Edit food." back backLabel="Back" />
          <LoadingState />
        </Screen>
      );
    }
    if (existing.isError) return <ErrorState message="This food could not be loaded." onRetry={() => void existing.refetch()} />;
    if (!existing.data) return <Missing />;
    return <CustomFoodEditor key={id} record={existing.data} params={params} />;
  }
  return <CustomFoodEditor record={null} params={params} />;
}

function Missing() {
  return (
    <Screen>
      <ScreenHeader title="Edit food." back backLabel="Back" />
      <ErrorState title="Food not found" message="It may have been deleted on another device." />
    </Screen>
  );
}

function CustomFoodEditor({ record, initial = null, params }: { record: CustomFoodRecord | null; initial?: CustomFoodForm | null; params: Params }) {
  const save = useSaveCustomFood();
  const remove = useRemoveCustomFood();
  const toast = useToast();
  const dialog = useDialog();
  const scannedBarcode = typeof params.barcode === 'string' && BARCODE_PARAM_RE.test(params.barcode) ? params.barcode : null;
  const defaults = initial ?? customFoodFormFrom(record, scannedBarcode);
  const form = useForm<CustomFoodForm, unknown, CustomFoodInput>({
    resolver: zodResolver(CustomFoodFormSchema),
    defaultValues: defaults,
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });
  const [moreOpen, setMoreOpen] = useState(() => OPTIONAL_NUTRIENT_FIELDS.some((k) => defaults[k] !== ''));
  const [formError, setFormError] = useState<string | null>(null);
  const guard = useUnsavedChangesGuard(form.formState.isDirty && !form.formState.isSubmitSuccessful, 'This food has not been saved.');

  const watched = useWatch({ control: form.control });
  const baseUnit = watched.baseUnit ?? 'g';
  const art = foodArtFor(watched.name ?? '');
  const energyUnit = watched.energyUnit ?? 'kcal';
  const preview = formToInput({ ...defaults, ...watched } as CustomFoodForm);
  const mismatch =
    preview.energyKcal !== null && Number.isFinite(preview.energyKcal)
      ? energyMismatchWarning({
          energyKcal: preview.energyKcal,
          proteinG: Number.isFinite(preview.proteinG ?? 0) ? preview.proteinG : null,
          carbsG: Number.isFinite(preview.carbsG ?? 0) ? preview.carbsG : null,
          fatG: Number.isFinite(preview.fatG ?? 0) ? preview.fatG : null,
        })
      : null;

  const onSubmit = form.handleSubmit(
    async (input) => {
      setFormError(null);
      try {
        const saved = await save.mutateAsync({ input, id: record?.id });
        guard.allowLeave();
        toast.show(record ? 'Food updated. Past diary entries keep their values.' : 'Food created.', { tone: 'success' });
        const logParams = typeof params.meal === 'string' || typeof params.day === 'string';
        if (!record && logParams) {
          // A copy of a database food: the entry it came from is behind this screen, and closes with it once the copy is logged.
          router.replace({ pathname: '/food/[id]', params: { id: `custom:${saved.id}`, ...(params.meal ? { meal: params.meal } : {}), ...(params.day ? { day: params.day } : {}), ...(params.copy ? { from: 'copy' } : {}) } });
        } else if (router.canGoBack()) router.back();
        else router.replace('/nutrition');
      } catch (e) {
        setFormError(friendlyError(e, 'Could not save this food. Please try again.'));
      }
    },
    (errors) => {
      const optionalError = OPTIONAL_NUTRIENT_FIELDS.some((k) => errors[k]);
      if (optionalError) setMoreOpen(true);
      toast.show('Check the highlighted fields.', { tone: 'error' });
    },
  );

  const confirmDelete = async () => {
    if (!record) return;
    const ok = await dialog.confirm({
      title: `Delete "${record.name}"?`,
      message: 'Past diary entries keep their values. Recipes that use it keep their saved copy.',
      confirmLabel: 'Delete food',
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(record.id);
      guard.allowLeave();
      toast.show('Food deleted.');
      if (router.canGoBack()) router.back();
      else router.replace('/nutrition');
    } catch {
      toast.show('Could not delete this food.', { tone: 'error' });
    }
  };

  return (
    <Screen
      testID="custom-food"
      footer={
        <Button
          label={record ? 'Save changes' : 'Save custom food'}
          fullWidth
          loading={form.formState.isSubmitting}
          onPress={() => void onSubmit()}
          testID="save-food"
        />
      }
    >
      <ScreenHeader
        title={record ? 'Edit food.' : 'Create a food.'}
        subtitle={
          record
            ? 'Past diary entries keep the values they were logged with.'
            : initial
              ? 'Copied from the food database. Change anything that differs on your label.'
              : 'Add nutrition from a food label or your own estimate.'
        }
        back
        backLabel="Back"
      />
      {formError ? <InlineAlert message={formError} testID="custom-food-error" /> : null}

      <Card tone="accent" style={styles.picture} testID="food-picture">
        <FoodArt kind={art} size={72} />
        <View style={styles.pictureText}>
          <Text variant="bodyStrong" color="accentText">
            {art === 'plate' && !(watched.name ?? '').trim() ? 'A picture for your food' : 'Your food’s picture'}
          </Text>
          <Text variant="supporting" color="textSecondary">
            FORM draws one to match the name, so there’s no photo to take or store.
          </Text>
        </View>
      </Card>

      <Group title="Food">
        <Field control={form.control} name="name" label="Name" placeholder="e.g. Protein bar, chocolate" maxLength={120} autoCapitalize="sentences" testID="food-name" />
        <Field control={form.control} name="brand" label="Brand" optional maxLength={80} testID="food-brand" />
        <Field
          control={form.control}
          name="barcode"
          label="Barcode"
          optional
          keyboardType="number-pad"
          maxLength={14}
          sanitize={(t) => t.replace(/\D/g, '')}
          helper={scannedBarcode && !record ? 'From your scan.' : 'Lets you find this food by scanning it.'}
          testID="food-barcode"
        />
      </Group>

      <Group title="Serving">
        <Controller
          control={form.control}
          name="baseUnit"
          render={({ field }) => (
            <SegmentedControl
              accessibilityLabel="Measured by"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'g', label: 'Weight (g)' },
                { value: 'ml', label: 'Volume (ml)' },
              ]}
              testID="food-base-unit"
            />
          )}
        />
        <Field control={form.control} name="servingLabel" label="Serving" placeholder='e.g. "1 bar" or "1 cup"' maxLength={60} testID="food-serving-label" />
        <Field control={form.control} name="servingAmount" label="Serving size" suffix={baseUnit} numeric decimals={1} testID="food-serving-amount" />
      </Group>

      <Group title="Nutrition per serving">
        <Controller
          control={form.control}
          name="energyUnit"
          render={({ field }) => (
            <SegmentedControl
              accessibilityLabel="Energy unit on the label"
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'kcal', label: 'Calories (kcal)' },
                { value: 'kj', label: 'Kilojoules (kJ)' },
              ]}
              testID="food-energy-unit"
            />
          )}
        />
        <Field
          control={form.control}
          name="energyKcal"
          label={energyUnit === 'kj' ? 'Energy' : 'Calories'}
          suffix={energyUnit === 'kj' ? 'kJ' : 'kcal'}
          numeric
          decimals={1}
          helper={energyUnit === 'kj' ? 'Converted to kcal when saved.' : null}
          testID="food-energy"
        />
        <Field control={form.control} name="proteinG" label="Protein" suffix="g" numeric decimals={2} optional testID="food-protein" />
        <Field control={form.control} name="carbsG" label="Carbohydrates" suffix="g" numeric decimals={2} optional testID="food-carbs" />
        <Field control={form.control} name="fatG" label="Fat" suffix="g" numeric decimals={2} optional testID="food-fat" />
        {mismatch ? <InlineAlert tone="info" title="Check the numbers" message={mismatch} testID="energy-mismatch" /> : null}

        <Button
          label={moreOpen ? 'Fewer nutrients' : 'More nutrients'}
          icon={moreOpen ? ChevronUp : ChevronDown}
          variant="ghost"
          size="compact"
          onPress={() => setMoreOpen((v) => !v)}
          style={styles.toggle}
          testID="toggle-more-nutrients"
        />
        {moreOpen ? (
          <>
            <Field control={form.control} name="fiberG" label="Fiber" suffix="g" numeric decimals={2} optional testID="food-fiber" />
            <Field control={form.control} name="sugarsG" label="Sugars" suffix="g" numeric decimals={2} optional testID="food-sugars" />
            <Field control={form.control} name="saturatedFatG" label="Saturated fat" suffix="g" numeric decimals={2} optional testID="food-satfat" />
            <Field control={form.control} name="sodiumMg" label="Sodium" suffix="mg" numeric decimals={1} optional helper="If the label lists salt instead: sodium (mg) ≈ salt (g) × 400." testID="food-sodium" />
          </>
        ) : null}
        <Text variant="meta" color="textTertiary">
          Leave a value empty if the label doesn’t list it. Empty is different from zero.
        </Text>
      </Group>

      {record ? <Button label="Delete food" icon={Trash2} variant="ghost" onPress={() => void confirmDelete()} style={styles.toggle} testID="delete-food" /> : null}
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="section">{title}</Text>
      {children}
    </View>
  );
}

type TextKey = Exclude<keyof CustomFoodForm, 'baseUnit' | 'energyUnit'>;

function Field({
  control,
  name,
  label,
  placeholder,
  suffix,
  helper,
  optional,
  numeric,
  decimals = 1,
  maxLength,
  keyboardType,
  autoCapitalize,
  sanitize,
  testID,
}: {
  control: Control<CustomFoodForm, unknown, CustomFoodInput>;
  name: TextKey;
  label: string;
  placeholder?: string;
  suffix?: string;
  helper?: string | null;
  optional?: boolean;
  numeric?: boolean;
  decimals?: number;
  maxLength?: number;
  keyboardType?: 'number-pad' | 'default';
  autoCapitalize?: 'none' | 'sentences' | 'words';
  sanitize?: (text: string) => string;
  testID?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          ref={field.ref}
          label={label}
          value={field.value}
          onChangeText={(t) => field.onChange(numeric ? sanitizeFieldText(t, decimals) : sanitize ? sanitize(t) : t)}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
          helper={helper}
          placeholder={placeholder}
          suffix={suffix}
          optional={optional}
          keyboardType={numeric ? 'decimal-pad' : keyboardType}
          inputMode={numeric ? 'decimal' : undefined}
          autoCapitalize={autoCapitalize ?? 'none'}
          autoCorrect={false}
          maxLength={maxLength ?? (numeric ? 12 : undefined)}
          testID={testID}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  picture: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  pictureText: { flex: 1, gap: 2 },
  group: { gap: SPACING.md },
  toggle: { alignSelf: 'flex-start' },
});
