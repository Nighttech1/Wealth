import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'luminous_colors.dart';

ThemeData buildLuminousTheme() {
  final sora = GoogleFonts.soraTextTheme();
  final body = GoogleFonts.hankenGroteskTextTheme();
  final mono = GoogleFonts.jetBrainsMonoTextTheme();

  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    scaffoldBackgroundColor: LuminousColors.background,
    colorScheme: const ColorScheme.dark(
      surface: LuminousColors.surface,
      onSurface: LuminousColors.onSurface,
      primary: LuminousColors.primaryFixedDim,
      secondary: LuminousColors.secondaryFixedDim,
      outline: LuminousColors.outline,
      error: LuminousColors.error,
    ),
    textTheme: body.copyWith(
      displayLarge: sora.displayLarge?.copyWith(
        color: LuminousColors.primaryFixedDim,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.02,
      ),
      headlineMedium: sora.headlineMedium?.copyWith(
        color: LuminousColors.primaryFixedDim,
        fontWeight: FontWeight.w600,
      ),
      titleMedium: mono.titleMedium?.copyWith(
        color: LuminousColors.onSurfaceVariant,
        fontSize: 12,
        letterSpacing: 0.05,
      ),
      bodyMedium: body.bodyMedium?.copyWith(color: LuminousColors.onSurface),
      labelLarge: mono.labelLarge?.copyWith(
        color: LuminousColors.primaryFixedDim,
        fontSize: 12,
        letterSpacing: 0.05,
      ),
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: Colors.transparent,
      elevation: 0,
      centerTitle: true,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: LuminousColors.surfaceContainer.withValues(alpha: 0.6),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(4),
        borderSide: const BorderSide(color: LuminousColors.outlineVariant),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(4),
        borderSide: const BorderSide(color: LuminousColors.primaryFixedDim),
      ),
      labelStyle: mono.bodyMedium?.copyWith(color: LuminousColors.onSurfaceVariant),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: Colors.transparent,
        foregroundColor: LuminousColors.primaryFixedDim,
        side: const BorderSide(color: LuminousColors.primaryFixedDim),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
      ),
    ),
  );
}
