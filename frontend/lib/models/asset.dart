class AssetItem {
  AssetItem({
    required this.id,
    required this.kind,
    required this.name,
    required this.createdAt,
    this.meta = const {},
  });

  factory AssetItem.fromJson(Map<String, dynamic> j) => AssetItem(
        id: j['id'] as String,
        kind: j['kind'] as String? ?? 'other',
        name: j['name'] as String? ?? '',
        meta: Map<String, dynamic>.from(j['meta'] as Map? ?? {}),
        createdAt: DateTime.parse(j['created_at'] as String),
      );

  final String id;
  final String kind;
  final String name;
  final Map<String, dynamic> meta;
  final DateTime createdAt;

  String get kindLabel => switch (kind) {
        'real_estate' => 'Недвижимость',
        'securities' => 'Ценные бумаги',
        'vehicle' => 'Транспорт',
        _ => 'Прочее',
      };
}
