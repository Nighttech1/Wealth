class ScenarioData {
  ScenarioData({
    required this.id,
    required this.name,
    this.description,
    this.isActive = false,
    this.rulesPayload = const [],
  });

  factory ScenarioData.fromJson(Map<String, dynamic> json) {
    return ScenarioData(
      id: json['id'] as String,
      name: json['name'] as String,
      description: json['description'] as String?,
      isActive: json['is_active'] as bool? ?? false,
      rulesPayload: (json['rules_payload'] as List<dynamic>?)
              ?.map((e) => e as Map<String, dynamic>)
              .toList() ??
          [],
    );
  }

  final String id;
  final String name;
  final String? description;
  final bool isActive;
  final List<Map<String, dynamic>> rulesPayload;
}

class ScenarioCompareRow {
  ScenarioCompareRow({
    this.scenarioId,
    required this.name,
    this.isBaseline = false,
    this.horizons = const [],
  });

  factory ScenarioCompareRow.fromJson(Map<String, dynamic> json) {
    return ScenarioCompareRow(
      scenarioId: json['scenario_id'] as String?,
      name: json['name'] as String,
      isBaseline: json['is_baseline'] as bool? ?? false,
      horizons: (json['horizons'] as List<dynamic>?)
              ?.map((e) => HorizonKpi.fromJson(e as Map<String, dynamic>))
              .toList() ??
          [],
    );
  }

  final String? scenarioId;
  final String name;
  final bool isBaseline;
  final List<HorizonKpi> horizons;
}

class HorizonKpi {
  HorizonKpi({
    required this.years,
    required this.capital,
    required this.roiPercent,
    required this.netFlowMonthly,
  });

  factory HorizonKpi.fromJson(Map<String, dynamic> json) {
    return HorizonKpi(
      years: json['years'] as int,
      capital: (json['capital'] as num).toDouble(),
      roiPercent: (json['roi_percent'] as num).toDouble(),
      netFlowMonthly: (json['net_flow_monthly'] as num).toDouble(),
    );
  }

  final int years;
  final double capital;
  final double roiPercent;
  final double netFlowMonthly;
}

class ScenarioCompareData {
  ScenarioCompareData({
    required this.baselineNetWorth,
    this.currency = 'RUB',
    this.rows = const [],
  });

  factory ScenarioCompareData.fromJson(Map<String, dynamic> json) {
    return ScenarioCompareData(
      baselineNetWorth: (json['baseline_net_worth'] as num).toDouble(),
      currency: json['currency'] as String? ?? 'RUB',
      rows: (json['rows'] as List<dynamic>?)
              ?.map((e) => ScenarioCompareRow.fromJson(e as Map<String, dynamic>))
              .toList() ??
          [],
    );
  }

  final double baselineNetWorth;
  final String currency;
  final List<ScenarioCompareRow> rows;
}
