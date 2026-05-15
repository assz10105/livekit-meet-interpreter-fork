import { describe, expect, it } from 'vitest';

import { INTERPRETER_AGENT_PARTICIPANT_IDENTITY, isInterpreterAgentParticipant } from '@/lib/interpreter/messages';

describe('isInterpreterAgentParticipant', () => {
  it('identity 為 translator-agent 時為 true', () => {
    expect(isInterpreterAgentParticipant({ identity: INTERPRETER_AGENT_PARTICIPANT_IDENTITY })).toBe(true);
  });

  it('其他 identity、缺欄位或非物件為 false', () => {
    expect(isInterpreterAgentParticipant({ identity: 'human' })).toBe(false);
    expect(isInterpreterAgentParticipant({})).toBe(false);
    expect(isInterpreterAgentParticipant(null)).toBe(false);
    expect(isInterpreterAgentParticipant(undefined)).toBe(false);
    expect(isInterpreterAgentParticipant('x')).toBe(false);
    expect(isInterpreterAgentParticipant({ identity: 123 })).toBe(false);
  });
});
