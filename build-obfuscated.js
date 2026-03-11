/*
  构建脚本 - 代码混淆 + 打包
  用于构建受保护的发布版本
*/

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const JavaScriptObfuscator = require('javascript-obfuscator');

// 混淆配置
const obfuscationConfig = {
    compact: true,
    controlFlowFlattening: true,
    controlFlowFlatteningThreshold: 0.5,
    deadCodeInjection: true,
    deadCodeInjectionThreshold: 0.3,
    debugProtection: true, // 启用反调试保护
    debugProtectionInterval: 400,
    disableConsoleOutput: true, // 禁用 console 输出
    identifierNamesGenerator: 'hexadecimal',
    log: false,
    numbersToExpressions: true,
    renameGlobals: true, // 启用全局变量重命名
    selfDefending: true, // 启用自我保护
    simplify: true,
    splitStrings: true,
    splitStringsChunkLength: 3, // 更小的块大小
    stringArray: true,
    stringArrayCallsTransform: true,
    stringArrayEncoding: ['rc4', 'base64'], // 使用更强大的编码
    stringArrayIndexesType: ['hexadecimal-number'],
    stringArrayIndexShift: true,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayWrappersCount: 3, // 更多包装器
    stringArrayWrappersChainedCalls: true,
    stringArrayWrappersParametersMaxCount: 5,
    stringArrayWrappersType: 'function',
    stringArrayThreshold: 1,
    transformObjectKeys: true,
    unicodeEscapeSequence: false,
    seed: Math.floor(Math.random() * 10000), // 随机种子
    target: 'node'
};

// 需要混淆的文件列表
const filesToObfuscate = [
    'activation-system.js',
    'server.js'  // 混淆主服务器文件
];

// 清理输出目录
function cleanOutputDir() {
    const distDir = path.join(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
        fs.rmSync(distDir, { recursive: true, force: true });
    }
    fs.mkdirSync(distDir, { recursive: true });
    console.log('✓ 已清理输出目录');
}

// 混淆文件
function obfuscateFile(filePath) {
    const fileName = path.basename(filePath);
    console.log(`正在混淆: ${fileName}...`);

    const sourceCode = fs.readFileSync(filePath, 'utf-8');
    const obfuscatedCode = JavaScriptObfuscator.obfuscate(sourceCode, obfuscationConfig).getObfuscatedCode();

    return obfuscatedCode;
}

// 复制不需要混淆的文件
function copyFile(srcPath, destPath) {
    const destDir = path.dirname(destPath);
    if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
    }
    fs.copyFileSync(srcPath, destPath);
}

// 构建过程
async function build() {
    console.log('=================================');
    console.log('  开始构建混淆版本');
    console.log('=================================\n');

    // 1. 清理输出目录
    cleanOutputDir();

    const distDir = path.join(__dirname, 'dist');

    // 2. 混淆指定的文件
    for (const file of filesToObfuscate) {
        const srcPath = path.join(__dirname, file);
        if (fs.existsSync(srcPath)) {
            const obfuscatedCode = obfuscateFile(srcPath);
            const destPath = path.join(distDir, file);
            fs.writeFileSync(destPath, obfuscatedCode, 'utf-8');
            console.log(`✓ 已混淆: ${file}\n`);
        } else {
            console.log(`⚠ 跳过不存在的文件: ${file}\n`);
        }
    }

    // 3. 复制其他必要文件（注意：server.js 和 activation-system.js 已被混淆，不需要复制）
    const filesToCopy = [
        'package.json',
        'prizes.json',
        'public',
        'favicon.ico',
        'logo.ico'
    ];

    console.log('复制其他文件...');
    for (const file of filesToCopy) {
        const srcPath = path.join(__dirname, file);
        const destPath = path.join(distDir, file);
        if (fs.existsSync(srcPath)) {
            const stat = fs.statSync(srcPath);
            if (stat.isDirectory()) {
                // 递归复制目录
                copyDirectory(srcPath, destPath);
                console.log(`✓ 已复制目录: ${file}/`);
            } else {
                copyFile(srcPath, destPath);
                console.log(`✓ 已复制文件: ${file}`);
            }
        }
    }
    console.log('');

    // 4. 修改 server.js 使用混淆后的 activation-system
    console.log('修改 server.js 引用...');
    const serverJsPath = path.join(distDir, 'server.js');
    let serverContent = fs.readFileSync(serverJsPath, 'utf-8');

    // 确保 server.js 可以找到混淆后的模块（pkg 会处理）
    console.log('✓ server.js 已准备就绪\n');

    // 5. 创建构建后的 package.json
    console.log('创建发布用 package.json...');
    const pkgJson = require('./package.json');
    const releasePkg = {
        name: pkgJson.name,
        version: pkgJson.version,
        description: pkgJson.description,
        main: 'server.js',
        bin: 'server.js',
        dependencies: pkgJson.dependencies
    };
    fs.writeFileSync(
        path.join(distDir, 'package.json'),
        JSON.stringify(releasePkg, null, 2),
        'utf-8'
    );
    console.log('✓ package.json 已创建\n');

    console.log('=================================');
    console.log('  混淆构建完成！');
    console.log('=================================\n');
    console.log('输出目录: ./dist/');
    console.log('');
    console.log('下一步: 在 dist 目录下运行以下命令打包 EXE:');
    console.log('  cd dist');
    console.log('  npm run build:win');
    console.log('');
}

// 递归复制目录
function copyDirectory(src, dest) {
    if (!fs.existsSync(dest)) {
        fs.mkdirSync(dest, { recursive: true });
    }
    const entries = fs.readdirSync(src, { withFileTypes: true });
    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);
        if (entry.isDirectory()) {
            copyDirectory(srcPath, destPath);
        } else {
            fs.copyFileSync(srcPath, destPath);
        }
    }
}

// 运行构建
build().catch(err => {
    console.error('构建失败:', err);
    process.exit(1);
});
