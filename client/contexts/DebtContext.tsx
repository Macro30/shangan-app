import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as Crypto from 'expo-crypto';
import type { AppSettings, Debt, Payment } from '@/types';
import {
  DEFAULT_SETTINGS,
  storage,
} from '@/utils/storage';
import { r2 } from '@/utils/money';
import { scheduleAllReminders } from '@/utils/notifications';
import { splitPaymentInterest } from '@/utils/payoff';

interface DebtContextType {
  debts: Debt[];
  payments: Payment[];
  settings: AppSettings;
  isLoading: boolean;
  addDebt: (d: Omit<Debt, 'id' | 'createdAt'>) => void;
  updateDebt: (d: Debt) => void;
  deleteDebt: (id: string) => void;
  addPayment: (p: Omit<Payment, 'id' | 'createdAt'>) => void;
  updatePayment: (p: Payment) => void;
  deletePayment: (id: string) => void;
  updateSettings: (s: Partial<AppSettings>) => void;
  restoreAll: (debts: Debt[], payments: Payment[], settings: AppSettings) => void;
}

const DebtContext = createContext<DebtContextType | undefined>(undefined);

export const DebtProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const debtsRef = useRef<Debt[]>([]);
  debtsRef.current = debts;

  // 首次加载
  useEffect(() => {
    (async () => {
      const [d, p, s] = await Promise.all([
        storage.loadDebts(),
        storage.loadPayments(),
        storage.loadSettings(),
      ]);
      setDebts(d);
      setPayments(
        p.sort((a, b) => (a.date < b.date ? 1 : -1))
      );
      setSettings(s);
      setIsLoading(false);
    })();
  }, []);

  const persistDebts = (next: Debt[]) => {
    setDebts(next);
    storage.saveDebts(next);
  };
  const persistPayments = (next: Payment[]) => {
    const sorted = [...next].sort((a, b) => (a.date < b.date ? 1 : -1));
    setPayments(sorted);
    storage.savePayments(sorted);
  };
  const persistSettings = (next: AppSettings) => {
    setSettings(next);
    storage.saveSettings(next);
  };

  // 债务/设置变化后重排提醒
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => {
      scheduleAllReminders(debtsRef.current.filter((x) => x.remindEnabled));
    }, 400);
    return () => clearTimeout(timer);
  }, [debts, settings, isLoading]);

  const addDebt: DebtContextType['addDebt'] = (d) => {
    const debt: Debt = {
      ...d,
      id: Crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    persistDebts([...debts, debt]);
  };

  const updateDebt: DebtContextType['updateDebt'] = (debt) => {
    const orig = debts.find((x) => x.id === debt.id);
    const originalPrincipal =
      orig && orig.originalPrincipal ? orig.originalPrincipal : debt.principal;
    persistDebts(
      debts.map((x) =>
        x.id === debt.id
          ? { ...debt, originalPrincipal: Math.max(originalPrincipal, debt.principal) }
          : x
      )
    );
  };

  const deleteDebt: DebtContextType['deleteDebt'] = (id) => {
    persistDebts(debts.filter((x) => x.id !== id));
    persistPayments(payments.filter((p) => p.debtId !== id));
  };

  /** 该债务在指定日期之前最近一次还款日期（用于利息拆分） */
  const previousPaymentDate = (debtId: string, beforeDate: string): string | null => {
    let last: string | null = null;
    for (const p of payments) {
      if (p.debtId === debtId && p.date < beforeDate && (!last || p.date > last)) {
        last = p.date;
      }
    }
    return last;
  };

  const addPayment: DebtContextType['addPayment'] = (p) => {
    const debt = debts.find((d) => d.id === p.debtId);
    const principal = debt?.principal ?? 0;
    const annualRate = debt?.annualRate ?? 0;
    const lastPayDate = previousPaymentDate(p.debtId, p.date) ?? debt?.startDate ?? p.date;
    const split = splitPaymentInterest(principal, annualRate, p.amount, lastPayDate, p.date);
    const rec: Payment = {
      ...p,
      interest: split.interest,
      id: Crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    persistPayments([...payments, rec]);
    // 扣减对应债务剩余本金（仅本金部分）
    persistDebts(
      debts.map((d) =>
        d.id === p.debtId
          ? { ...d, principal: r2(Math.max(0, d.principal - split.principal)) }
          : d
      )
    );
  };

  const updatePayment: DebtContextType['updatePayment'] = (rec) => {
    const old = payments.find((x) => x.id === rec.id);
    if (!old) {
      persistPayments(payments.map((x) => (x.id === rec.id ? rec : x)));
      return;
    }
    const debt = debts.find((d) => d.id === rec.debtId);
    const oldPrincipalBack = r2(old.amount - (old.interest ?? 0));
    // 先退回旧记录的本金部分，再按新记录重新拆分
    const basePrincipal = r2((debt?.principal ?? 0) + oldPrincipalBack);
    const lastPayDate = previousPaymentDate(rec.debtId, rec.date) ?? debt?.startDate ?? rec.date;
    const split = splitPaymentInterest(
      basePrincipal,
      debt?.annualRate ?? 0,
      rec.amount,
      lastPayDate,
      rec.date
    );
    const next: Payment = { ...rec, interest: split.interest };
    persistPayments(payments.map((x) => (x.id === rec.id ? next : x)));
    const newPrincipal = r2(
      basePrincipal - split.principal
    );
    persistDebts(
      debts.map((d) =>
        d.id === rec.debtId ? { ...d, principal: Math.max(0, newPrincipal) } : d
      )
    );
  };

  const deletePayment: DebtContextType['deletePayment'] = (id) => {
    const rec = payments.find((x) => x.id === id);
    persistPayments(payments.filter((x) => x.id !== id));
    if (rec) {
      const back = r2(rec.amount - (rec.interest ?? 0));
      persistDebts(
        debts.map((d) =>
          d.id === rec.debtId
            ? { ...d, principal: r2(d.principal + back) }
            : d
        )
      );
    }
  };

  const updateSettings: DebtContextType['updateSettings'] = (s) => {
    persistSettings({ ...settings, ...s });
  };

  const restoreAll: DebtContextType['restoreAll'] = (ds, ps, st) => {
    persistDebts(ds);
    persistPayments(ps);
    persistSettings(st);
  };

  const value = useMemo<DebtContextType>(
    () => ({
      debts,
      payments,
      settings,
      isLoading,
      addDebt,
      updateDebt,
      deleteDebt,
      addPayment,
      updatePayment,
      deletePayment,
      updateSettings,
      restoreAll,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [debts, payments, settings, isLoading]
  );

  return <DebtContext.Provider value={value}>{children}</DebtContext.Provider>;
};

export function useDebts(): DebtContextType {
  const ctx = useContext(DebtContext);
  if (!ctx) throw new Error('useDebts must be used within DebtProvider');
  return ctx;
}