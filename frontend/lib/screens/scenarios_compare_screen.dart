import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../models/scenario.dart';
import '../services/app_state.dart';
import '../theme/luminous_colors.dart';
import '../widgets/glass_panel.dart';

class ScenariosCompareScreen extends StatefulWidget {
  const ScenariosCompareScreen({super.key, required this.state});

  final AppState state;

  @override
  State<ScenariosCompareScreen> createState() => _ScenariosCompareScreenState();
}

class _ScenariosCompareScreenState extends State<ScenariosCompareScreen> {
  ScenarioCompareData? _data;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await widget.state.loadScenarios();
      final ids = widget.state.scenarios.map((s) => s.id).toList();
      final d = await widget.state.api.compareScenarios(ids);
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
    final data = _data!;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('СРАВНЕНИЕ', style: Theme.of(context).textTheme.headlineMedium),
          Text(
            'Сравнение сценариев с базовым планом на 1, 3 и 5 лет',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 4),
          Text(
            'Базовый капитал: ${_fmt(data.baselineNetWorth)} ${data.currency}',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 16),
          GlassPanel(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: DataTable(
                headingTextStyle: GoogleFonts.jetBrainsMono(
                  color: LuminousColors.primaryFixedDim,
                  fontSize: 12,
                ),
                columns: const [
                  DataColumn(label: Text('Сценарий')),
                  DataColumn(label: Text('1 год')),
                  DataColumn(label: Text('3 года')),
                  DataColumn(label: Text('5 лет')),
                ],
                rows: data.rows.map((row) {
                  HorizonKpi? h1;
                  HorizonKpi? h3;
                  HorizonKpi? h5;
                  for (final h in row.horizons) {
                    if (h.years == 1) h1 = h;
                    if (h.years == 3) h3 = h;
                    if (h.years == 5) h5 = h;
                  }
                  String cell(HorizonKpi? h) {
                    if (h == null) return '—';
                    return '${_fmt(h.capital)} ₽\nROI ${h.roiPercent.toStringAsFixed(1)}%';
                  }

                  return DataRow(
                    cells: [
                      DataCell(Text(row.name + (row.isBaseline ? ' ★' : ''))),
                      DataCell(Text(cell(h1))),
                      DataCell(Text(cell(h3))),
                      DataCell(Text(cell(h5))),
                    ],
                  );
                }).toList(),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
