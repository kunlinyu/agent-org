// discussion/types：深谈（fork 顾问）工具入参 + 结果。
export interface ConsultArgs {
  /** 讨论主题（一句话）。 */
  topic: string
}

export interface ServiceResult {
  ok: boolean
  advisorId?: string
  message?: string
  error?: string
}
