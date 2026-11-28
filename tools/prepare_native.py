"""Generate platform metadata before syncing the selected offline release."""
import argparse
import json
import plistlib
import xml.etree.ElementTree as ET

from prepare_assets import ROOT, release_profile, write_if_changed


def prepare_native(platform):
    mobile = ROOT / 'mobile'
    app = release_profile()['application']
    config = dict(app, webDir='dist')
    write_if_changed(mobile / 'capacitor.config.json', json.dumps(config, ensure_ascii=False, indent=2).encode())
    if platform == 'android':
        resources = ET.Element('resources')
        # Quoting preserves whitespace, punctuation and leading resource markers in AAPT.
        name = app['appName'].replace('\\', '\\\\').replace('"', '\\"')
        for key in ('app_name', 'title_activity_main'):
            ET.SubElement(resources, 'string', name=key, formatted='false').text = f'"{name}"'
        for key in ('package_name', 'custom_url_scheme'):
            ET.SubElement(resources, 'string', name=key).text = app['appId']
        write_if_changed(mobile / 'android/app/src/main/res/values/strings.xml', ET.tostring(resources, encoding='utf-8'))
    else:
        project = mobile / 'ios/App'
        write_if_changed(project / 'Brand.xcconfig', f"PRODUCT_BUNDLE_IDENTIFIER = {app['appId']}\n".encode())
        info = plistlib.loads((project / 'App/Info.template.plist').read_bytes())
        info['CFBundleDisplayName'] = app['appName']
        write_if_changed(project / 'App/Info.plist', plistlib.dumps(info, sort_keys=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('platform', choices=['android', 'ios'])
    prepare_native(parser.parse_args().platform)
