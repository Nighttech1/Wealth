import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../services/app_state.dart';
import '../theme/luminous_colors.dart';
import '../widgets/glass_panel.dart';

/// Список сценариев «Что если» — отдельный раздел приложения.
class ScenariosListScreen extends StatefulWidget {
  const ScenariosListScreen({super.key, required this.state});

  final AppState state;

  @override
  State<ScenariosListScreen> createState() => _ScenariosListScreenState();
}

class _ScenariosListScreenState extends State<ScenariosListScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.state.loadScenarios();
    });
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.state,
      builder: (context, _) {
        if (widget.state.scenariosLoading && widget.state.scenarios.isEmpty) {
          return const Center(child: CircularProgressIndicator());
        }
        return _buildList(context);
      },
    );
  }

  Widget _buildList(BuildContext context) {
    final items = widget.state.scenarios;

    return RefreshIndicator(
      onRefresh: widget.state.loadScenarios,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('СЦЕНАРИИ', style: Theme.of(context).textTheme.headlineMedium),
          Text(
            'Симуляции «Что если» — в каждом сценарии вкладки: Активы, Бюджет, Финансовый рынок',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 16),
          if (items.isEmpty)
            GlassPanel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Сценариев пока нет. Нажмите кнопку «+» вверху или внизу экрана, чтобы создать первый.',
                  ),
                ],
              ),
            )
          else
            ...items.map(
              (s) => Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: GlassPanel(
                  child: ListTile(
                    title: Text(s.name, style: Theme.of(context).textTheme.bodyLarge),
                    subtitle: Text(
                      s.description ?? 'Нажмите, чтобы открыть вкладки сценария',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.go('/scenarios/${s.id}'),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
