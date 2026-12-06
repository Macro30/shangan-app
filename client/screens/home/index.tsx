import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  RefreshControl,
} from 'react-native';
import dayjs from 'dayjs';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome6 } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { Screen } from '@/components/Screen';
import {
  Card,
  Money,
  EmptyState,
  ProgressBar,
  IconBadge,
  PALETTE,
  chartOrder,
} from '@/components/ui';
import { DonutChart, Legend, BalanceLineChart, BarChart } from '@/components/Charts';
import PaymentFormModal from '@/components/forms/PaymentFormModal';
import { useDebts } from '@/contexts/DebtContext';
import { useSafeRouter } from '@/hooks/useSafeRouter';
import { simulatePayoff, debtMonthly, monthlyRateOf } from '@/utils/payoff';
import { debtOverdue } from '@/utils/overdue';
import { r2, fmtMoney } from '@/utils/money';
import type { Debt } from '@/types';

const DEBT_TYPE_ICON: Record<string, string> = {
  信用卡: 'credit-card',
  网贷: 'mobile-screen',
  消费分期: 'tags',
  房贷: 'house',
  车贷: 'car',
  亲友借款: 'handshake',
  其他: 'circle-dollar',
};

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useSafeRouter();
  const { debts, payments, settings, addPayment } = useDebts();
  const [refreshing, setRefreshing] = useState(false);
  const [payVisible, setPayVisible] = useState(false);
  const [payDebt, setPayDebt] = useState<Debt | null>(null);

  const handlePayNow = (d: Debt) => {
    setPayDebt(d);
    setPayVisible(true);
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 600);
  }, []);

  const today = dayjs();
  const monthKey = today.format('YYYY-MM');

  // 关键指标
  const totalDebt = r2(debts.reduce((s, d) => s + d.principal, 0));
  const monthDue = r2(
    debts.filter((d) => d.principal > 0.009).reduce((s, d) => s + debtMonthly(d), 0)
  );
  const monthPaid = r2(
    payments
      .filter((p) => dayjs(p.date).format('YYYY-MM') === monthKey)
      .reduce((s, p) => s + p.amount, 0)
  );
  // 累计已付利息：只统计已实际归还的利息部分（此前有“未还也算利息”的 bug）
  const paidInterestAcc = r2(payments.reduce((s, p) => s + (p.interest ?? 0), 0));
  const metrics = { totalDebt, monthDue, monthPaid, paidInterest: r2(paidInterestAcc) };

  // 余额曲线（按月供最低值推算）
  const minSum = debts.filter((d) => d.principal > 0.009).reduce((s, d) => s + debtMonthly(d), 0);
  const budget = settings.monthlyBudget > 0 ? settings.monthlyBudget : (minSum > 0 ? minSum : 0);
  const simRes = simulatePayoff(debts, budget, settings.strategy);
  const balances: number[] = [];
  const labels: string[] = [];
  let bal = r2(debts.reduce((s, d) => s + d.principal, 0));
  balances.push(bal);
  labels.push(dayjs().format('YY-MM'));
  for (const m of simRes.months) {
    bal = r2(bal - m.totalPrincipal);
    balances.push(bal);
    labels.push(m.monthLabel.slice(2));
    if (bal <= 0.009) break;
  }
  const curve = { balances, labels };

  // 占比
  const shareSegments = useMemo(
    () =>
      debts
        .filter((d) => d.principal > 0.009)
        .map((d, i) => ({
          value: d.principal,
          color: chartOrder[i % chartOrder.length],
          label: d.name,
        })),
    [debts]
  );

  // 本月还款构成（应付/已还）
  const compose = useMemo(() => {
    const due = debts
      .filter((d) => d.principal > 0.009)
      .map((d) => ({ label: d.name, value: r2(debtMonthly(d)) }));
    return due;
  }, [debts]);

  // 本月待还清单：逾期项置顶（按逾期天数降序），其余按还款日排序
  const dueList = useMemo(() => {
    return debts
      .filter((d) => d.principal > 0.009)
      .map((d) => ({ debt: d, od: debtOverdue(d, payments) }))
      .sort((a, b) => {
        const ao = a.od?.overdue ? 1 : 0;
        const bo = b.od?.overdue ? 1 : 0;
        if (ao !== bo) return bo - ao;
        if (ao === 1) return (b.od?.days ?? 0) - (a.od?.days ?? 0);
        return a.debt.dueDay - b.debt.dueDay;
      });
  }, [debts, payments]);

  const paidRatio = metrics.monthDue > 0 ? metrics.monthPaid / metrics.monthDue : 1;

  const monthSegments = useMemo(
    () => [
      { value: metrics.monthPaid, color: PALETTE.success, label: '本月已还' },
      { value: Math.max(0, metrics.monthDue - metrics.monthPaid), color: PALETTE.warning, label: '本月待还' },
    ].filter((s) => s.value > 0.009),
    [metrics]
  );

  return (
    <Screen safeAreaEdges={['left', 'right', 'bottom']} >
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Header */}
        <View
          className="px-5 pt-2 pb-6"
          style={{ backgroundColor: PALETTE.primary, borderBottomLeftRadius: 24, borderBottomRightRadius: 24,paddingTop:24 }}
        >
          <View className="flex-row items-center justify-between" style={{paddingTop:10}}>
            <View>
{/*              <View className="flex-row items-center gap-2">
                <Image
                  source={require('@/assets/images/icon.png')}
                  style={{ width: 32, height: 32, borderRadius: 9 }}
                />
                <View>
                  <Text className="text-white text-lg font-bold tracking-wide" style={{ fontFamily: 'Menlo' }}>上岸</Text>
                </View>
              </View>*/}
{/*              <Text className="text-blue-100/80 text-xs mt-2">一步一个脚印，早日上岸</Text>*/}
              <Text className="text-slate-300 text-xs mt-2">总负债（剩余本金）</Text>
              <Text className="text-white text-3xl font-bold mt-1" style={{ fontFamily: 'Menlo' }}>
                ¥{fmtMoney(metrics.totalDebt)}
              </Text>
            </View>
            <View className="h-11 w-11 rounded-2xl items-center justify-center" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}>
              <FontAwesome6 name="wallet" size={22} color="#fff" />
            </View>
          </View>
          <View className="flex-row mt-4 gap-3">
            <View className="flex-1 rounded-xl p-3" style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
              <Text className="text-slate-300 text-xs">本月应还</Text>
              <Text className="text-white text-lg font-semibold mt-1" style={{ fontFamily: 'Menlo' }}>¥{fmtMoney(metrics.monthDue)}</Text>
            </View>
            <View className="flex-1 rounded-xl p-3" style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
              <Text className="text-slate-300 text-xs">本月已还</Text>
              <Text className="text-emerald-300 text-lg font-semibold mt-1" style={{ fontFamily: 'Menlo' }}>¥{fmtMoney(metrics.monthPaid)}</Text>
            </View>
          </View>
          <View className="flex-row items-center justify-between mt-4">
            <Text className="text-slate-300 text-xs">本月还款进度</Text>
            <Text className="text-slate-200 text-xs" style={{ fontFamily: 'Menlo' }}>{Math.round(paidRatio * 100)}%</Text>
          </View>
          <View className="mt-2">
            <ProgressBar value={paidRatio} color="#34D399" height={8} />
          </View>
        </View>

        {/* 合并卡：债务笔数 | 策略 */}
        <View className="px-5 mt-4 flex-row gap-3">
          <Card className="flex-1" style={{ padding: 14 }}>
            <View className="flex-row items-center">
              <View className="flex-1 items-center">
                <Text className="text-slate-400 dark:text-slate-400 text-xs">债务笔数</Text>
                <Text className="text-slate-900 dark:text-white text-lg font-bold mt-1" style={{ fontFamily: 'Menlo' }}>
                  {debts.filter((d) => d.principal > 0.009).length} 笔
                </Text>
              </View>
              <View style={{ width: 1, height: 42, backgroundColor: 'rgba(100,116,139,0.25)' }} />
              <TouchableOpacity className="flex-1 items-center" onPress={() => router.navigate('/plan')} activeOpacity={0.7}>
                <Text className="text-slate-400 dark:text-slate-400 text-xs">策略</Text>
                <Text className="text-slate-900 dark:text-white text-lg font-bold mt-1" style={{ fontFamily: 'Menlo' }}>
                  {settings.strategy === 'snowball' ? '雪球法' : '雪崩法'}
                </Text>
              </TouchableOpacity>
            </View>
          </Card>
          <Card className="flex-1" style={{ padding: 14 }}>
            <IconBadge icon="percent" color={PALETTE.danger} size={36} />
            <Text className="text-slate-400 dark:text-slate-400 text-xs mt-2">累计已还利息</Text>
            <Text className="text-slate-900 dark:text-white text-base font-semibold mt-1" style={{ fontFamily: 'Menlo' }}>
              ¥{fmtMoney(metrics.paidInterest)}
            </Text>
          </Card>
        </View>

        {/* 余额下降曲线 */}
        <Card className="mx-5 mt-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-slate-900 dark:text-white text-base font-semibold">负债余额走势</Text>
            <Text className="text-slate-400 text-xs">按当前策略估算</Text>
          </View>
          <View className="mt-3">
            <BalanceLineChart data={curve.balances} labels={curve.labels} />
          </View>
        </Card>

        {/* 占比 + 本月构成 */}
        <View className="px-5 mt-3 gap-3">
          <Card>
            <Text className="text-slate-900 dark:text-white text-base font-semibold mb-2">债务占比</Text>
            {shareSegments.length === 0 ? (
              <EmptyState icon="chart-pie" title="暂无债务数据" hint="添加债务后会在这里展示占比统计" />
            ) : (
              <View className="flex-row items-center">
                <DonutChart segments={shareSegments} size={130} strokeWidth={22} centerLabel="总负债" centerValue={`¥${fmtMoney(metrics.totalDebt)}`} />
                <View className="flex-1 ml-3">
                  {shareSegments.slice(0, 4).map((s, i) => (
                    <View key={i} className="flex-row items-center justify-between py-1">
                      <View className="flex-row items-center flex-1">
                        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: s.color }} />
                        <Text numberOfLines={1} className="ml-2 text-slate-600 dark:text-slate-300 text-sm flex-1">{s.label}</Text>
                      </View>
                      <Text className="font-mono text-slate-800 dark:text-slate-100 text-sm ml-2">{Math.round((s.value / (metrics.totalDebt || 1)) * 100)}%</Text>
                    </View>
                  ))}
                  {shareSegments.length > 4 && (
                    <Text className="text-slate-400 text-xs mt-1">等 {shareSegments.length} 笔…</Text>
                  )}
                </View>
              </View>
            )}
          </Card>

          <Card>
            <Text className="text-slate-900 dark:text-white text-base font-semibold mb-1">本月还款构成</Text>
            <Text className="text-slate-400 dark:text-slate-500 text-xs mb-3">各笔债务按等额本息的每月月供</Text>
            {compose.length === 0 ? (
              <EmptyState icon="chart-column" title="暂无应还债务" />
            ) : (
              <BarChart data={compose} color={PALETTE.accent} />
            )}
            {monthSegments.length > 0 && (
              <View className="mt-3">
                <Legend segments={monthSegments} />
              </View>
            )}
          </Card>
        </View>

        {/* 本月待还清单 */}
        <View className="px-5 mt-4">
          <View className="flex-row items-center justify-between mb-2">
            <Text className="text-slate-900 dark:text-white text-base font-semibold">本月待还</Text>
            <TouchableOpacity onPress={() => router.navigate('/debts')}>
              <Text className="text-blue-600 dark:text-blue-400 text-sm">全部债务 ›</Text>
            </TouchableOpacity>
          </View>
          {dueList.length === 0 ? (
            <Card>
              <EmptyState icon="calendar-check" title="暂无待还债务" hint="当前没有未结清的负债" />
            </Card>
          ) : (
            <View className="gap-2">
              {dueList.map(({ debt: d, od }, i) => {
                // 本月该笔待还：月供（等额本息）拆成本金/利息
                const monthly = debtMonthly(d);
                const paid = payments
                  .filter((p) => p.debtId === d.id && dayjs(p.date).format('YYYY-MM') === monthKey)
                  .reduce((s, p) => s + p.amount, 0);
                const cleared = paid >= monthly - 0.009;
                const remain = Math.max(0, r2(monthly - paid));
                const interest = r2(d.principal * monthlyRateOf(d.annualRate));
                const principalPart = r2(remain >= interest ? remain - interest : 0);
                const interestPart = r2(remain - principalPart);
                const isOver = od?.overdue;
                return (
                  <TouchableOpacity key={d.id} onPress={() => router.navigate('/debt-detail', { id: d.id })} activeOpacity={0.7}>
                    <Card className="flex-row items-center" style={{ padding: 14 }}>
                      <IconBadge icon={DEBT_TYPE_ICON[d.type] || 'circle-dollar'} color={chartOrder[i % chartOrder.length]} size={40} />
                      <View className="flex-1 ml-3">
                        <Text className="text-slate-900 dark:text-white text-base font-semibold">{d.name}</Text>
                        <Text className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
                         还款日 {d.dueDay} 日
                        </Text>
                        {isOver && (
                          <Text className="text-red-500 dark:text-red-400 text-xs font-semibold mt-1">已逾期 {od?.days} 天</Text>
                        )}
                      </View>
                      <View className="items-end ml-2">
                        {cleared ? (
                          <>
                            <Text className="text-emerald-600 dark:text-emerald-400 text-sm font-bold">✓ 已还清</Text>
                            <Text className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">本月已还 ¥{fmtMoney(paid)}</Text>
                          </>
                        ) : (
                          <>
                            {isOver ? (
                              <>
                                <Text className="text-red-500 font-mono text-sm font-bold">待还 ¥{fmtMoney(remain)}</Text>
                                <Text className="text-red-500 font-mono text-xs mt-0.5">请尽快还款</Text>
                              </>
                            ) : (
                              <>
                                <Text className="text-slate-900 dark:text-white font-mono text-sm font-semibold">待还 ¥{fmtMoney(remain)}</Text>
                                <Text className="text-slate-500 dark:text-slate-400 font-mono text-xs mt-0.5">
                                  本金 ¥{fmtMoney(principalPart)} · 利息 ¥{fmtMoney(interestPart)}
                                </Text>
                              </>
                            )}
                            <TouchableOpacity
                              onPress={(e) => {
                                e.stopPropagation();
                                handlePayNow(d);
                              }}
                              className="mt-1.5 px-3 py-1 rounded-lg"
                              style={{ backgroundColor: PALETTE.accent }}
                              activeOpacity={0.8}
                            >
                              <Text className="text-white text-xs font-semibold">立即还款</Text>
                            </TouchableOpacity>
                          </>
                        )}
                      </View>
                    </Card>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
      <PaymentFormModal
        visible={payVisible}
        data={null}
        initDebtId={payDebt?.id}
        onClose={() => setPayVisible(false)}
        onSave={(p) => {
          addPayment(p);
          setPayVisible(false);
          Toast.show({ type: 'success', text1: '还款已记录', text2: `已同步到本月待还与还款记录` });
        }}
      />
    </Screen>
  );
}