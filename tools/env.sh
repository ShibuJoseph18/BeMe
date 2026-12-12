#!/usr/bin/env bash
# Source from WSL. Keep development artifacts inside this project.
export BEME_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$BEME_ROOT/.toolchains/node/bin:$BEME_ROOT/.toolchains/android-sdk/platform-tools:$PATH"
export ANDROID_HOME="$BEME_ROOT/.toolchains/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export GRADLE_USER_HOME="$BEME_ROOT/.cache/gradle"
export npm_config_cache="$BEME_ROOT/.cache/npm"
export XDG_CACHE_HOME="$BEME_ROOT/.cache"
export TMPDIR="$BEME_ROOT/work/tmp"
export EXPO_HOME="$BEME_ROOT/.cache/expo"
export EXPO_NO_TELEMETRY=1
export ANDROID_USER_HOME="$BEME_ROOT/.cache/android"
export JAVA_TOOL_OPTIONS="-Djava.util.prefs.userRoot=$BEME_ROOT/.cache/java-prefs"
export CI=1
mkdir -p "$TMPDIR" "$EXPO_HOME" "$GRADLE_USER_HOME"
