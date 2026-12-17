/**
 * StatTile: what it reads out, and the sizing rules that keep a row of three inside a phone card.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { StatTile } from '@/components/ui/display';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

async function renderTile(ui: React.ReactElement) {
  await render(<ThemeProvider>{ui}</ThemeProvider>);
  return StyleSheet.flatten(screen.getByTestId('tile').props.style);
}

describe('StatTile', () => {
  it('reads as one element: label, value with unit, then caption', async () => {
    await renderTile(
      <StatTile label="Streak" value="3" unit="weeks" caption="Best so far" testID="tile" />,
    );
    expect(screen.getByLabelText('Streak, 3 weeks, Best so far')).toBeTruthy();
  });

  it('leaves out the parts it was not given', async () => {
    await renderTile(<StatTile label="Workouts" value="0" testID="tile" />);
    expect(screen.getByLabelText('Workouts, 0')).toBeTruthy();
  });

  it('has no minimum width, so three fit side by side on a narrow phone', async () => {
    const style = await renderTile(<StatTile label="Workouts" value="12" testID="tile" />);
    expect(style.minWidth).toBe(0);
    expect(style.padding).toBe(SPACING.card);
    expect(style.backgroundColor).toBeTruthy();
  });

  it('drops its background and padding when plain, for use inside a card', async () => {
    const style = await renderTile(<StatTile label="Workouts" value="12" plain testID="tile" />);
    expect(style.padding).toBe(0);
    expect(style.backgroundColor).toBeUndefined();
    expect(style.borderWidth).toBeUndefined();
  });

  it('lets a wrapping grid set its own minimum width', async () => {
    const style = await renderTile(
      <StatTile label="Volume" value="12,340 kg" style={{ minWidth: 140 }} testID="tile" />,
    );
    expect(style.minWidth).toBe(140);
  });

  it('keeps a very long value on one line', async () => {
    await renderTile(<StatTile label="Volume" value={'9'.repeat(40)} unit="kg" testID="tile" />);
    expect(screen.getByText('9'.repeat(40)).props.numberOfLines).toBe(1);
  });
});
