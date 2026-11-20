/// Базовый URL API. Переопределение: --dart-define=FINANCE_API_BASE_URL=http://...
abstract final class ApiConfig {
  static const baseUrl = String.fromEnvironment(
    'FINANCE_API_BASE_URL',
    defaultValue: 'http://localhost:18080',
  );
}
