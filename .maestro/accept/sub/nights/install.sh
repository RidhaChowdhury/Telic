#!/bin/bash
# install.sh <simulator>: compiles nights.swift and installs it, once for each simulator. It only runs on the walk's Mac.
# When this fails, the made-up nights are broken and nothing was learned about Telic.
here=$(cd "$(dirname "$0")" && pwd)
fail() { echo "::error::The made-up nights, not Telic: $1"; exit 1; }

# Last night has to be over, and the day may not change while a flow runs. So wait for 12:20 AM from 11:45 PM on.
minute=$((10#$(date +%H) * 60 + 10#$(date +%M)))
if [ "$minute" -ge 1425 ]; then wait=$((1460 - minute)); elif [ "$minute" -lt 20 ]; then wait=$((20 - minute)); else wait=0; fi
if [ "$wait" -gt 0 ]; then echo "Waiting $wait minutes for the night to be over."; sleep $((wait * 60)); fi

id=com.example.nights
xcrun simctl get_app_container "$1" "$id" > /dev/null 2>&1 && { echo "The made-up nights are installed."; exit 0; }

out=$(mktemp -d)
app="$out/Nights.app"
mkdir "$app"
cat > "$app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$id</string>
<key>CFBundleName</key><string>Nights</string>
<key>CFBundleExecutable</key><string>Nights</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleSupportedPlatforms</key><array><string>iPhoneSimulator</string></array>
<key>LSRequiresIPhoneOS</key><true/>
<key>MinimumOSVersion</key><string>18.0</string>
<key>UIDeviceFamily</key><array><integer>1</integer></array>
<key>UILaunchScreen</key><dict/>
<key>NSHealthUpdateUsageDescription</key><string>Saves made-up nights for a test of Telic.</string>
<key>NSHealthShareUsageDescription</key><string>Takes away the made-up nights of the test before.</string>
</dict></plist>
PLIST
# On a simulator the entitlements sit inside the binary, as text and in Apple's packed form.
cat > "$out/entitlements.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>application-identifier</key><string>EXAMPLE000.$id</string>
<key>com.apple.developer.healthkit</key><true/>
</dict></plist>
PLIST
inside=(-Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$out/entitlements.plist")
if /usr/bin/derq query -f xml -i "$out/entitlements.plist" -o "$out/entitlements.der" --raw; then
  inside+=(-Xlinker -sectcreate -Xlinker __TEXT -Xlinker __ents_der -Xlinker "$out/entitlements.der")
fi
xcrun -sdk iphonesimulator swiftc -parse-as-library -swift-version 5 -target "$(uname -m)-apple-ios18.0-simulator" \
  "${inside[@]}" -o "$app/Nights" "$here/nights.swift" || fail "nights.swift does not compile."
codesign --force --sign - --timestamp=none "$app" || fail "the app could not be signed."
xcrun simctl install "$1" "$app" || fail "the app could not be installed."
rm -rf "$out"
echo "Installed the made-up nights."
