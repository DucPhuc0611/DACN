#!/usr/bin/env node
/**
 * Tự động khởi tạo & gắn plugin Swift CoreNFC vào dự án Xcode Capacitor 6.
 * Chạy trên macOS sau khi `npm install`:
 *   npm run setup:ios
 *   npm run open:ios
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');
const nativeSrcDir = path.join(appRoot, 'native-ios');
const iosDir = path.join(appRoot, 'ios');
const iosAppDir = path.join(iosDir, 'App', 'App');
const pbxprojPath = path.join(iosDir, 'App', 'App.xcodeproj', 'project.pbxproj');
const infoPlistPath = path.join(iosAppDir, 'Info.plist');
const storyboardPath = path.join(iosAppDir, 'Base.lproj', 'Main.storyboard');

function run(cmd) {
    console.log(`\n> ${cmd}`);
    execSync(cmd, { cwd: appRoot, stdio: 'inherit' });
}

// 1. Tạo dự án iOS Capacitor nếu chưa có
if (!fs.existsSync(iosDir)) {
    run('npx cap add ios');
} else {
    console.log('[OK] Thư mục ios/ đã tồn tại, bỏ qua cap add ios.');
}

// 2. Chép các tệp Swift CoreNFC & App.entitlements vào ios/App/App/
for (const fileName of ['SSANfcPlugin.swift', 'SSABridgeViewController.swift', 'App.entitlements']) {
    const src = path.join(nativeSrcDir, fileName);
    const dest = path.join(iosAppDir, fileName);
    fs.copyFileSync(src, dest);
    console.log(`[OK] Đã sao chép ${fileName} -> ios/App/App/${fileName}`);
}

// 3. Gắn SSABridgeViewController vào Main.storyboard
if (fs.existsSync(storyboardPath)) {
    let sb = fs.readFileSync(storyboardPath, 'utf8');
    if (!sb.includes('SSABridgeViewController')) {
        sb = sb.replace(
            /customClass="CAPBridgeViewController"(\s+customModule="Capacitor")?/g,
            'customClass="SSABridgeViewController" customModule="App" customModuleProvider="target"'
        );
        fs.writeFileSync(storyboardPath, sb, 'utf8');
        console.log('[OK] Đã cấu hình Main.storyboard sử dụng SSABridgeViewController.');
    } else {
        console.log('[OK] Main.storyboard đã dùng SSABridgeViewController.');
    }
}

// 4. Bổ sung quyền CoreNFC, Camera & danh sách AID ISO 7816 CCCD Việt Nam vào Info.plist
if (fs.existsSync(infoPlistPath)) {
    let plist = fs.readFileSync(infoPlistPath, 'utf8');
    const entries = [];

    if (!plist.includes('<key>NFCReaderUsageDescription</key>')) {
        entries.push(
            '\t<key>NFCReaderUsageDescription</key>\n' +
            '\t<string>SSA Hotel PMS cần quyền đọc thẻ NFC và CCCD gắn chip để cấp khóa và mở cửa phòng.</string>'
        );
    }
    if (!plist.includes('<key>NSCameraUsageDescription</key>')) {
        entries.push(
            '\t<key>NSCameraUsageDescription</key>\n' +
            '\t<string>SSA Hotel PMS cần quyền Camera để quét ảnh/mã QR trên CCCD/Hộ chiếu khi làm thủ tục nhận phòng.</string>'
        );
    }
    if (!plist.includes('<key>com.apple.developer.nfc.readersession.iso7816.select-identifiers</key>')) {
        entries.push(
            '\t<key>com.apple.developer.nfc.readersession.iso7816.select-identifiers</key>\n' +
            '\t<array>\n' +
            '\t\t<string>A0000002471001</string>\n' +
            '\t\t<string>A0000002472001</string>\n' +
            '\t\t<string>D2760000850101</string>\n' +
            '\t</array>'
        );
    }

    if (entries.length) {
        const closeIdx = plist.lastIndexOf('</dict>');
        if (closeIdx === -1) throw new Error('Info.plist không hợp lệ (không tìm thấy thẻ </dict>).');
        plist = plist.slice(0, closeIdx) + entries.join('\n') + '\n' + plist.slice(closeIdx);
        fs.writeFileSync(infoPlistPath, plist, 'utf8');
        console.log('[OK] Đã bổ sung NFCReaderUsageDescription, NSCameraUsageDescription & AID A0000002471001 vào Info.plist.');
    } else {
        console.log('[OK] Info.plist đã có đầy đủ khóa quyền CoreNFC và CCCD ISO 7816.');
    }
}

// 5. Đăng ký các tệp Swift & CODE_SIGN_ENTITLEMENTS vào App.xcodeproj/project.pbxproj (an toàn & idempotent)
if (fs.existsSync(pbxprojPath)) {
    let pbx = fs.readFileSync(pbxprojPath, 'utf8');

    const IDS = {
        pluginFileRef: '50A100012400000100000001',
        pluginBuildFile: '50A100012400000100000002',
        vcFileRef: '50A100012400000100000003',
        vcBuildFile: '50A100012400000100000004',
        entFileRef: '50A100012400000100000005'
    };

    const insertAfterAnchor = (content, anchorRegex, lineToInsert) => {
        if (content.includes(lineToInsert.trim())) return content;
        const match = content.match(anchorRegex);
        if (!match) return content;
        const idx = match.index + match[0].length;
        return content.slice(0, idx) + '\n' + lineToInsert + content.slice(idx);
    };

    // PBXBuildFile
    pbx = insertAfterAnchor(
        pbx,
        /\/\* Begin PBXBuildFile section \*\//,
        `\t\t${IDS.pluginBuildFile} /* SSANfcPlugin.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${IDS.pluginFileRef} /* SSANfcPlugin.swift */; };\n` +
        `\t\t${IDS.vcBuildFile} /* SSABridgeViewController.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${IDS.vcFileRef} /* SSABridgeViewController.swift */; };`
    );

    // PBXFileReference
    pbx = insertAfterAnchor(
        pbx,
        /\/\* Begin PBXFileReference section \*\//,
        `\t\t${IDS.pluginFileRef} /* SSANfcPlugin.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = SSANfcPlugin.swift; sourceTree = "<group>"; };\n` +
        `\t\t${IDS.vcFileRef} /* SSABridgeViewController.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = SSABridgeViewController.swift; sourceTree = "<group>"; };\n` +
        `\t\t${IDS.entFileRef} /* App.entitlements */ = {isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = App.entitlements; sourceTree = "<group>"; };`
    );

    // PBXGroup (thêm cạnh AppDelegate.swift trong nhóm App)
    pbx = insertAfterAnchor(
        pbx,
        /[A-F0-9]{24} \/\* AppDelegate\.swift \*\/,/,
        `\t\t\t\t${IDS.pluginFileRef} /* SSANfcPlugin.swift */,\n` +
        `\t\t\t\t${IDS.vcFileRef} /* SSABridgeViewController.swift */,\n` +
        `\t\t\t\t${IDS.entFileRef} /* App.entitlements */,`
    );

    // PBXSourcesBuildPhase (thêm vào danh sách biên dịch Swift cạnh AppDelegate.swift in Sources)
    pbx = insertAfterAnchor(
        pbx,
        /[A-F0-9]{24} \/\* AppDelegate\.swift in Sources \*\/,/,
        `\t\t\t\t${IDS.pluginBuildFile} /* SSANfcPlugin.swift in Sources */,\n` +
        `\t\t\t\t${IDS.vcBuildFile} /* SSABridgeViewController.swift in Sources */,`
    );

    // Gắn CODE_SIGN_ENTITLEMENTS vào cả Debug và Release của App target
    if (!pbx.includes('CODE_SIGN_ENTITLEMENTS = App/App.entitlements;')) {
        pbx = pbx.replace(
            /(\t\t\t\tINFOPLIST_FILE = App\/Info\.plist;)/g,
            '\t\t\t\tCODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n$1'
        );
    }

    fs.writeFileSync(pbxprojPath, pbx, 'utf8');
    console.log('[OK] Đã đăng ký SSANfcPlugin.swift, SSABridgeViewController.swift và App.entitlements vào Xcode project.');
}

// 6. Đồng bộ Capacitor
run('npx cap sync ios');

console.log('\n=========================================================');
console.log('HOÀN TẤT THIẾT LẬP APP iOS CoreNFC!');
console.log('Bước tiếp theo trên máy Mac:');
console.log('  1. Chạy: npm run open:ios');
console.log('  2. Trong Xcode -> Target "App" -> Signing & Capabilities:');
console.log('     - Chọn Apple Developer Team của bạn (cần tài khoản có quyền Near Field Communication Tag Reading)');
console.log('     - Xác nhận đã có capability "Near Field Communication Tag Reading"');
console.log('  3. Cắm iPhone (iPhone XS trở lên, iOS 15+) và bấm Run (Cmd + R).');
console.log('=========================================================');
