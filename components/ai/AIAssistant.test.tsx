import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll } from 'vitest';

vi.mock('@/hooks/useVoiceChat', () => ({
  useVoiceChat: () => ({
    messages: [],
    isConnected: false,
    isRecording: false,
    isPlaying: false,
    error: null,
    startRecording: vi.fn(),
    stopRecording: vi.fn(),
    sendTextMessage: vi.fn(),
    clearMessages: vi.fn(),
  }),
}));

beforeAll(() => {
  // @ts-expect-error - jsdom doesn't implement scrollIntoView
  Element.prototype.scrollIntoView = vi.fn();
});

import AIAssistant from './AIAssistant';

describe('AIAssistant contextual behavior', () => {
  it('shows dashboard greeting and suggestions on open', async () => {
    render(<AIAssistant context={{ page: 'dashboard', userId: 'test-user' }} />);
    const openButton = screen.getByLabelText('Open Anabel');
    fireEvent.click(openButton);
    expect(await screen.findByText(/AI marketing assistant/i)).toBeDefined();
    expect(await screen.findByText('Analyze my top performing ads')).toBeDefined();
  });

  it('shows create-ad greeting and suggestions on open', async () => {
    render(<AIAssistant context={{ page: 'create-ad', userId: 'test-user' }} />);
    const openButton = screen.getByLabelText('Open Anabel');
    fireEvent.click(openButton);
    expect(
      await screen.findByText((content) => content.startsWith('Launching something new?')),
    ).toBeDefined();
    expect(await screen.findByText('Generate ad copy for my business')).toBeDefined();
  });
});
