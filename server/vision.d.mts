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

export function transcribeImages(
  images: { slot: string; dataUrl: string }[],
  env?: Record<string, string | undefined>,
  options?: { promptText?: string },
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string; status?: number }>

export const __test__: {
  parseModelContent: (content: unknown) => Record<string, unknown> | null
  validateImages: (body: unknown) => { images?: { slot: string; dataUrl: string }[]; error?: string }
  visionStatus: (env?: Record<string, string | undefined>) => VisionStatusPayload
  SYSTEM_PROMPT: string
}
