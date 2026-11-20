import 'asset.dart';

class InvestmentsData {
  InvestmentsData({
    required this.totalValue,
    required this.count,
    required this.currency,
    required this.items,
  });

  factory InvestmentsData.fromJson(Map<String, dynamic> j) => InvestmentsData(
        totalValue: (j['total_value'] as num?)?.toDouble() ?? 0,
        count: j['count'] as int? ?? 0,
        currency: j['currency'] as String? ?? 'RUB',
        items: (j['items'] as List<dynamic>? ?? [])
            .map((e) => AssetItem.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  final double totalValue;
  final int count;
  final String currency;
  final List<AssetItem> items;
}
