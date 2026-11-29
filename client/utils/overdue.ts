import dayjs from 'dayjs';
import type { Debt, Payment } from '@/types';

export interface OverdueInfo {
  /** 是否已逾期 */
  overdue: boolean;
  /** 逾期天数（0 表示刚到期当天，未计入逾期） */
  days: number;
  /** 最近一个到期日（YYYY-MM-DD） */
  dueDate: string;
}

const EPS = 0.009;

/**
 * 判断一笔活跃债务是否「到期未还」。
 *
 * 规则：
 * - 债务已结清（剩余本金≈0）不判定逾期
 * - 取最近一个到期日（按还款日 dueDay，不足月的日期钳制到月末）
 * - 到期日次日仍未录入任何还款记录 → 逾期，逾期天数 = 今天 - 到期日
 * - 仅做警示，不计算罚息
 */
export function debtOverdue(debt: Debt, payments: Payment[], now = dayjs()): OverdueInfo | null {
  if (debt.principal <= EPS) return null;

  const today = now.startOf('day');
  const dueDay = Math.min(Math.max(Math.round(debt.dueDay), 1), 28);
  // 本月的还款日：今天还没到还款日 → 用上月；否则用本月
  const dueMonth = today.date() >= dueDay ? today : today.subtract(1, 'month');
  const lastDue = dueMonth.date(Math.min(dueDay, dueMonth.daysInMonth())).startOf('day');
  const dueDateStr = lastDue.format('YYYY-MM-DD');

  // 该到期日之后（含当天）有还款记录 → 本期已还
  const hasPaid = payments.some(
    (p) => p.debtId === debt.id && dayjs(p.date).format('YYYY-MM-DD') >= dueDateStr
  );
  if (hasPaid) return { overdue: false, days: 0, dueDate: dueDateStr };

  const days = today.diff(lastDue, 'day');
  return { overdue: days > 0, days: Math.max(0, days), dueDate: dueDateStr };
}