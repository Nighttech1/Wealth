import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../models/assets_summary.dart';
import '../services/app_state.dart';
import '../theme/luminous_colors.dart';
import '../widgets/glass_panel.dart';

class AssetsSummaryScreen extends StatefulWidget {
  const AssetsSummaryScreen({
    super.key,
    required this.state,
    this.scenarioId,
    this.inScenarioMode = false,
  });

  final AppState state;
  final String? scenarioId;
  final bool inScenarioMode;

  @override
  State<AssetsSummaryScreen> createState() => _AssetsSummaryScreenState();
}

class _AssetsSummaryScreenState extends State<AssetsSummaryScreen> {
  AssetsSummaryData? _data;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant AssetsSummaryScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.scenarioId != widget.scenarioId) _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final d = await widget.state.api.fetchAssetsSummary(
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
            Text('АКТИВЫ', style: Theme.of(context).textTheme.headlineMedium),
          if (!widget.inScenarioMode)
            Text(
              'Суммарная стоимость портфеля',
              style: Theme.of(context).textTheme.titleMedium,
            ),
          if (widget.inScenarioMode && d.scenarioApplied)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(
                'Данные с учётом правил сценария (overlay на будущее)',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      color: LuminousColors.primaryFixedDim,
                    ),
              ),
            ),
          const SizedBox(height: 16),
          GlassPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('ИТОГО', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                Text(
                  '${_fmt(d.totalValue)} ${d.currency}',
                  style: GoogleFonts.jetBrainsMono(
                    fontSize: 32,
                    color: LuminousColors.primaryFixed,
                    fontWeight: FontWeight.w700,
                    shadows: [
                      Shadow(
                        color: LuminousColors.primaryFixedDim.withValues(alpha: 0.5),
                        blurRadius: 12,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${d.totalAssets} активов',
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (d.byKind.isEmpty)
            GlassPanel(
              child: Text(
                'Активов пока нет. Добавьте через Ingestion API или вручную в БД (поле meta.value).',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
            )
          else
            ...d.byKind.map(
              (k) => Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: GlassPanel(
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(k.label, style: Theme.of(context).textTheme.bodyLarge),
                            Text(
                              '${k.count} шт.',
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ],
                        ),
                      ),
                      Text(
                        '${_fmt(k.totalValue)} ${d.currency}',
                        style: GoogleFonts.jetBrainsMono(
                          color: LuminousColors.secondaryFixedDim,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          if (d.items.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('Список', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            ...d.items.map(
              (a) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: GlassPanel(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  child: Row(
                    children: [
                      Expanded(child: Text(a.name)),
                      Text(
                        a.kindLabel,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
