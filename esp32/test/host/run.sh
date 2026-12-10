#!/usr/bin/env bash
# 步进排线运动学主机单元测试（不需要 ESP32 / PlatformIO）
#   bash esp32/test/host/run.sh
set -e
cd "$(dirname "$0")/../.."          # → esp32/
CXX=${CXX:-c++}
OUT=$(mktemp -d)
"$CXX" -std=c++17 -O1 -Wall -Wextra -Iinclude \
       test/host/stepper_math_test.cpp -o "$OUT/stepper_math_test"
"$OUT/stepper_math_test"
