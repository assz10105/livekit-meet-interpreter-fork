// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DISPLAY_NAME_PREJOIN_SET_EVENT,
  DISPLAY_NAME_UPDATED_EVENT,
  DISPLAY_NAME_UPDATE_FAILED_EVENT,
  emitDisplayNamePreJoinSet,
  emitDisplayNameUpdated,
  emitDisplayNameUpdateFailed,
} from '@/lib/meet/telemetry';

type WindowWithDDLogs = Window & {
  DD_LOGS?: { logger?: { info?: (...args: unknown[]) => void; warn?: (...args: unknown[]) => void } };
};

describe('lib/meet/telemetry', () => {
  beforeEach(() => {
    delete (window as WindowWithDDLogs).DD_LOGS;
  });

  afterEach(() => {
    delete (window as WindowWithDDLogs).DD_LOGS;
    vi.restoreAllMocks();
  });

  it('emitDisplayNameUpdated：console.info 帶 length/source；DD_LOGS info 不帶名稱', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const ddInfo = vi.fn();
    (window as WindowWithDDLogs).DD_LOGS = { logger: { info: ddInfo } };

    emitDisplayNameUpdated({ from: 'old', to: 'new-name', source: 'inline' });

    expect(infoSpy).toHaveBeenCalledWith(
      '[meet] display name updated',
      expect.objectContaining({ from: 'old', to: 'new-name', length: 8, source: 'inline' }),
    );
    expect(ddInfo).toHaveBeenCalledWith(DISPLAY_NAME_UPDATED_EVENT, {
      source: 'inline',
      length: 8,
    });
    const ddArgs = JSON.stringify(ddInfo.mock.calls[0]![1]);
    expect(ddArgs).not.toContain('new-name');
    expect(ddArgs).not.toContain('old');
  });

  it('emitDisplayNameUpdateFailed：console.warn 與 DD_LOGS warn 都帶 source/error，無原始名稱', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ddWarn = vi.fn();
    (window as WindowWithDDLogs).DD_LOGS = { logger: { warn: ddWarn } };

    emitDisplayNameUpdateFailed({ error: 'forbidden', source: 'popover' });

    expect(warnSpy).toHaveBeenCalledWith(
      '[meet] display name update failed',
      expect.objectContaining({ error: 'forbidden', source: 'popover' }),
    );
    expect(ddWarn).toHaveBeenCalledWith(DISPLAY_NAME_UPDATE_FAILED_EVENT, {
      source: 'popover',
      error: 'forbidden',
    });
  });

  it('emitDisplayNamePreJoinSet：source 永遠是 prejoin，attributes 只含 length', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const ddInfo = vi.fn();
    (window as WindowWithDDLogs).DD_LOGS = { logger: { info: ddInfo } };

    emitDisplayNamePreJoinSet({ length: 5 });

    expect(infoSpy).toHaveBeenCalledWith(
      '[meet] display name prejoin set',
      expect.objectContaining({ length: 5, source: 'prejoin' }),
    );
    expect(ddInfo).toHaveBeenCalledWith(DISPLAY_NAME_PREJOIN_SET_EVENT, {
      source: 'prejoin',
      length: 5,
    });
  });

  it('沒有 DD_LOGS 時 console 仍會印，不會崩', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    expect(() =>
      emitDisplayNameUpdated({ from: 'a', to: 'b', source: 'inline' }),
    ).not.toThrow();
    expect(infoSpy).toHaveBeenCalled();
  });
});
