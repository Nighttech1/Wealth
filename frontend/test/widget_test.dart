import 'package:flutter_test/flutter_test.dart';
import 'package:finance_web/theme/luminous_colors.dart';

void main() {
  test('Primary accent matches stitch design', () {
    expect(LuminousColors.primaryFixedDim.value, 0xFF00DBE9);
    expect(LuminousColors.background.value, 0xFF050614);
    expect(LuminousColors.secondaryFixedDim.value, 0xFF2AE500);
  });
}
