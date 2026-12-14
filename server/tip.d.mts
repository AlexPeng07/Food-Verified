export function handleTip(
  req: unknown,
  res: unknown,
  env?: Record<string, string | undefined>,
): Promise<void>

export interface TipPayload {
  text: string
  pose: string
  cta: string
  to: string
}

export const __test__: {
  validateTipBody: (body: unknown) => { role?: 'user' | 'merchant'; path?: string; facts?: string; refresh?: boolean; error?: string }
  validateTipOutput: (raw: unknown, role: 'user' | 'merchant', path: string, fallback: TipPayload) => TipPayload
  fallbackTip: (role: 'user' | 'merchant', path: string, facts?: string) => TipPayload
  buildTipMessages: (args: { role: 'user' | 'merchant'; path: string; facts?: string }) => { role: string; content: string }[]
  ALLOWED_POSES: string[]
  ALLOWED_ROUTES: Record<'user' | 'merchant', [string, string][]>
  TIP_SYSTEM_PROMPT: string
  handleTip: typeof handleTip
}
