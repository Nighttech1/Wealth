import 'package:go_router/go_router.dart';

import '../screens/assets_summary_screen.dart';
import '../screens/budget_screen.dart';
import '../screens/investments_screen.dart';
import '../screens/settings_screen.dart';
import '../services/app_state.dart';
import '../widgets/app_shell.dart';

/// Legacy Flutter Web (этап 4). Основной UI — Wealth Symmetry в `web/` (порт 5173).
GoRouter createAppRouter(AppState state) {
  return GoRouter(
    initialLocation: '/',
    routes: [
      ShellRoute(
        builder: (context, routerState, child) => AppShell(
          location: routerState.matchedLocation,
          child: child,
        ),
        routes: [
          GoRoute(
            path: '/',
            builder: (_, __) => AssetsSummaryScreen(state: state),
          ),
          GoRoute(
            path: '/budget',
            builder: (_, __) => BudgetScreen(state: state),
          ),
          GoRoute(
            path: '/investments',
            builder: (_, __) => InvestmentsScreen(state: state),
          ),
          GoRoute(
            path: '/settings',
            builder: (_, __) => SettingsScreen(state: state),
          ),
        ],
      ),
    ],
  );
}
