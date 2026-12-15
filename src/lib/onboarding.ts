import { readKV, writeKV } from './store'

export type OnboardingRole = 'user' | 'merchant'

/** 引导标记升到 v2：旧版“跳过”不再生效，未完成填写时进入工作台会重新出现引导 */
const ONBOARDING_KEYS: Record<OnboardingRole, string> = {
  user: 'onboarding:user:v2',
  merchant: 'onboarding:merchant:v2',
}

export function isOnboardingDone(role: OnboardingRole): boolean {
  return Boolean(readKV<boolean>(ONBOARDING_KEYS[role], false))
}

export function markOnboardingDone(role: OnboardingRole): void {
  try {
    writeKV(ONBOARDING_KEYS[role], true)
  } catch {
    /* 存储不可用时忽略 */
  }
}
