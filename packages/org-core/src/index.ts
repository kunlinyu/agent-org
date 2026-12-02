// org-core：Host 插件入口。
// Step 2：绑定 adapter 收口层，为 Step 4+ 的 roster/requests/tools 提供底座。
import { bindAdapters, type Adapters } from './adapter/index.js'

export function apply(ctx: unknown, _config: unknown): void {
  const adapters: Adapters = bindAdapters(ctx)
  // Step 4 起在此激活 roster、requests、tools、gates 等模块，注入 adapters。
  void adapters
}
