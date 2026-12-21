/**
 * The AI coach's chat cards: replies are shown plainly and labelled, and consent is asked first.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { AiConsentCard, AiReplyCard, AskBar, replyBlocks } from '@/features/ai-coach/components/CoachChat';
import { ThemeProvider } from '@/theme/ThemeProvider';

describe('replyBlocks', () => {
  it('splits paragraphs and bullets and drops markdown emphasis', () => {
    expect(replyBlocks('From your logs, **nice work**.\n\n- Add a set\n* Sleep 8h\n2. Eat protein\n')).toEqual([
      { kind: 'text', text: 'From your logs, nice work.' },
      { kind: 'bullet', text: 'Add a set' },
      { kind: 'bullet', text: 'Sleep 8h' },
      { kind: 'bullet', text: 'Eat protein' },
    ]);
  });

  it('keeps a dash inside a sentence as text', () => {
    expect(replyBlocks('Rest 2-3 minutes')).toEqual([{ kind: 'text', text: 'Rest 2-3 minutes' }]);
    expect(replyBlocks('\n \n')).toEqual([]);
  });
});

describe('chat cards', () => {
  it('does not send while disabled', async () => {
    const onAsk = jest.fn();
    await render(
      <ThemeProvider>
        <AskBar onAsk={onAsk} disabled />
      </ThemeProvider>,
    );
    await act(async () => fireEvent.changeText(screen.getByLabelText('Ask your coach'), 'Hello'));
    await act(async () => fireEvent(screen.getByLabelText('Ask your coach'), 'submitEditing'));
    expect(onAsk).not.toHaveBeenCalled();
  });
  it('labels AI replies and their limits', async () => {
    await render(
      <ThemeProvider>
        <AiReplyCard reply={'Start light.\n- Add 2.5 kg a week'} />
      </ThemeProvider>,
    );
    expect(screen.getByText('AI COACH')).toBeTruthy();
    expect(screen.getByText('Add 2.5 kg a week')).toBeTruthy();
    expect(screen.getByTestId('coach-ai-limitations')).toHaveTextContent(/Not medical advice/);
  });

  it('asks for consent and reports the choice', async () => {
    const onAccept = jest.fn();
    const onDecline = jest.fn();
    await render(
      <ThemeProvider>
        <AiConsentCard onAccept={onAccept} onDecline={onDecline} />
      </ThemeProvider>,
    );
    expect(screen.getByText(/Never your name or email/)).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId('coach-ai-decline')));
    expect(onDecline).toHaveBeenCalledTimes(1);
    await act(async () => fireEvent.press(screen.getByTestId('coach-ai-accept')));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });


});
