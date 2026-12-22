// 参数模型单元测试（原 widget_test.dart 是 Flutter 模板残留，引用了不存在的
// MyApp，flutter test 一直是红的，这里换成真正能跑、且覆盖新变体的用例）
import 'package:flutter_test/flutter_test.dart';
import 'package:winder_app/models/device_config.dart';

void main() {
  group('DeviceConfig 步进换算（stepper-t8）', () {
    test('42 步进 + 1/16 细分 + T8 导程 8 直驱 = 400 步/mm', () {
      final c = DeviceConfig()
        ..leadScrewPitch = 8.0
        ..traverseGearRatio = 1.0
        ..stepperFullStepsPerRev = 200
        ..stepperMicrosteps = 16;
      expect(c.stepperStepsPerMm, closeTo(400.0, 1e-6));
      // 62mm 行程 = 24800 步
      expect((62.0 * c.stepperStepsPerMm).round(), 24800);
    });

    test('原版丝杆改步进：导程 22 × 齿轮 3 = 66mm/电机圈', () {
      final c = DeviceConfig()
        ..leadScrewPitch = 22.0
        ..traverseGearRatio = 3.0
        ..stepperFullStepsPerRev = 200
        ..stepperMicrosteps = 16;
      expect(c.stepperStepsPerMm, closeTo(200 * 16 / 66.0, 1e-6));
    });

    test('细分/导程为 0 时不除零', () {
      final c = DeviceConfig()
        ..stepperMicrosteps = 0;
      expect(c.stepperStepsPerMm, 0);
      c
        ..stepperMicrosteps = 16
        ..traverseGearRatio = 0
        ..leadScrewPitch = 0;
      expect(c.stepperStepsPerMm, 0);
    });
  });

  group('DeviceConfig 序列化', () {
    test('新增的排线执行器字段能完整往返', () {
      final c = DeviceConfig()
        ..traverseDrive = 1
        ..traverseGearRatio = 1.0
        ..pinStepperStep = 26
        ..pinStepperDir = 25
        ..pinStepperEnable = 33
        ..stepperInvertDir = 1
        ..stepperEnableActiveLow = 1
        ..stepperFullStepsPerRev = 200
        ..stepperMicrosteps = 16
        ..stepperMaxSpeedMmS = 40.0
        ..stepperAccelMmS2 = 2000.0;
      final back = DeviceConfig.fromMap(c.toMap());
      expect(back.traverseDrive, 1);
      expect(back.traverseGearRatio, 1.0);
      expect(back.pinStepperStep, 26);
      expect(back.pinStepperDir, 25);
      expect(back.pinStepperEnable, 33);
      expect(back.stepperInvertDir, 1);
      expect(back.stepperEnableActiveLow, 1);
      expect(back.stepperFullStepsPerRev, 200);
      expect(back.stepperMicrosteps, 16);
      expect(back.stepperMaxSpeedMmS, 40.0);
      expect(back.stepperAccelMmS2, 2000.0);
    });

    test('缺字段的旧固件报文按原版默认值兜底', () {
      final c = DeviceConfig.fromMap({'leadScrewPitch': 22.0});
      expect(c.traverseDrive, 0);
      expect(c.traverseGearRatio, 3.0);
      expect(c.stepperMicrosteps, 16);
      expect(c.stepperMaxSpeedMmS, 40.0);
    });
  });

  group('DeviceStatus 变体字段', () {
    test('解析 hw_variant / traverse_drive', () {
      final s = DeviceStatus.fromMap({
        'state': 'running',
        'hw_variant': 'stepper-t8',
        'traverse_drive': 1,
      });
      expect(s.hwVariant, 'stepper-t8');
      expect(s.hwVariantLabel, '步进 T8 直驱');
      expect(s.traverseDrive, 1);
    });

    test('原版固件（无该字段）不报错', () {
      final s = DeviceStatus.fromMap({'state': 'idle'});
      expect(s.hwVariant, isNull);
      expect(s.hwVariantLabel, '未知');
      expect(s.traverseDrive, 0);
    });
  });

  group('DeviceStatus 电池字段', () {
    test('启用电池检测的固件上报 vbat / batteryPct', () {
      final s = DeviceStatus.fromMap({
        'state': 'idle',
        'vbat': 20.42,
        'batteryPct': 78,
      });
      expect(s.vbat, closeTo(20.42, 1e-6));
      expect(s.batteryPct, 78);
    });

    test('未启用/旧固件缺少字段时为 null 不报错', () {
      final s = DeviceStatus.fromMap({'state': 'idle'});
      expect(s.vbat, isNull);
      expect(s.batteryPct, isNull);
    });
  });
}
