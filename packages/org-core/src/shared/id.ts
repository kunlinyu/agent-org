// shared/id：生成可读有序的 id（本地时间，毫秒防碰撞）。
export function generateId(prefix: string, date: Date): string {
  const p = (n: number, w: number): string => String(n).padStart(w, '0')
  return [
    prefix,
    '-',
    p(date.getFullYear(), 4),
    p(date.getMonth() + 1, 2),
    p(date.getDate(), 2),
    'T',
    p(date.getHours(), 2),
    p(date.getMinutes(), 2),
    p(date.getSeconds(), 2),
    p(date.getMilliseconds(), 3),
  ].join('')
}
