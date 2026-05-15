import { NextResponse } from 'next/server';

import {
  AGENT_ACTIONS,
  detectRuntime,
  performAgentAction,
  type AgentAction,
} from '@/lib/server/interpreterAgentControl';
import { requireOwnerUser } from '@/lib/server/requireOwner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isAgentAction(value: unknown): value is AgentAction {
  return typeof value === 'string' && (AGENT_ACTIONS as readonly string[]).includes(value);
}

export async function GET(request: Request) {
  const owner = await requireOwnerUser(request);
  if (owner instanceof NextResponse) return owner;
  const result = await performAgentAction('status');
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const owner = await requireOwnerUser(request);
  if (owner instanceof NextResponse) return owner;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const action = (body as { action?: unknown } | null)?.action;
  if (!isAgentAction(action)) {
    return NextResponse.json(
      { error: 'invalid_action', allowed: AGENT_ACTIONS, runtime: detectRuntime() },
      { status: 400 },
    );
  }
  const result = await performAgentAction(action);
  return NextResponse.json(result);
}
