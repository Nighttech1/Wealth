class CashflowPoint {
  CashflowPoint({
    required this.period,
    required this.income,
    required this.expense,
    required this.isFact,
  });

  factory CashflowPoint.fromJson(Map<String, dynamic> j) => CashflowPoint(
        period: j['period'] as String,
        income: (j['income'] as num).toDouble(),
        expense: (j['expense'] as num).toDouble(),
        isFact: j['is_fact'] as bool,
      );

  final String period;
  final double income;
  final double expense;
  final bool isFact;
}

class BudgetData {
  BudgetData({
    required this.income30d,
    required this.expense30d,
    required this.balance30d,
    required this.currency,
    required this.transactionsCount,
    this.scenarioApplied = false,
    this.cashflowForecast = const [],
  });

  factory BudgetData.fromJson(Map<String, dynamic> j) => BudgetData(
        income30d: (j['income_30d'] as num?)?.toDouble() ?? 0,
        expense30d: (j['expense_30d'] as num?)?.toDouble() ?? 0,
        balance30d: (j['balance_30d'] as num?)?.toDouble() ?? 0,
        currency: j['currency'] as String? ?? 'RUB',
        transactionsCount: j['transactions_count'] as int? ?? 0,
        scenarioApplied: j['scenario_applied'] as bool? ?? false,
        cashflowForecast: (j['cashflow_forecast'] as List<dynamic>?)
                ?.map((e) => CashflowPoint.fromJson(e as Map<String, dynamic>))
                .toList() ??
            [],
      );

  final double income30d;
  final double expense30d;
  final double balance30d;
  final String currency;
  final int transactionsCount;
  final bool scenarioApplied;
  final List<CashflowPoint> cashflowForecast;
}
