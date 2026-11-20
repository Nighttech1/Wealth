import 'package:flutter/material.dart';

import 'router/app_router.dart';
import 'services/app_state.dart';
import 'theme/luminous_theme.dart';

class FinanceApp extends StatelessWidget {
  const FinanceApp({super.key, required this.state});

  final AppState state;

  @override
  Widget build(BuildContext context) {
    final router = createAppRouter(state);
    return MaterialApp.router(
      title: 'Neural Finance',
      debugShowCheckedModeBanner: false,
      theme: buildLuminousTheme(),
      routerConfig: router,
    );
  }
}
