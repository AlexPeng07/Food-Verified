export interface VisionStatusPayload {
  configured: boolean
  provider: string
}

export function visionStatus(env?: Record<string, string | undefined>): VisionStatusPayload

export function handleVision(
  req: unknown,
  res: unknown,
  env?: Record<string, string | undefined>,
): Promise<void>

export const __test__: {
  parseModelContent: (content: unknown) => Record<string, unknown> | null
  validateImages: (body: unknown) => { images?: { slot: string; dataUrl: string }[]; error?: string }
  visionStatus: (env?: Record<string, string | undefined>) => VisionStatusPayload
  SYSTEM_PROMPT: string
}
