class TransactionItem {
  TransactionItem({
    required this.id,
    required this.amount,
    required this.currency,
    required this.occurredAt,
    this.category,
    this.externalId,
  });

  factory TransactionItem.fromJson(Map<String, dynamic> j) => TransactionItem(
        id: j['id'] as String,
        amount: (j['amount'] as num).toDouble(),
        currency: j['currency'] as String? ?? 'RUB',
        category: j['category'] as String?,
        externalId: j['external_id'] as String?,
        occurredAt: DateTime.parse(j['occurred_at'] as String),
      );

  final String id;
  final double amount;
  final String currency;
  final String? category;
  final String? externalId;
  final DateTime occurredAt;

  bool get isIncome => amount >= 0;
}
