#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/env.sh"
exec 9>"$BEME_ROOT/work/build.lock"
flock -n 9 || { printf '%s\n' 'Another BeMe native build is already running.'; exit 1; }
cd "$BEME_ROOT/app"
npx expo prebuild --platform android --no-install
cd android
export CMAKE_BUILD_PARALLEL_LEVEL=1
./gradlew :app:assembleRelease --no-daemon --max-workers=1 \
  -Dorg.gradle.parallel=false -Pkotlin.compiler.execution.strategy=in-process \
  -Dorg.gradle.jvmargs="-Xmx2048m -XX:MaxMetaspaceSize=512m" \
  -PreactNativeArchitectures=arm64-v8a
mkdir -p "$BEME_ROOT/builds"
cp app/build/outputs/apk/release/app-release.apk "$BEME_ROOT/builds/BeMe-android-internal.apk"
printf '%s\n' "Internal test APK: $BEME_ROOT/builds/BeMe-android-internal.apk"
