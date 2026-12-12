Pod::Spec.new do |s|
  s.name = 'Relate'
  s.version = '1.6.0'
  s.summary = 'Embedded Relate graph engine and Swift surface'
  s.homepage = 'https://relatedb.ai'
  s.license = { :type => 'Apache-2.0', :file => 'LICENSE' }
  s.author = 'Relate contributors'
  s.source = { :git => 'https://github.com/relatedb/relate.git', :tag => 'v1.6.0' }
  s.platform = :ios, '16.4'
  s.swift_version = '6.0'
  s.static_framework = true
  s.source_files = 'clients/swift/Sources/Relate/**/*.swift'
  s.resource_bundles = { 'RelatePrivacy' => ['clients/swift/Sources/Relate/PrivacyInfo.xcprivacy'] }
  s.vendored_frameworks = 'RelateFFI.xcframework'
  s.prepare_command = <<-CMD
    set -eu
    curl -fL --retry 2 'https://github.com/relatedb/relate/releases/download/v1.6.0/RelateFFI.xcframework.zip' -o RelateFFI.zip
    echo '01904630f5c7d8b807cbe6af4fc6442af543f3c3dd37821a7fd8a30b64c4a7b6  RelateFFI.zip' | shasum -a 256 -c -
    unzip -q RelateFFI.zip
    rm RelateFFI.zip
  CMD
end
