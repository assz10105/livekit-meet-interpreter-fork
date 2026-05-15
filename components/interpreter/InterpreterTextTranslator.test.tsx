// @vitest-environment jsdom
import * as React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import type { PublishLocalTextTranslationInput } from '@/hooks/useInterpreterMessages';

const sendMock = vi.fn().mockResolvedValue(undefined) as Mock<(text: string) => Promise<void>>;
const publishLocalTextTranslationMock = vi.fn().mockResolvedValue(undefined) as Mock<
  (payload: PublishLocalTextTranslationInput) => Promise<void>
>;

vi.mock('@livekit/components-react', () => ({
  useChat: () => ({ send: sendMock, isSending: false, chatMessages: [] }),
  useLocalParticipant: () => ({
    localParticipant: { identity: 'local-id', name: '小明' },
  }),
}));

import { InterpreterTextTranslator } from '@/components/interpreter/InterpreterTextTranslator';
import type { TextTranslationEntry } from '@/lib/interpreter/types';

function makeFetchResponse(body: unknown, init: { status?: number } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function defaultProps(overrides?: Partial<React.ComponentProps<typeof InterpreterTextTranslator>>) {
  return {
    textEntries: [] as TextTranslationEntry[],
    publishLocalTextTranslation: publishLocalTextTranslationMock,
    roomName: 'demo-room',
    ...overrides,
  };
}

describe('<InterpreterTextTranslator />', () => {
  let fetchMock: Mock<typeof fetch>;

  beforeEach(() => {
    sendMock.mockClear();
    publishLocalTextTranslationMock.mockClear();
    fetchMock = vi.fn() as Mock<typeof fetch>;
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('渲染三種翻譯方向（中→印、印→中、自動偵測）以及輸入區', () => {
    render(<InterpreterTextTranslator {...defaultProps()} />);
    expect(screen.getByLabelText('中文 → 印尼文')).toBeTruthy();
    expect(screen.getByLabelText('印尼文 → 中文')).toBeTruthy();
    expect(screen.getByLabelText('自動偵測')).toBeTruthy();
    expect(screen.getByPlaceholderText(/請輸入要翻譯/)).toBeTruthy();
    expect(screen.getByLabelText('同步到聊天室')).toBeTruthy();
    const submit = screen.getByRole('button', { name: '翻譯' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
  });

  it('空字串送出會被擋下，不呼叫 fetch', async () => {
    render(<InterpreterTextTranslator {...defaultProps()} />);
    const textarea = screen.getByPlaceholderText(/請輸入要翻譯/) as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: '   ' } });
    });
    const submit = screen.getByRole('button', { name: '翻譯' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await act(async () => {
      fireEvent.click(submit);
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('成功翻譯會呼叫 /api/interpreter/text-translate 並透過 publishLocalTextTranslation 廣播', async () => {
    fetchMock.mockResolvedValueOnce(
      makeFetchResponse({
        translatedText: 'Hari ini ada rapat.',
        detectedSourceLanguage: 'zh-TW',
        latencyMs: 800,
      }),
    );

    render(<InterpreterTextTranslator {...defaultProps()} />);
    const textarea = screen.getByPlaceholderText(/請輸入要翻譯/) as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: '今天有會議' } });
    });
    const submit = screen.getByRole('button', { name: '翻譯' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(submit);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('/api/interpreter/text-translate');
    const requestInit = init as RequestInit;
    expect(requestInit.method).toBe('POST');
    const sentBody = JSON.parse(String(requestInit.body)) as Record<string, unknown>;
    expect(sentBody.sourceText).toBe('今天有會議');
    expect(sentBody.targetLanguage).toBe('id-ID');
    expect(sentBody.sourceLanguage).toBe('zh-TW');
    expect(sentBody.roomId).toBe('demo-room');

    expect(publishLocalTextTranslationMock).toHaveBeenCalledTimes(1);
    const broadcast = publishLocalTextTranslationMock.mock.calls[0]![0];
    expect(broadcast.translatedText).toBe('Hari ini ada rapat.');
    expect(broadcast.detectedSourceLanguage).toBe('zh-TW');
    expect(broadcast.targetLanguage).toBe('id-ID');
    expect(broadcast.sourceLanguage).toBe('zh-TW');

    expect(sendMock).not.toHaveBeenCalled();
    expect((textarea as HTMLTextAreaElement).value).toBe('');
  });

  it('「同步到聊天室」勾選會額外呼叫 useChat.send（包含原文與翻譯）', async () => {
    fetchMock.mockResolvedValueOnce(
      makeFetchResponse({
        translatedText: 'Halo',
        detectedSourceLanguage: 'zh-TW',
        latencyMs: 400,
      }),
    );

    render(<InterpreterTextTranslator {...defaultProps()} />);
    const textarea = screen.getByPlaceholderText(/請輸入要翻譯/) as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: '你好' } });
      fireEvent.click(screen.getByLabelText('同步到聊天室'));
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '翻譯' }));
    });

    expect(sendMock).toHaveBeenCalledTimes(1);
    const sentMessage = sendMock.mock.calls[0]![0];
    expect(sentMessage).toContain('Halo');
    expect(sentMessage).toContain('你好');
  });

  it('伺服器回 503 openai_key_missing 顯示中文錯誤並包含 error code', async () => {
    fetchMock.mockResolvedValueOnce(
      makeFetchResponse({ error: 'openai_key_missing' }, { status: 503 }),
    );

    render(<InterpreterTextTranslator {...defaultProps()} />);
    const textarea = screen.getByPlaceholderText(/請輸入要翻譯/) as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: '你好' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '翻譯' }));
    });

    const errorBox = screen.getByRole('alert');
    expect(errorBox.textContent).toMatch(/翻譯失敗/);
    expect(errorBox.textContent).toContain('openai_key_missing');
    expect(publishLocalTextTranslationMock).not.toHaveBeenCalled();
  });

  it('翻譯方向切換為「印尼文 → 中文」會送 sourceLanguage=id-ID, targetLanguage=zh-TW', async () => {
    fetchMock.mockResolvedValueOnce(
      makeFetchResponse({
        translatedText: '你好',
        detectedSourceLanguage: 'id-ID',
        latencyMs: 700,
      }),
    );
    render(<InterpreterTextTranslator {...defaultProps()} />);

    await act(async () => {
      fireEvent.click(screen.getByLabelText('印尼文 → 中文'));
    });
    const textarea = screen.getByPlaceholderText(/請輸入要翻譯/) as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: 'Halo' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '翻譯' }));
    });

    const sentBody = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body)) as Record<
      string,
      unknown
    >;
    expect(sentBody.sourceLanguage).toBe('id-ID');
    expect(sentBody.targetLanguage).toBe('zh-TW');
  });

  it('翻譯方向切換為「自動偵測」會送 sourceLanguage=auto，並依 detectedSourceLanguage 決定 targetLanguage', async () => {
    fetchMock.mockResolvedValueOnce(
      makeFetchResponse({
        translatedText: '你好',
        detectedSourceLanguage: 'id-ID',
        latencyMs: 700,
      }),
    );
    render(<InterpreterTextTranslator {...defaultProps()} />);

    await act(async () => {
      fireEvent.click(screen.getByLabelText('自動偵測'));
    });
    const textarea = screen.getByPlaceholderText(/請輸入要翻譯/) as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: 'Halo' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '翻譯' }));
    });

    const sentBody = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body)) as Record<
      string,
      unknown
    >;
    expect(sentBody.sourceLanguage).toBe('auto');

    const broadcast = publishLocalTextTranslationMock.mock.calls[0]![0];
    expect(broadcast.sourceLanguage).toBe('auto');
    expect(broadcast.detectedSourceLanguage).toBe('id-ID');
    expect(broadcast.targetLanguage).toBe('zh-TW');
  });

  it('傳入 textEntries 時會把訊息渲染出來', () => {
    const entries: TextTranslationEntry[] = [
      {
        id: 't1',
        roomId: 'demo-room',
        speakerId: 'self',
        speakerName: '我',
        sourceLanguage: 'zh-TW',
        targetLanguage: 'id-ID',
        detectedSourceLanguage: 'zh-TW',
        sourceText: '你好',
        translatedText: 'Halo',
        latencyMs: 800,
        createdAt: Date.now(),
        type: 'text',
      },
    ];
    render(<InterpreterTextTranslator {...defaultProps({ textEntries: entries })} />);
    expect(screen.getByText('你好')).toBeTruthy();
    expect(screen.getByText('Halo')).toBeTruthy();
  });
});
