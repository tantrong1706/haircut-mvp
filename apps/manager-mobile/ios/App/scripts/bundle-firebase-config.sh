#!/bin/sh
set -eu

fail() {
  printf 'error: %s\n' "$1" >&2
  exit 1
}

: "${SRCROOT:?Missing Xcode source root}"
: "${TARGET_BUILD_DIR:?Missing Xcode target build directory}"
: "${UNLOCALIZED_RESOURCES_FOLDER_PATH:?Missing Xcode resources path}"

case "$UNLOCALIZED_RESOURCES_FOLDER_PATH" in
  /*|.|..|../*|*/../*|*/..) fail "Invalid Xcode resources path." ;;
esac

source_config="$SRCROOT/App/GoogleService-Info.plist"
resource_dir="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
destination="$resource_dir/GoogleService-Info.plist"

if [ ! -e "$source_config" ] && [ ! -L "$source_config" ]; then
  if [ "${PLATFORM_NAME:-}" = iphonesimulator ] &&
    [ "${CONFIGURATION:-}" = Debug ] &&
    [ "${CODE_SIGNING_ALLOWED:-}" = NO ]; then
    if [ -e "$destination" ] || [ -L "$destination" ]; then
      fail "An old Firebase config is in the build output. Use a fresh DerivedData directory."
    fi
    printf '%s\n' "Firebase config omitted for the unsigned simulator compile-only build."
    exit 0
  fi
  fail "GoogleService-Info.plist is required for this Manager build."
fi

[ -f "$source_config" ] && [ ! -L "$source_config" ] ||
  fail "The Manager Firebase config must be a regular local file."
[ -d "$resource_dir" ] && [ ! -L "$destination" ] ||
  fail "The Manager app bundle resource destination is not available."
[ -n "${HAIRCUT_FIREBASE_PROJECT_ID:-}" ] ||
  fail "Set HAIRCUT_FIREBASE_PROJECT_ID to the intended Firebase project."
[ -n "${PRODUCT_BUNDLE_IDENTIFIER:-}" ] ||
  fail "The Manager bundle identifier is not configured."

if ! /usr/bin/plutil -lint "$source_config" >/dev/null 2>&1; then
  fail "The Manager Firebase configuration file is not a valid plist."
fi

plist_value() {
  /usr/libexec/PlistBuddy -c "Print :$1" "$source_config" 2>/dev/null
}

project_id=$(plist_value PROJECT_ID) || fail "The Firebase project ID is missing."
bundle_id=$(plist_value BUNDLE_ID) || fail "The Firebase bundle ID is missing."
app_id=$(plist_value GOOGLE_APP_ID) || fail "The Firebase app ID is missing."

[ "$project_id" = "$HAIRCUT_FIREBASE_PROJECT_ID" ] ||
  fail "Firebase project does not match the intended build environment."
[ "$bundle_id" = "$PRODUCT_BUNDLE_IDENTIFIER" ] ||
  fail "Firebase bundle identifier does not match the Manager target."
case "$app_id" in
  1:*:ios:?*) ;;
  *) fail "The Firebase config does not belong to an iOS app." ;;
esac

/usr/bin/install -m 0644 "$source_config" "$destination"
