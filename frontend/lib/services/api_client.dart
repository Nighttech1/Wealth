import 'dart:convert';

import 'package:http/http.dart' as http;

import '../models/assets_summary.dart';
import '../models/bank_category_mapping.dart';
import '../models/budget.dart';
import '../models/investments.dart';
import '../models/scenario.dart';
import 'api_config.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode});
  final String message;
  final int? statusCode;
  @override
  String toString() => message;
}

class ParseScenarioResult {
  ParseScenarioResult({required this.rulesPayload, required this.source});
  final List<Map<String, dynamic>> rulesPayload;
  final String source;
}

class ApiClient {
  ApiClient({http.Client? client}) : _client = client ?? http.Client();

  final http.Client _client;
  Map<String, String> get _headers => const {'Content-Type': 'application/json'};

  Uri _uri(String path, {String? scenarioId}) {
    final base = '${ApiConfig.baseUrl}$path';
    if (scenarioId != null && scenarioId.isNotEmpty) {
      final sep = path.contains('?') ? '&' : '?';
      return Uri.parse('$base${sep}scenario_id=$scenarioId');
    }
    return Uri.parse(base);
  }

  Future<AssetsSummaryData> fetchAssetsSummary({String? scenarioId}) async {
    final r = await _client.get(
      _uri('/api/v1/assets/summary', scenarioId: scenarioId),
      headers: _headers,
    );
    _throwIfError(r);
    return AssetsSummaryData.fromJson(jsonDecode(r.body) as Map<String, dynamic>);
  }

  Future<BudgetData> fetchBudget({String? scenarioId}) async {
    final r = await _client.get(
      _uri('/api/v1/budget', scenarioId: scenarioId),
      headers: _headers,
    );
    _throwIfError(r);
    return BudgetData.fromJson(jsonDecode(r.body) as Map<String, dynamic>);
  }

  Future<InvestmentsData> fetchInvestments({String? scenarioId}) async {
    final r = await _client.get(
      _uri('/api/v1/investments', scenarioId: scenarioId),
      headers: _headers,
    );
    _throwIfError(r);
    return InvestmentsData.fromJson(jsonDecode(r.body) as Map<String, dynamic>);
  }

  Future<List<ScenarioData>> fetchScenarios() async {
    final r = await _client.get(
      Uri.parse('${ApiConfig.baseUrl}/api/v1/scenarios'),
      headers: _headers,
    );
    _throwIfError(r);
    final list = jsonDecode(r.body) as List<dynamic>;
    return list
        .map((e) => ScenarioData.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<ScenarioData> createScenario({
    required String name,
    String? description,
    required List<Map<String, dynamic>> rulesPayload,
    bool isActive = false,
  }) async {
    final r = await _client.post(
      Uri.parse('${ApiConfig.baseUrl}/api/v1/scenarios'),
      headers: _headers,
      body: jsonEncode({
        'name': name,
        if (description != null) 'description': description,
        'rules_payload': rulesPayload,
        'is_active': isActive,
      }),
    );
    _throwIfError(r);
    return ScenarioData.fromJson(jsonDecode(r.body) as Map<String, dynamic>);
  }

  Future<ParseScenarioResult> parseScenarioText(String text) async {
    final r = await _client.post(
      Uri.parse('${ApiConfig.baseUrl}/api/v1/scenarios/parse'),
      headers: _headers,
      body: jsonEncode({'text': text}),
    );
    _throwIfError(r);
    final body = jsonDecode(r.body) as Map<String, dynamic>;
    final rules = (body['rules_payload'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e as Map))
            .toList() ??
        [];
    return ParseScenarioResult(
      rulesPayload: rules,
      source: body['source'] as String? ?? 'unknown',
    );
  }

  Future<List<String>> fetchScenarioSummary(String scenarioId) async {
    final r = await _client.post(
      Uri.parse('${ApiConfig.baseUrl}/api/v1/scenarios/$scenarioId/summary'),
      headers: _headers,
    );
    _throwIfError(r);
    final body = jsonDecode(r.body) as Map<String, dynamic>;
    return (body['bullets'] as List<dynamic>).map((e) => e.toString()).toList();
  }

  Future<ScenarioCompareData> compareScenarios(List<String> ids) async {
    final q = ids.isEmpty ? '' : '?ids=${ids.join(',')}';
    final r = await _client.get(
      Uri.parse('${ApiConfig.baseUrl}/api/v1/scenarios/compare$q'),
      headers: _headers,
    );
    _throwIfError(r);
    return ScenarioCompareData.fromJson(jsonDecode(r.body) as Map<String, dynamic>);
  }

  Future<Map<String, dynamic>> health() async {
    final r = await _client.get(Uri.parse('${ApiConfig.baseUrl}/health'));
    _throwIfError(r);
    return jsonDecode(r.body) as Map<String, dynamic>;
  }

  Future<BankCategoryMappingsData> fetchCategoryMappings({
    required String bank,
  }) async {
    final r = await _client.get(
      Uri.parse('${ApiConfig.baseUrl}/api/v1/settings/category-mappings?bank=$bank'),
      headers: _headers,
    );
    _throwIfError(r);
    return BankCategoryMappingsData.fromJson(
      jsonDecode(r.body) as Map<String, dynamic>,
    );
  }

  Future<void> saveCategoryMapping({
    required String bankKey,
    required String rawBankCategory,
    String? internalCategoryId,
  }) async {
    final r = await _client.post(
      Uri.parse('${ApiConfig.baseUrl}/api/v1/settings/category-mappings'),
      headers: _headers,
      body: jsonEncode({
        'bank_key': bankKey,
        'raw_bank_category': rawBankCategory,
        'internal_category_id': internalCategoryId,
      }),
    );
    _throwIfError(r);
  }

  void _throwIfError(http.Response r) {
    if (r.statusCode >= 400) {
      String msg = 'Ошибка ${r.statusCode}';
      try {
        final body = jsonDecode(r.body);
        if (body is Map && body['detail'] != null) {
          msg = body['detail'].toString();
        }
      } catch (_) {}
      throw ApiException(msg, statusCode: r.statusCode);
    }
  }

  void dispose() => _client.close();
}
