import dayjs from 'dayjs';
import type { Debt, Payment } from '@/types';

export interface OverdueInfo {
  /** 是否已逾期 */
  overdue: boolean;
  /** 逾期天数（0 表示今天恰为还款日，不计逾期） */
  days: number;
  /** 最近一个到期日（YYYY-MM-DD） */
  dueDate: string;
}

const EPS = 0.009;

/**
 * 计算某年某月对应的「本期还款日」。
 * 输入为每月第 N 日（N ∈ 1..31）：
 * - 若当月天数不足 N（小月无 31、2 月无 30/31）→ 自动取当月最后一天
 * - 不滚动到下个月（避免日期库默认溢出行为）
 */
function monthDue(year: number, monthIndex: number, n: number): dayjs.Dayjs {
  const monthStart = dayjs(`${year}-${String(monthIndex + 1).padStart(2, '0')}-01`).startOf('month');
  return monthStart.date(Math.min(n, monthStart.daysInMonth())).startOf('day');
}

/**
 * 判断一笔活跃债务是否「到期未还」。
 *
 * 规则：
 * - 债务已结清（剩余本金≈0）不判定逾期
 * - 本月还款日未到 → 回看上一个月的还款日；否则本期还款日 = 本月还款日
 * - 今天 == 还款日：正常，不标记逾期
 * - 今天 > 还款日且该期无还款记录 → 逾期，逾期天数 = 今天 - 还款日
 * - 起始日期未开始（最近到期日早于 startDate）不判定逾期
 * - 仅做警示，不计算罚息
 */
export function debtOverdue(debt: Debt, payments: Payment[], now = dayjs()): OverdueInfo | null {
  if (debt.principal <= EPS) return null;

  const today = now.startOf('day');
  const n = Math.min(31, Math.max(1, Math.round(debt.dueDay)));

  const thisMonthDue = monthDue(today.year(), today.month(), n);
  const lastDue = thisMonthDue.isAfter(today)
    ? monthDue(today.subtract(1, 'month').year(), today.subtract(1, 'month').month(), n)
    : thisMonthDue;

  const dueDateStr = lastDue.format('YYYY-MM-DD');

  // 债务尚未进入首个还款周期（最近到期日早于起始日期）→ 不逾期
  if (debt.startDate && lastDue.isBefore(dayjs(debt.startDate).startOf('day'))) {
    return { overdue: false, days: 0, dueDate: dueDateStr };
  }

  // 该到期日之后（含当天）有还款记录 → 本期已还
  const hasPaid = payments.some(
    (p) => p.debtId === debt.id && dayjs(p.date).format('YYYY-MM-DD') >= dueDateStr
  );
  if (hasPaid) return { overdue: false, days: 0, dueDate: dueDateStr };

  const days = today.diff(lastDue, 'day');
  return { overdue: days > 0, days: Math.max(0, days), dueDate: dueDateStr };
}