import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../theme/luminous_colors.dart';
import 'neon_background.dart';

/// Legacy shell — сценарии интегрированы в Wealth Symmetry (`web/`, :5173).
class AppShell extends StatelessWidget {
  const AppShell({
    super.key,
    required this.child,
    required this.location,
  });

  final Widget child;
  final String location;

  static const _tabs = [
    _NavTab(path: '/', label: 'Активы', icon: Icons.account_balance_wallet_outlined),
    _NavTab(path: '/budget', label: 'Бюджет', icon: Icons.pie_chart_outline),
    _NavTab(path: '/investments', label: 'Инвестиции', icon: Icons.candlestick_chart_outlined),
    _NavTab(path: '/settings', label: 'Настройки', icon: Icons.settings_outlined),
  ];

  int _index() {
    final i = _tabs.indexWhere((t) => t.path == location);
    return i >= 0 ? i : 0;
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 900;
    return NeonBackground(
      child: Stack(
        children: [
          const Positioned.fill(child: GridOverlay()),
          Scaffold(
            backgroundColor: Colors.transparent,
            appBar: AppBar(
              title: Text(
                'NEURAL FINANCE (legacy)',
                style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                      fontSize: wide ? 18 : 14,
                      letterSpacing: 2,
                    ),
              ),
              bottom: wide
                  ? PreferredSize(
                      preferredSize: const Size.fromHeight(48),
                      child: _DesktopNav(location: location),
                    )
                  : null,
            ),
            body: child,
            bottomNavigationBar: wide
                ? null
                : NavigationBar(
                    selectedIndex: _index(),
                    backgroundColor: LuminousColors.surface.withValues(alpha: 0.85),
                    indicatorColor: LuminousColors.primaryFixedDim.withValues(alpha: 0.2),
                    onDestinationSelected: (i) => context.go(_tabs[i].path),
                    destinations: _tabs
                        .map(
                          (t) => NavigationDestination(
                            icon: Icon(t.icon),
                            label: t.label,
                          ),
                        )
                        .toList(),
                  ),
          ),
        ],
      ),
    );
  }
}

class _NavTab {
  const _NavTab({required this.path, required this.label, required this.icon});
  final String path;
  final String label;
  final IconData icon;
}

class _DesktopNav extends StatelessWidget {
  const _DesktopNav({required this.location});
  final String location;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: AppShell._tabs.map((t) {
          final active = t.path == location;
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: TextButton(
              onPressed: () => context.go(t.path),
              child: Text(
                t.label.toUpperCase(),
                style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      color: active
                          ? LuminousColors.primaryFixedDim
                          : LuminousColors.outline,
                    ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }
}
