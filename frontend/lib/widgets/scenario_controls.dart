import 'package:flutter/material.dart';
import '../models/scenario.dart';
import '../services/app_state.dart';
import '../theme/luminous_colors.dart';
import 'glass_panel.dart';

class ScenarioChatDialog extends StatefulWidget {
  const ScenarioChatDialog({super.key, required this.state});

  final AppState state;

  @override
  State<ScenarioChatDialog> createState() => _ScenarioChatDialogState();
}

class _ScenarioChatDialogState extends State<ScenarioChatDialog> {
  final _nameCtrl = TextEditingController(text: 'Сценарий 1');
  final _textCtrl = TextEditingController();
  final _bullets = <String>[];
  bool _busy = false;
  String? _error;
  ScenarioData? _created;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _textCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final text = _textCtrl.text.trim();
    final name = _nameCtrl.text.trim();
    if (text.length < 3 || name.isEmpty) {
      setState(() => _error = 'Введите название и условие (от 3 символов)');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _bullets.clear();
    });
    try {
      final created = await widget.state.createScenarioFromText(name: name, text: text);
      final bullets = await widget.state.api.fetchScenarioSummary(created.id);
      if (mounted) {
        setState(() {
          _created = created;
          _bullets.addAll(bullets);
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: LuminousColors.surface,
      title: const Text('Сценарий «Что если»'),
      content: SizedBox(
        width: 480,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: _nameCtrl,
                decoration: const InputDecoration(labelText: 'Название'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _textCtrl,
                minLines: 3,
                maxLines: 5,
                decoration: const InputDecoration(
                  labelText: 'Условие',
                  hintText: 'Например: удвоить расходы с июня 2026',
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(_error!, style: const TextStyle(color: LuminousColors.error)),
              ],
              if (_bullets.isNotEmpty) ...[
                const SizedBox(height: 16),
                GlassPanel(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('ИИ-сводка', style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: 8),
                      ..._bullets.map(
                        (b) => Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('• '),
                              Expanded(child: Text(b)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
      actions: [
        if (_created == null)
          TextButton(
            onPressed: _busy ? null : () => Navigator.pop(context),
            child: const Text('Отмена'),
          ),
        FilledButton(
          onPressed: _busy
              ? null
              : () {
                  if (_created != null) {
                    Navigator.pop(context, _created!.id);
                  } else {
                    _submit();
                  }
                },
          child: _busy
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : Text(_created != null ? 'Открыть сценарий' : 'Создать'),
        ),
      ],
    );
  }
}
