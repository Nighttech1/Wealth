import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../models/budget.dart';
import '../services/app_state.dart';
import '../theme/luminous_colors.dart';
import '../widgets/glass_panel.dart';

class BudgetScreen extends StatefulWidget {
  const BudgetScreen({
    super.key,
    required this.state,
    this.scenarioId,
    this.inScenarioMode = false,
  });

  final AppState state;
  final String? scenarioId;
  final bool inScenarioMode;

  @override
  State<BudgetScreen> createState() => _BudgetScreenState();
}

class _BudgetScreenState extends State<BudgetScreen> {
  BudgetData? _data;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant BudgetScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.scenarioId != widget.scenarioId) _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final d = await widget.state.api.fetchBudget(
        scenarioId: widget.scenarioId,
      );
      if (mounted) setState(() => _data = d);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmt(double v) => v.toStringAsFixed(0);

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!, style: const TextStyle(color: LuminousColors.error)),
            const SizedBox(height: 12),
            ElevatedButton(onPressed: _load, child: const Text('Повторить')),
          ],
        ),
      );
    }
    final d = _data!;
    final maxFlow = (d.income30d > d.expense30d ? d.income30d : d.expense30d)
        .clamp(1.0, double.infinity);

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (!widget.inScenarioMode)
            Text('БЮДЖЕТ', style: Theme.of(context).textTheme.headlineMedium),
          if (!widget.inScenarioMode)
            Text(
              'Денежные потоки за 30 дней',
              style: Theme.of(context).textTheme.titleMedium,
            ),
          const SizedBox(height: 16),
          GlassPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _row('Доходы', d.income30d, d.currency, LuminousColors.secondaryFixedDim),
                const SizedBox(height: 12),
                _row('Расходы', d.expense30d, d.currency, LuminousColors.tertiaryFixedDim),
                const Divider(height: 24, color: LuminousColors.outlineVariant),
                _row(
                  'Остаток',
                  d.balance30d,
                  d.currency,
                  d.balance30d >= 0
                      ? LuminousColors.primaryFixed
                      : LuminousColors.error,
                  large: true,
                ),
                const SizedBox(height: 16),
                _bar('Доход', d.income30d / maxFlow, LuminousColors.secondaryFixedDim),
                const SizedBox(height: 8),
                _bar('Расход', d.expense30d / maxFlow, LuminousColors.tertiaryFixedDim),
                const SizedBox(height: 12),
                Text(
                  'Операций за период: ${d.transactionsCount}',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                if (d.scenarioApplied) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Применён сценарий (overlay на будущие месяцы)',
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          color: LuminousColors.primaryFixedDim,
                        ),
                  ),
                ],
              ],
            ),
          ),
          if (d.cashflowForecast.isNotEmpty) ...[
            const SizedBox(height: 16),
            GlassPanel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Прогноз по месяцам', style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: 8),
                  ...d.cashflowForecast.take(8).map(
                        (p) => Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: Row(
                            children: [
                              SizedBox(
                                width: 72,
                                child: Text(
                                  p.period,
                                  style: GoogleFonts.jetBrainsMono(fontSize: 12),
                                ),
                              ),
                              Expanded(
                                child: Text(
                                  p.isFact ? 'факт' : 'прогноз',
                                  style: TextStyle(
                                    color: p.isFact
                                        ? LuminousColors.outline
                                        : LuminousColors.secondaryFixedDim,
                                    fontSize: 11,
                                  ),
                                ),
                              ),
                              Text(
                                '+${_fmt(p.income)} / −${_fmt(p.expense)}',
                                style: GoogleFonts.jetBrainsMono(fontSize: 12),
                              ),
                            ],
                          ),
                        ),
                      ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _row(String label, double value, String currency, Color color, {bool large = false}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: Theme.of(context).textTheme.bodyLarge),
        Text(
          '${_fmt(value)} $currency',
          style: GoogleFonts.jetBrainsMono(
            fontSize: large ? 22 : 14,
            color: color,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }

  Widget _bar(String label, double ratio, Color color) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 4),
        ClipRRect(
          borderRadius: BorderRadius.circular(2),
          child: LinearProgressIndicator(
            value: ratio.clamp(0.0, 1.0),
            minHeight: 8,
            backgroundColor: LuminousColors.surfaceContainer,
            color: color,
          ),
        ),
      ],
    );
  }
}
