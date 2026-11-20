import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../services/app_state.dart';
import '../theme/luminous_colors.dart';
import 'assets_summary_screen.dart';
import 'budget_screen.dart';
import 'investments_screen.dart';

/// Один сценарий: вкладки Активы / Бюджет / Финансовый рынок.
class ScenarioHubScreen extends StatefulWidget {
  const ScenarioHubScreen({
    super.key,
    required this.state,
    required this.scenarioId,
    this.initialTab = 0,
  });

  final AppState state;
  final String scenarioId;
  final int initialTab;

  @override
  State<ScenarioHubScreen> createState() => _ScenarioHubScreenState();
}

class _ScenarioHubScreenState extends State<ScenarioHubScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabs;
  String? _scenarioName;

  static const _tabLabels = ['Активы', 'Бюджет', 'Финансовый рынок'];

  @override
  void initState() {
    super.initState();
    _tabs = TabController(
      length: _tabLabels.length,
      vsync: this,
      initialIndex: widget.initialTab.clamp(0, _tabLabels.length - 1),
    );
    _resolveName();
  }

  @override
  void didUpdateWidget(covariant ScenarioHubScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.scenarioId != widget.scenarioId) _resolveName();
  }

  Future<void> _resolveName() async {
    await widget.state.loadScenarios();
    final match = widget.state.scenarios
        .where((s) => s.id == widget.scenarioId)
        .toList();
    if (mounted) {
      setState(() => _scenarioName = match.isNotEmpty ? match.first.name : 'Сценарий');
    }
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final name = _scenarioName ?? '…';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
          child: Row(
            children: [
              IconButton(
                tooltip: 'К списку сценариев',
                onPressed: () => context.go('/scenarios'),
                icon: const Icon(Icons.arrow_back),
              ),
              Expanded(
                child: Text(
                  name,
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        color: LuminousColors.primaryFixedDim,
                      ),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
        TabBar(
          controller: _tabs,
          labelColor: LuminousColors.primaryFixedDim,
          unselectedLabelColor: LuminousColors.outline,
          indicatorColor: LuminousColors.primaryFixedDim,
          tabs: _tabLabels.map((l) => Tab(text: l)).toList(),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabs,
            children: [
              AssetsSummaryScreen(
                state: widget.state,
                scenarioId: widget.scenarioId,
                inScenarioMode: true,
              ),
              BudgetScreen(
                state: widget.state,
                scenarioId: widget.scenarioId,
                inScenarioMode: true,
              ),
              InvestmentsScreen(
                state: widget.state,
                scenarioId: widget.scenarioId,
                inScenarioMode: true,
                title: 'ФИНАНСОВЫЙ РЫНОК',
              ),
            ],
          ),
        ),
      ],
    );
  }
}
