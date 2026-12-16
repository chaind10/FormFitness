import { ProfileUpdateSchema } from '@/features/profile/schemas';
import { profilesTable } from '@/services/sync/tables';
import { createDefaultProfile } from '@/features/profile/types';
import { hasUnsafeText, stripUnsafeText } from '@/utils/text';

describe('unsafe text', () => {
  it.each([
    ['NUL', '\u0000'],
    ['tab', '\t'],
    ['newline', '\n'],
    ['escape', '\u001b'],
    ['DEL', '\u007f'],
    ['next line', '\u0085'],
    ['zero-width space', '\u200b'],
    ['zero-width joiner', '\u200d'],
    ['left-to-right mark', '\u200e'],
    ['right-to-left override', '\u202e'],
    ['left-to-right embedding', '\u202a'],
    ['word joiner', '\u2060'],
    ['first strong isolate', '\u2068'],
    ['pop directional isolate', '\u2069'],
    ['line separator', '\u2028'],
    ['paragraph separator', '\u2029'],
    ['byte-order mark', '\ufeff'],
  ])('finds a %s', (_label, ch) => {
    expect(hasUnsafeText(`a${ch}b`)).toBe(true);
    expect(stripUnsafeText(`a${ch}b`)).toBe('ab');
  });

  it.each(['Sam', 'Zoë', 'José-María', '李小龙', 'محمد', 'שלום', '😀 Sam', 'O’Brien', 'Ana  Lucía'])('leaves the real name %p alone', (name) => {
    expect(hasUnsafeText(name)).toBe(false);
    expect(stripUnsafeText(name)).toBe(name);
  });

  it('trims what is left', () => {
    expect(stripUnsafeText('\u202e  Sam \u200b ')).toBe('Sam');
    expect(stripUnsafeText('\u200b\u200b')).toBe('');
  });

  it('is enforced for profile names', () => {
    expect(ProfileUpdateSchema.safeParse({ displayName: 'Sam\u202e' }).success).toBe(false);
    expect(ProfileUpdateSchema.safeParse({ displayName: 'Sam' }).success).toBe(true);
  });

  it('is stripped before a name is sent to the server', () => {
    const profile = { ...createDefaultProfile('11111111-1111-4111-8111-111111111111', '2026-12-16T09:00:00.000Z'), displayName: '\u202eSam\u200b' };
    expect(profilesTable.toServer(profile, profile.id, null)).toMatchObject({ display_name: 'Sam' });
    expect(profilesTable.toServer({ ...profile, displayName: '\u200b' }, profile.id, null)).toMatchObject({ display_name: null });
  });
});
