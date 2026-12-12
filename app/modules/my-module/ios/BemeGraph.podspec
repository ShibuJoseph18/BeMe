Pod::Spec.new do |s|
  s.name           = 'BemeGraph'
  s.version        = '1.0.0'
  s.summary        = 'BeMe private graph adapter'
  s.description    = 'Serial, transactional access to the on-device Relate store'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'Relate', '1.6.0'
  s.swift_version = '6.0'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
