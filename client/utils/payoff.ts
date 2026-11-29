import dayjs from 'dayjs';
import type { Debt, MonthRow, PayoffResult, Strategy } from '@/types';
import { r2 } from './money';

const EPS = 0.009;

/** 月利率（年化% → 月利率小数） */
export function monthlyRateOf(annualRatePercent: number): number {
  return annualRatePercent / 100 / 12;
}

/** 等额本息月供：本金、年化（%）、期数 */
export function amortMonthly(principal: number, annualRate: number, terms: number): number {
  if (terms <= 0 || principal <= 0) return 0;
  const r = monthlyRateOf(annualRate);
  if (r === 0) return r2(principal / terms);
  const factor = Math.pow(1 + r, terms);
  return r2((principal * r * factor) / (factor - 1));
}

/** 单笔债务的按月固定月供（基于初始本金/利率/期数） */
export function debtMonthly(d: Debt): number {
  return amortMonthly(d.originalPrincipal || d.principal, d.annualRate, d.terms || 12);
}

export interface AmortRow {
  period: number;
  total: number;
  interest: number;
  principal: number;
  balanceAfter: number;
}

/** 生成逐期摊销明细（等额本息，共 terms 期，末期修正尾差） */
export function buildAmortization(
  principal: number,
  annualRate: number,
  terms: number
): AmortRow[] {
  const rows: AmortRow[] = [];
  if (terms <= 0 || principal <= 0) return rows;
  const r = monthlyRateOf(annualRate);
  const pay = amortMonthly(principal, annualRate, terms);
  let balance = principal;
  for (let p = 1; p <= terms; p++) {
    const interest = r2(balance * r);
    let prin = r2(pay - interest);
    if (p === terms) prin = balance;
    const total = r2(prin + interest);
    balance = r2(balance - prin);
    rows.push({ period: p, total, interest, principal: prin, balanceAfter: Math.max(0, balance) });
  }
  return rows;
}

/** 按期数计的总利息 */
export function amortTotalInterest(principal: number, annualRate: number, terms: number): number {
  const rows = buildAmortization(principal, annualRate, terms);
  return r2(rows.reduce((s, x) => s + x.interest, 0));
}

/** 以固定月供还清某本金所需的信息（用于单笔债务剩余利息/提前还款测算） */
export function simulateFixed(
  principal: number,
  annualRate: number,
  payment: number
): { totalInterest: number; months: number } {
  if (principal <= EPS) return { totalInterest: 0, months: 0 };
  const r = monthlyRateOf(annualRate);
  const pay = Math.max(payment, 0.01);
  let remaining = principal;
  let totalInterest = 0;
  let months = 0;
  for (let m = 1; m <= 720; m++) {
    const interest = r2(remaining * r);
    totalInterest += interest;
    remaining -= pay - interest;
    months = m;
    if (remaining <= EPS) break;
  }
  if (remaining > EPS) {
    // 720 期仍还不完：按 pay 不足说明，返回估算值
    return { totalInterest: r2(totalInterest + remaining), months: 0 };
  }
  return { totalInterest: r2(totalInterest), months };
}

/**
 * 模拟还款计划：给定预算 + 策略，逐月分配还款。
 *
 * 规则：
 * - 每笔债务按「等额本息月供」作为当期固定应还
 * - 每月先保证所有活跃债务的当期月供（利息+本金）
 * - 剩余预算按策略（雪球=余额小优先 / 雪崩=利率高优先）追加到某一笔债务本金
 * - 债务结清后其月供自然释放为额外预算（雪球/雪崩效应）
 * - 预算不足以覆盖所有月供时标记 unpayable
 */
export function simulatePayoff(
  debts: Debt[],
  monthlyBudget: number,
  strategy: Strategy = 'avalanche'
): PayoffResult {
  const active = debts.filter((d) => d.principal > EPS);
  const months: MonthRow[] = [];
  let totalInterest = 0;
  let totalPaymentSum = 0;
  let monthsToPayoff = 0;
  let unpayable = false;

  if (active.length === 0) {
    return {
      months,
      totalInterest: 0,
      totalPayment: 0,
      monthsToPayoff: 0,
      unpayable: false,
    };
  }

  const remaining: Record<string, number> = {};
  active.forEach((d) => (remaining[d.id] = d.principal));

  const isActive = (d: Debt) => remaining[d.id] > EPS;

  const priorityOrder = (): Debt[] => {
    const list = active.filter(isActive);
    if (strategy === 'snowball') {
      list.sort((a, b) =>
        remaining[a.id] - remaining[b.id] !== 0
          ? remaining[a.id] - remaining[b.id]
          : b.annualRate - a.annualRate
      );
    } else {
      list.sort((a, b) => b.annualRate - a.annualRate);
    }
    return list;
  };

  const baseDate = active.length
    ? dayjs(Math.min(...active.map((d) => dayjs(d.startDate).valueOf())))
    : dayjs();

  for (let m = 1; m <= 720; m++) {
    const order = priorityOrder();
    if (order.length === 0) {
      monthsToPayoff = m - 1;
      break;
    }

    // 当期固定月供总和
    const dueSum = order.reduce(
      (s, d) => s + Math.min(debtMonthly(d), remaining[d.id] + remaining[d.id] * monthlyRateOf(d.annualRate)),
      0
    );
    if (monthlyBudget > 0 && monthlyBudget < dueSum) {
      unpayable = true;
      monthsToPayoff = 0;
      break;
    }

    let avail = monthlyBudget > 0 ? monthlyBudget : dueSum;
    const rowMap: Record<string, MonthRow['rows'][number]> = {};
    let monthInterest = 0;
    let monthPrincipal = 0;
    let monthPayment = 0;

    // 阶段1：当期月供（利息+本金）
    for (const d of order) {
      const rate = monthlyRateOf(d.annualRate);
      const interest = remaining[d.id] * rate;
      totalInterest += interest;
      monthInterest += interest;
      const afford = Math.min(debtMonthly(d), remaining[d.id] + interest);
      const pay = Math.min(afford, avail);
      const intPart = Math.min(interest, pay);
      const prinPart = pay - intPart;
      remaining[d.id] -= prinPart;
      avail -= pay;
      monthPrincipal += prinPart;
      monthPayment += pay;
      rowMap[d.id] = {
        debtId: d.id,
        name: d.name,
        payment: r2(pay),
        principal: r2(prinPart),
        interest: r2(intPart),
        balanceAfter: r2(remaining[d.id]),
      };
    }

    // 阶段2：剩余预算按策略追加本金
    for (const d of order) {
      if (avail <= EPS) break;
      const cap = remaining[d.id];
      if (cap <= EPS) continue;
      const extra = Math.min(avail, cap);
      avail -= extra;
      remaining[d.id] -= extra;
      monthPrincipal += extra;
      monthPayment += extra;
      const r = rowMap[d.id];
      if (r) {
        r.principal = r2(r.principal + extra);
        r.payment = r2(r.payment + extra);
        r.balanceAfter = r2(remaining[d.id]);
      }
    }

    totalPaymentSum += monthPayment;
    months.push({
      monthIndex: m,
      monthLabel: baseDate.add(m - 1, 'month').format('YYYY-MM'),
      totalPayment: r2(monthPayment),
      totalPrincipal: r2(monthPrincipal),
      totalInterest: r2(monthInterest),
      rows: order.map((d) => rowMap[d.id]),
    });
  }

  if (monthsToPayoff === 0 && !unpayable) {
    const order = priorityOrder();
    monthsToPayoff = order.length > 0 ? 0 : months.length;
  }

  return {
    months,
    totalInterest: r2(totalInterest),
    totalPayment: r2(totalPaymentSum),
    monthsToPayoff,
    unpayable,
  };
}

/** 两个日期之间经过的月数（小数） */
export function monthsBetween(dateA: string, dateB: string): number {
  const a = dayjs(dateA);
  const b = dayjs(dateB);
  if (!a.isValid() || !b.isValid()) return 0;
  if (b.isBefore(a)) return 0;
  return Math.max(0, b.diff(a, 'month', true));
}

/**
 * 拆分一笔还款为本金与利息：
 * 从「上次还款日（或起始日）」到本次还款日按剩余本金×月利率计息，
 * 先抵扣利息，剩余计入本金 —— 只有实际还款发生才把利息计入「累计已付利息」。
 */
export function splitPaymentInterest(
  principal: number,
  annualRate: number,
  amount: number,
  lastDate: string | null,
  payDate: string
): { interest: number; principal: number } {
  const amt = Math.max(0, amount);
  if (amt <= 0) return { interest: 0, principal: 0 };
  const elapsed = monthsBetween(lastDate || payDate, payDate);
  const accrued = r2(Math.max(0, principal) * monthlyRateOf(annualRate) * elapsed);
  const interest = r2(Math.min(accrued, amt));
  return { interest, principal: r2(amt - interest) };
}

/** 从开始日期到当前经过的月数 */
export function monthsElapsed(startDate: string, now = new Date()): number {
  const start = dayjs(startDate);
  if (!start.isValid()) return 0;
  const end = dayjs(now);
  return Math.max(0, end.diff(start.startOf('month'), 'month') + 1);
}