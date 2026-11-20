import 'asset.dart';

class AssetKindSummary {
  AssetKindSummary({
    required this.kind,
    required this.label,
    required this.count,
    required this.totalValue,
  });

  factory AssetKindSummary.fromJson(Map<String, dynamic> j) => AssetKindSummary(
        kind: j['kind'] as String? ?? 'other',
        label: j['label'] as String? ?? '',
        count: j['count'] as int? ?? 0,
        totalValue: (j['total_value'] as num?)?.toDouble() ?? 0,
      );

  final String kind;
  final String label;
  final int count;
  final double totalValue;
}

class AssetsSummaryData {
  AssetsSummaryData({
    required this.totalAssets,
    required this.totalValue,
    required this.currency,
    required this.byKind,
    required this.items,
    this.scenarioApplied = false,
  });

  factory AssetsSummaryData.fromJson(Map<String, dynamic> j) => AssetsSummaryData(
        totalAssets: j['total_assets'] as int? ?? 0,
        totalValue: (j['total_value'] as num?)?.toDouble() ?? 0,
        currency: j['currency'] as String? ?? 'RUB',
        byKind: (j['by_kind'] as List<dynamic>? ?? [])
            .map((e) => AssetKindSummary.fromJson(e as Map<String, dynamic>))
            .toList(),
        items: (j['items'] as List<dynamic>? ?? [])
            .map((e) => AssetItem.fromJson(e as Map<String, dynamic>))
            .toList(),
        scenarioApplied: j['scenario_applied'] as bool? ?? false,
      );

  final int totalAssets;
  final double totalValue;
  final String currency;
  final List<AssetKindSummary> byKind;
  final List<AssetItem> items;
  final bool scenarioApplied;
}
