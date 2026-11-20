import 'package:flutter/foundation.dart';

import '../models/scenario.dart';
import 'api_client.dart';

/// Глобальное состояние приложения (список сценариев для раздела «Сценарии»).
class AppState extends ChangeNotifier {
  AppState({ApiClient? api}) : api = api ?? ApiClient();

  final ApiClient api;

  List<ScenarioData> scenarios = [];
  bool scenariosLoading = false;

  Future<void> loadScenarios() async {
    scenariosLoading = true;
    try {
      scenarios = await api.fetchScenarios();
    } finally {
      scenariosLoading = false;
      notifyListeners();
    }
  }

  Future<ScenarioData> createScenarioFromText({
    required String name,
    required String text,
  }) async {
    final parsed = await api.parseScenarioText(text);
    final created = await api.createScenario(
      name: name,
      rulesPayload: parsed.rulesPayload,
      isActive: false,
    );
    await loadScenarios();
    return created;
  }
}
