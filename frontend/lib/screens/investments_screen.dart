import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../models/investments.dart';
import '../services/app_state.dart';
import '../theme/luminous_colors.dart';
import '../widgets/glass_panel.dart';

class InvestmentsScreen extends StatefulWidget {
  const InvestmentsScreen({
    super.key,
    required this.state,
    this.scenarioId,
    this.inScenarioMode = false,
    this.title = 'ИНВЕСТИЦИИ',
  });

  final AppState state;
  final String? scenarioId;
  final bool inScenarioMode;
  final String title;

  @override
  State<InvestmentsScreen> createState() => _InvestmentsScreenState();
}

class _InvestmentsScreenState extends State<InvestmentsScreen> {
  InvestmentsData? _data;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant InvestmentsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.scenarioId != widget.scenarioId) _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final d = await widget.state.api.fetchInvestments(
        scenarioId: widget.scenarioId,
      );
      if (mounted) setState(() => _data = d);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmt(double v) {
    if (v.abs() >= 1e6) return '${(v / 1e6).toStringAsFixed(2)} млн';
    if (v.abs() >= 1e3) return '${(v / 1e3).toStringAsFixed(1)} тыс';
    return v.toStringAsFixed(0);
  }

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
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (!widget.inScenarioMode)
            Text(widget.title, style: Theme.of(context).textTheme.headlineMedium),
          if (!widget.inScenarioMode)
            Text(
              'Ценные бумаги и портфель',
              style: Theme.of(context).textTheme.titleMedium,
            ),
          const SizedBox(height: 16),
          GlassPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('ПОРТФЕЛЬ', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                Text(
                  '${_fmt(d.totalValue)} ${d.currency}',
                  style: GoogleFonts.jetBrainsMono(
                    fontSize: 28,
                    color: LuminousColors.primaryFixedDim,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text('${d.count} позиций', style: Theme.of(context).textTheme.bodyMedium),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (d.items.isEmpty)
            GlassPanel(
              child: Text(
                'Инвестиционных активов нет. Добавьте актив с типом securities и полем value в meta.',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
            )
          else
            ...d.items.map(
              (a) => Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: GlassPanel(
                  child: Row(
                    children: [
                      Icon(Icons.candlestick_chart,
                          color: LuminousColors.primaryFixedDim, size: 28),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(a.name, style: Theme.of(context).textTheme.bodyLarge),
                            Text(
                              'SECURITIES',
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ],
                        ),
                      ),
                      if (a.meta['value'] != null)
                        Text(
                          '${_fmt((a.meta['value'] as num).toDouble())} ${d.currency}',
                          style: GoogleFonts.jetBrainsMono(
                            color: LuminousColors.secondaryFixedDim,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
