/**
 * Avatar initials and the nameless fallback.
 */
import { render, screen } from '@testing-library/react-native';

import { Avatar, initialsOf } from '@/components/ui/display';
import { ThemeProvider } from '@/theme/ThemeProvider';

describe('initialsOf', () => {
  it.each([
    ['Sam Rivera', 'SR'],
    ['sam', 'S'],
    ['  Ana  María   García ', 'AG'],
    ['Émile Zola', 'ÉZ'],
    ['李 小龙', '李小'],
    ['Ольга Петрова', 'ОП'],
  ])('%p → %p', (name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });

  it('keeps an emoji or a character outside the basic plane whole', () => {
    expect(initialsOf('😀 Smile')).toBe('😀S');
    expect(Array.from(initialsOf('𝒜lice 𝒵ed'))).toHaveLength(2);
  });

  it.each([null, undefined, '', '   ', '\n\t'])('is empty for %p', (name) => {
    expect(initialsOf(name)).toBe('');
  });
});

describe('Avatar', () => {
  it('shows initials when there is a name', async () => {
    await render(
      <ThemeProvider>
        <Avatar name="Sam Rivera" />
      </ThemeProvider>,
    );
    // The avatar is decorative (the screen reads the name elsewhere), so it is
    // hidden from assistive technology.
    expect(screen.getByText('SR', { includeHiddenElements: true })).toBeTruthy();
  });

  it('shows a person icon, not a stray character, without a name', async () => {
    await render(
      <ThemeProvider>
        <Avatar name={null} />
      </ThemeProvider>,
    );
    expect(screen.queryByText('·', { includeHiddenElements: true })).toBeNull();
    const icons = screen.container.queryAll(
      (node) => node.type === 'LucideIcon' && node.props.name === 'UserRound',
    );
    expect(icons).toHaveLength(1);
  });
});
