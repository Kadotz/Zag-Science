require 'xcodeproj'
require 'fileutils'
require 'rexml/document'
require 'json'
project_path = 'ios/App/App.xcodeproj'
project = Xcodeproj::Project.open(project_path)
app = project.targets.find { |t| t.name == 'App' }
abort 'Missing Capacitor App target' unless app
app_group = 'group.com.zagscience.app'
base = 'ios/App'
widget_dir = File.join(base, 'ZagStrengthWidget')
FileUtils.mkdir_p(widget_dir)
FileUtils.cp('zag_widget_starter/ZagStrengthWidget/ZagStrengthWidget.swift', widget_dir)
# 1.5: Live Activity for a running Cardio timer. The shared data file goes into the widget folder
# and is compiled into both the widget and the app.
FileUtils.cp('zag_widget_starter/ZagStrengthWidget/ZagCardioLiveActivity.swift', widget_dir)
FileUtils.cp('native-widget/ZagCardioActivity.swift', widget_dir)
# Compile artwork as a real Xcode asset catalog. Loose PNG references were not
# resolving in the WidgetKit extension even though the widget itself built.
assets_dir = File.join(widget_dir, 'ZagWidgetAssets.xcassets')
FileUtils.mkdir_p(assets_dir)
%w[ZagStreakActive ZagStreakRest ZagStreakLost ZagScienceLogo].each do |name|
  set_dir = File.join(assets_dir, "#{name}.imageset")
  FileUtils.mkdir_p(set_dir)
  FileUtils.cp(File.join('zag_widget_starter/ZagStrengthWidget', "#{name}.png"), File.join(set_dir, "#{name}.png"))
  File.write(File.join(set_dir, 'Contents.json'),
    JSON.pretty_generate({'images' => [{'filename' => "#{name}.png", 'idiom' => 'universal'}],
                          'info' => {'author' => 'xcode', 'version' => 1}}))
end
File.write(File.join(assets_dir, 'Contents.json'),
  JSON.pretty_generate({'info' => {'author' => 'xcode', 'version' => 1}}))
FileUtils.cp('native-widget/ZagWidgetPlugin.swift', File.join(base,'App/ZagWidgetPlugin.swift'))
app_group_ref = project.main_group.find_subpath('App', true)
bridge_ref = app_group_ref.new_file('ZagWidgetPlugin.swift')
app.source_build_phase.add_file_reference(bridge_ref)
# Zag Pro purchases (StoreKit 2), registered the same way as the widget plugin.
FileUtils.cp('native-widget/ZagPurchasesPlugin.swift', File.join(base,'App/ZagPurchasesPlugin.swift'))
purchases_ref = app_group_ref.new_file('ZagPurchasesPlugin.swift')
app.source_build_phase.add_file_reference(purchases_ref)
# Apple Health (read bodyweight only), registered the same way.
FileUtils.cp('native-widget/ZagHealthPlugin.swift', File.join(base,'App/ZagHealthPlugin.swift'))
health_ref = app_group_ref.new_file('ZagHealthPlugin.swift')
app.source_build_phase.add_file_reference(health_ref)
# Weight-stack scanner (camera + on-device text recognition).
FileUtils.cp('native-widget/ZagStackScanPlugin.swift', File.join(base,'App/ZagStackScanPlugin.swift'))
stack_ref = app_group_ref.new_file('ZagStackScanPlugin.swift')
app.source_build_phase.add_file_reference(stack_ref)
# Cardio timer Live Activity (Lock Screen + Dynamic Island).
FileUtils.cp('native-widget/ZagLiveActivityPlugin.swift', File.join(base,'App/ZagLiveActivityPlugin.swift'))
live_ref = app_group_ref.new_file('ZagLiveActivityPlugin.swift')
app.source_build_phase.add_file_reference(live_ref)
widget_group = project.main_group.find_subpath('ZagStrengthWidget', true)
widget_file = widget_group.new_file('ZagStrengthWidget/ZagStrengthWidget.swift')
widget = project.new_target(:app_extension, 'ZagStrengthWidget', :ios, '17.0')
widget.source_build_phase.add_file_reference(widget_file)
live_view_ref = widget_group.new_file('ZagStrengthWidget/ZagCardioLiveActivity.swift')
widget.source_build_phase.add_file_reference(live_view_ref)
cardio_attr_ref = widget_group.new_file('ZagStrengthWidget/ZagCardioActivity.swift')
widget.source_build_phase.add_file_reference(cardio_attr_ref)
app.source_build_phase.add_file_reference(cardio_attr_ref)
asset_ref = widget_group.new_file('ZagStrengthWidget/ZagWidgetAssets.xcassets')
widget.resources_build_phase.add_file_reference(asset_ref)
# Also embed original PNGs as individual bundle resources. UIImage(contentsOfFile:)
# loads these directly, avoiding the widget asset-catalog lookup issue.
%w[ZagStreakActive ZagStreakRest ZagStreakLost ZagScienceLogo].each do |name|
  filename = "#{name}.png"
  FileUtils.cp(File.join('zag_widget_starter/ZagStrengthWidget', filename), File.join(widget_dir, filename))
  png_ref = widget_group.new_file("ZagStrengthWidget/#{filename}")
  widget.resources_build_phase.add_file_reference(png_ref)
end

# Xcode's output path is taken from the product reference *path*, not its
# display name. Without this, Xcode archives the extension as `.appex`.
widget.product_reference.name = 'ZagStrengthWidget.appex'
widget.product_reference.path = 'ZagStrengthWidget.appex'
widget.product_reference.source_tree = 'BUILT_PRODUCTS_DIR'
widget.build_configurations.each do |cfg|
  cfg.build_settings.merge!({
    'PRODUCT_BUNDLE_IDENTIFIER' => 'com.zagscience.app.StrengthWidget',
    'PRODUCT_NAME' => 'ZagStrengthWidget',
    'EXECUTABLE_NAME' => '$(EXECUTABLE_PREFIX)$(PRODUCT_NAME)$(EXECUTABLE_SUFFIX)',
    'WRAPPER_NAME' => '$(PRODUCT_NAME).appex',
    'INFOPLIST_FILE' => 'ZagStrengthWidget/Info.plist',
    'GENERATE_INFOPLIST_FILE' => 'NO',
    'SWIFT_VERSION' => '5.0',
    'IPHONEOS_DEPLOYMENT_TARGET' => '17.0',
    'TARGETED_DEVICE_FAMILY' => '1',
    'CODE_SIGN_ENTITLEMENTS' => 'ZagStrengthWidget/ZagStrengthWidget.entitlements',
    'SKIP_INSTALL' => 'YES',
    # Keep extension's build product outside App.app/PlugIns. The embed phase
    # alone copies it into the app; otherwise archive can produce it twice.
    'CONFIGURATION_BUILD_DIR' => '$(BUILD_DIR)/ZagWidgetProducts/$(CONFIGURATION)$(EFFECTIVE_PLATFORM_NAME)',
    'APPLICATION_EXTENSION_API_ONLY' => 'YES',
    'LD_RUNPATH_SEARCH_PATHS' => '$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks',
    'SWIFT_EMIT_LOC_STRINGS' => 'YES'
  })
end
app.build_configurations.each do |cfg|
  cfg.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'App/App.entitlements'
  # iPhone-only app (no iPad-specific build or iPad screenshots). iPad users can still run the iPhone version.
  cfg.build_settings['TARGETED_DEVICE_FAMILY'] = '1'
  # Version shown on the App Store. The widget uses the same value.
  cfg.build_settings['MARKETING_VERSION'] = '1.5.2'
end
widget.build_configurations.each { |cfg| cfg.build_settings['MARKETING_VERSION'] = '1.5.2' }
# Only one embed phase and one product reference may install the extension.
app.copy_files_build_phases.each do |phase|
  phase.files.each do |file|
    if file.file_ref == widget.product_reference || file.file_ref&.path.to_s.end_with?('ZagStrengthWidget.appex')
      phase.remove_build_file(file)
    end
  end
end
embed = app.copy_files_build_phases.find { |phase| phase.name == 'Embed App Extensions' } || app.new_copy_files_build_phase('Embed App Extensions')
embed.dst_subfolder_spec = '13'
build_file = embed.add_file_reference(widget.product_reference)
build_file.settings = {'ATTRIBUTES'=>['RemoveHeadersOnCopy']}
app.add_dependency(widget)
# App Intents metadata extraction requires a complete extension Info.plist.
# The previous NSExtension-only plist could compile but fail at
# AppIntentsSSUTraining with "Unable to parse Info.plist".
File.write(File.join(widget_dir,'Info.plist'), <<~PLIST)
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key><string>Zag Science Strength</string>
  <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key><string>XPC!</string>
  <key>CFBundleShortVersionString</key><string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key><string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
PLIST
File.write(File.join(widget_dir,'ZagStrengthWidget.entitlements'), <<~PLIST)
<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>com.apple.security.application-groups</key><array><string>#{app_group}</string></array></dict></plist>
PLIST
File.write(File.join(base,'App/App.entitlements'), <<~PLIST)
<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>aps-environment</key><string>production</string><key>com.apple.security.application-groups</key><array><string>#{app_group}</string></array><key>com.apple.developer.healthkit</key><true/><key>com.apple.developer.healthkit.access</key><array/></dict></plist>
PLIST
# Capacitor 8 automatically registers plugin classes named in packageClassList.
# This avoids overriding the stock CAPBridgeViewController.
config_path = File.join(base, 'App/capacitor.config.json')
abort "Missing Capacitor configuration: #{config_path}" unless File.exist?(config_path)
require 'json'
config = JSON.parse(File.read(config_path))
config['packageClassList'] ||= []
config['packageClassList'] |= ['ZagWidgetPlugin', 'ZagPurchasesPlugin', 'ZagHealthPlugin', 'ZagStackScanPlugin', 'ZagLiveActivityPlugin']
File.write(config_path, JSON.pretty_generate(config) + "\n")
project.save
abort 'Widget plugin source not compiled' unless app.source_build_phase.files_references.include?(bridge_ref)
abort 'Widget plugin not registered' unless JSON.parse(File.read(config_path)).fetch('packageClassList').include?('ZagWidgetPlugin')
abort 'Purchases plugin source not compiled' unless app.source_build_phase.files_references.include?(purchases_ref)
abort 'Purchases plugin not registered' unless JSON.parse(File.read(config_path)).fetch('packageClassList').include?('ZagPurchasesPlugin')
# Account email links (password reset, email confirmation) hand over to the app through
# zagscience://auth-callback. Register that URL scheme on the App target.
info_path = File.join(base, 'App/Info.plist')
abort "Missing app Info.plist: #{info_path}" unless File.exist?(info_path)
info = Xcodeproj::Plist.read_from_path(info_path)
url_types = (info['CFBundleURLTypes'] || []).reject { |t| (t['CFBundleURLSchemes'] || []).include?('zagscience') }
url_types << { 'CFBundleURLName' => 'com.zagscience.app.auth', 'CFBundleURLSchemes' => ['zagscience'] }
info['CFBundleURLTypes'] = url_types
# Apple Health permission text (Zag Science only reads bodyweight; it never writes to Health).
info['NSHealthShareUsageDescription'] = 'Zag Science reads your latest bodyweight and your workouts (runs, rides, swims and other cardio) from Apple Health, so your bodyweight, leaderboards and Cardio sessions stay up to date.'
info['NSHealthUpdateUsageDescription'] = 'Zag Science does not save anything to Apple Health. It only reads your bodyweight and workouts.'
# Weight-stack scanner permission text.
info['NSCameraUsageDescription'] = 'Zag Science uses the camera to photograph a machine weight stack and read the plate numbers. The photo is not saved or uploaded.'
info['NSPhotoLibraryUsageDescription'] = 'Zag Science can read the plate numbers from a photo of a weight stack that you choose. The photo is not saved or uploaded.'
# Export compliance: Zag Science only uses standard encryption (HTTPS / Apple's own), which is exempt,
# so App Store Connect stops asking the encryption question for every build.
info['ITSAppUsesNonExemptEncryption'] = false
# 1.5: allow the Cardio timer Live Activity (Lock Screen + Dynamic Island).
info['NSSupportsLiveActivities'] = true
Xcodeproj::Plist.write_to_path(info, info_path)
abort 'Encryption answer missing' unless Xcodeproj::Plist.read_from_path(info_path)['ITSAppUsesNonExemptEncryption'] == false
puts '[ZagCompliance] ITSAppUsesNonExemptEncryption = NO set (no encryption question on each build).'
abort 'zagscience URL scheme not registered' unless Xcodeproj::Plist.read_from_path(info_path)['CFBundleURLTypes'].any? { |t| (t['CFBundleURLSchemes'] || []).include?('zagscience') }
abort 'Capacitor App plugin (link handling) not registered' unless JSON.parse(File.read(config_path)).fetch('packageClassList').include?('AppPlugin')
# Opened links reach Capacitor through ApplicationDelegateProxy in the generated AppDelegate
# (or SceneDelegate). Capacitor's template layout varies between versions, so this only warns
# and prints the file for checking; it never stops the build.
delegate_files = Dir.glob(File.join(base, 'App', '*Delegate.swift'))
link_handler = delegate_files.find { |f| src = File.read(f); src.include?('ApplicationDelegateProxy') && src =~ /open\s*(url|URLContexts)|openURLContexts|open:\s*url/ }
if link_handler
  puts "[ZagLinks] Opened links passed to Capacitor in #{File.basename(link_handler)}."
else
  puts '[ZagLinks] WARNING: no ApplicationDelegateProxy link handler found. Delegate files follow:'
  delegate_files.each { |f| puts "----- #{f}"; puts File.read(f) }
end
puts '[ZagLinks] zagscience:// URL scheme registered and App plugin verified.'
abort 'App target is not iPhone-only' unless app.build_configurations.all? { |c| c.build_settings['TARGETED_DEVICE_FAMILY'] == '1' }
puts '[ZagDevices] App and widget set to iPhone only.'
abort 'Health plugin source not compiled' unless app.source_build_phase.files_references.include?(health_ref)
abort 'Health plugin not registered' unless JSON.parse(File.read(config_path)).fetch('packageClassList').include?('ZagHealthPlugin')
abort 'HealthKit entitlement missing' unless File.read(File.join(base,'App/App.entitlements')).include?('com.apple.developer.healthkit')
abort 'Health permission text missing' unless Xcodeproj::Plist.read_from_path(info_path)['NSHealthShareUsageDescription']
abort 'Stack scanner plugin source not compiled' unless app.source_build_phase.files_references.include?(stack_ref)
abort 'Stack scanner plugin not registered' unless JSON.parse(File.read(config_path)).fetch('packageClassList').include?('ZagStackScanPlugin')
abort 'Camera permission text missing' unless Xcodeproj::Plist.read_from_path(info_path)['NSCameraUsageDescription']
puts '[ZagStackScan] Weight-stack scanner plugin and camera permission text installed.'
abort 'Live Activity plugin source not compiled' unless app.source_build_phase.files_references.include?(live_ref)
abort 'Live Activity plugin not registered' unless JSON.parse(File.read(config_path)).fetch('packageClassList').include?('ZagLiveActivityPlugin')
abort 'Live Activity data file missing from app' unless app.source_build_phase.files_references.include?(cardio_attr_ref)
abort 'Live Activity data file missing from widget' unless widget.source_build_phase.files_references.include?(cardio_attr_ref)
abort 'Live Activity view missing from widget' unless widget.source_build_phase.files_references.include?(live_view_ref)
abort 'NSSupportsLiveActivities missing' unless Xcodeproj::Plist.read_from_path(info_path)['NSSupportsLiveActivities'] == true
puts '[ZagLiveActivity] Cardio timer Live Activity installed (app plugin + widget view + NSSupportsLiveActivities).'
puts '[ZagHealth] HealthKit plugin, entitlement and permission text installed (read bodyweight only). Version 1.1.'
puts '[ZagPurchases] Verified StoreKit plugin compile source and packageClassList registration.'
puts '[ZagWidget] Verified Capacitor plugin compile source and packageClassList registration.'
puts 'Widget extension, shared entitlements and plugin installed without storyboard replacement.'
