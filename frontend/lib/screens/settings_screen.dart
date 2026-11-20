import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../models/bank_category_mapping.dart';
import '../services/app_state.dart';
import '../theme/luminous_colors.dart';
import '../widgets/glass_panel.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key, required this.state});

  final AppState state;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabs;
  String _selectedBank = 'vtb';
  BankCategoryMappingsData? _mappingData;
  String? _error;
  bool _loading = true;
  final Set<String> _savingRows = {};

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _loadMappings();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _loadMappings() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data =
          await widget.state.api.fetchCategoryMappings(bank: _selectedBank);
      if (mounted) setState(() => _mappingData = data);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _saveMapping(BankCategoryMappingItem item, String? categoryId) async {
    setState(() => _savingRows.add(item.id));
    try {
      await widget.state.api.saveCategoryMapping(
        bankKey: _selectedBank,
        rawBankCategory: item.rawBankCategory,
        internalCategoryId: categoryId,
      );
      await _loadMappings();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Привязка «${item.rawBankCategory}» сохранена'),
            backgroundColor: LuminousColors.secondaryFixedDim.withValues(alpha: 0.85),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ошибка: $e'), backgroundColor: LuminousColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _savingRows.remove(item.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Align(
            alignment: Alignment.centerLeft,
            child: Text(
              'НАСТРОЙКИ',
              style: GoogleFonts.orbitron(
                fontSize: 22,
                fontWeight: FontWeight.bold,
                color: LuminousColors.onSurface,
                letterSpacing: 2,
              ),
            ),
          ),
        ),
        TabBar(
          controller: _tabs,
          labelColor: LuminousColors.primaryFixedDim,
          unselectedLabelColor: LuminousColors.outline,
          indicatorColor: LuminousColors.primaryFixedDim,
          tabs: const [
            Tab(text: 'Банки'),
            Tab(text: 'О приложении'),
          ],
        ),
        Expanded(
          child: TabBarView(
            controller: _tabs,
            children: [
              _buildBankMappingsTab(),
              _buildAboutTab(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildAboutTab() {
    return Center(
      child: GlassPanel(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Neural Finance · Flutter Web',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            Text(
              'Локальный API: http://localhost:18080',
              style: const TextStyle(color: LuminousColors.outline, fontSize: 12),
            ),
            const SizedBox(height: 12),
            const Text(
              'Экспорт из ВТБ — через Tampermonkey-скрипт userscripts/vtb_ingest.user.js',
              style: TextStyle(color: LuminousColors.outline),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBankMappingsTab() {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!, style: const TextStyle(color: LuminousColors.error)),
            const SizedBox(height: 12),
            ElevatedButton(onPressed: _loadMappings, child: const Text('Повторить')),
          ],
        ),
      );
    }

    final data = _mappingData!;
    return RefreshIndicator(
      onRefresh: _loadMappings,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          GlassPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Маппинг категорий банков',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        color: LuminousColors.primaryFixedDim,
                      ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Слева — категория из банка, справа — ваша категория в приложении. '
                  'Неразмеченные категории появляются после экспорта из Tampermonkey.',
                  style: TextStyle(color: LuminousColors.outline, fontSize: 13),
                ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  initialValue: _selectedBank,
                  decoration: const InputDecoration(
                    labelText: 'Банк',
                    border: OutlineInputBorder(),
                  ),
                  dropdownColor: LuminousColors.surface,
                  items: supportedBanks.entries
                      .map(
                        (e) => DropdownMenuItem(
                          value: e.key,
                          child: Text(e.value),
                        ),
                      )
                      .toList(),
                  onChanged: (v) {
                    if (v == null) return;
                    setState(() => _selectedBank = v);
                    _loadMappings();
                  },
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (data.mappings.isEmpty)
            GlassPanel(
              child: Text(
                'Пока нет категорий от ${data.bankLabel}.\n\n'
                '1. Установите Tampermonkey\n'
                '2. Добавьте скрипт userscripts/vtb_ingest.user.js\n'
                '3. Откройте историю на online.vtb.ru и нажмите «Экспорт в WS»',
                style: const TextStyle(color: LuminousColors.outline, height: 1.5),
              ),
            )
          else
            ...data.mappings.map((item) => _mappingRow(item, data.internalCategories)),
        ],
      ),
    );
  }

  Widget _mappingRow(
    BankCategoryMappingItem item,
    List<InternalCategoryOption> categories,
  ) {
    final busy = _savingRows.contains(item.id);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: GlassPanel(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              flex: 2,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.rawBankCategory,
                    style: const TextStyle(
                      fontWeight: FontWeight.w600,
                      color: LuminousColors.onSurface,
                    ),
                  ),
                  if (item.internalCategoryTitle != null)
                    Text(
                      item.internalCategoryTitle!,
                      style: const TextStyle(
                        fontSize: 12,
                        color: LuminousColors.outline,
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 3,
              child: DropdownButtonFormField<String?>(
                key: ValueKey('${item.id}-${item.internalCategoryId}'),
                initialValue: item.internalCategoryId,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'Категория WS',
                  border: const OutlineInputBorder(),
                  suffixIcon: busy
                      ? const Padding(
                          padding: EdgeInsets.all(12),
                          child: SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                        )
                      : null,
                ),
                dropdownColor: LuminousColors.surface,
                hint: const Text('Неразмеченное'),
                items: [
                  const DropdownMenuItem<String?>(
                    value: null,
                    child: Text('— Неразмеченное —'),
                  ),
                  ...categories.map(
                    (c) => DropdownMenuItem<String?>(
                      value: c.id,
                      child: Text(c.title, overflow: TextOverflow.ellipsis),
                    ),
                  ),
                ],
                onChanged: busy ? null : (v) => _saveMapping(item, v),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
