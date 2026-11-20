class InternalCategoryOption {
  InternalCategoryOption({
    required this.id,
    required this.slug,
    required this.title,
  });

  factory InternalCategoryOption.fromJson(Map<String, dynamic> json) {
    return InternalCategoryOption(
      id: json['id'] as String,
      slug: json['slug'] as String,
      title: json['title'] as String,
    );
  }

  final String id;
  final String slug;
  final String title;
}

class BankCategoryMappingItem {
  BankCategoryMappingItem({
    required this.id,
    required this.rawBankCategory,
    this.internalCategoryId,
    this.internalCategoryTitle,
  });

  factory BankCategoryMappingItem.fromJson(Map<String, dynamic> json) {
    return BankCategoryMappingItem(
      id: json['id'] as String,
      rawBankCategory: json['raw_bank_category'] as String,
      internalCategoryId: json['internal_category_id'] as String?,
      internalCategoryTitle: json['internal_category_title'] as String?,
    );
  }

  final String id;
  final String rawBankCategory;
  final String? internalCategoryId;
  final String? internalCategoryTitle;

  BankCategoryMappingItem copyWith({
    String? internalCategoryId,
    String? internalCategoryTitle,
  }) {
    return BankCategoryMappingItem(
      id: id,
      rawBankCategory: rawBankCategory,
      internalCategoryId: internalCategoryId ?? this.internalCategoryId,
      internalCategoryTitle:
          internalCategoryTitle ?? this.internalCategoryTitle,
    );
  }
}

class BankCategoryMappingsData {
  BankCategoryMappingsData({
    required this.bankKey,
    required this.bankLabel,
    required this.mappings,
    required this.internalCategories,
  });

  factory BankCategoryMappingsData.fromJson(Map<String, dynamic> json) {
    return BankCategoryMappingsData(
      bankKey: json['bank_key'] as String,
      bankLabel: json['bank_label'] as String,
      mappings: (json['mappings'] as List<dynamic>)
          .map((e) => BankCategoryMappingItem.fromJson(e as Map<String, dynamic>))
          .toList(),
      internalCategories: (json['internal_categories'] as List<dynamic>)
          .map((e) => InternalCategoryOption.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  final String bankKey;
  final String bankLabel;
  final List<BankCategoryMappingItem> mappings;
  final List<InternalCategoryOption> internalCategories;
}

/// Поддерживаемые банки (ключ → название для UI).
const supportedBanks = <String, String>{
  'vtb': 'ВТБ Онлайн',
};
