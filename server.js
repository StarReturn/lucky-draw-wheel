/*
  server.js
  1. 提供抽奖接口:    POST   /api/roulette/spin
  2. 获取转盘数据:     GET    /api/roulette/data
  3. 强制下次号码:     POST   /api/admin/setForceNext  (body: { number })
  4. 更新号码内容:     POST   /api/admin/updatePrize   (body: { number, newContent })
  5. 提供静态文件:      GET    / (index.html) / admin.html / ...
  6. 激活系统:         激活检查、激活码验证
*/

const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const os = require('os');
const activationSystem = require('./activation-system');

const app = express();

// 检测是否为打包环境
const isPackaged = process.pkg !== undefined;
// 开发模式下是否启用激活检查（默认false，方便调试）
const DEV_ENABLE_ACTIVATION = false;
// 禁用激活检查（设置环境变量 DISABLE_ACTIVATION=true 可完全禁用激活）
const DISABLE_ACTIVATION = process.env.DISABLE_ACTIVATION === 'true';
const shouldCheckActivation = !DISABLE_ACTIVATION && (isPackaged || DEV_ENABLE_ACTIVATION);
app.use(cors());
app.use(bodyParser.json());

// ==================== 激活系统 API ====================

/**
 * 获取机器码
 */
app.get('/api/activation/machine-code', (req, res) => {
    try {
        const machineId = activationSystem.getMachineId();
        res.json({ machineCode: machineId });
    } catch (error) {
        res.status(500).json({ error: '获取机器码失败' });
    }
});

/**
 * 激活软件
 */
app.post('/api/activation/activate', (req, res) => {
    try {
        const { activationCode } = req.body;
        const machineId = activationSystem.getMachineId();

        const verification = activationSystem.verifyActivationCode(activationCode, machineId);

        if (!verification.valid) {
            return res.json({ success: false, error: verification.error });
        }

        activationSystem.saveActivation(activationCode, machineId);
        res.json({
            success: true,
            expiryDate: activationSystem.formatExpiryDate(verification.expiryDate),
            remainingDays: activationSystem.getRemainingDays(verification.expiryDate)
        });
    } catch (error) {
        res.json({ success: false, error: error.message });
    }
});

/**
 * 检查激活状态
 */
app.get('/api/activation/status', (req, res) => {
    try {
        const activation = activationSystem.loadActivation();
        if (activation && activation.valid) {
            res.json({
                activated: true,
                remainingDays: activationSystem.getRemainingDays(activation.data.expiryDate),
                expiryDate: activationSystem.formatExpiryDate(activation.data.expiryDate)
            });
        } else {
            res.json({
                activated: false,
                error: activation ? activation.error : '未激活'
            });
        }
    } catch (error) {
        res.json({ activated: false, error: '检查激活状态失败' });
    }
});

// ==================== 激活码生成器 API (仅开发环境) ====================

/**
 * 生成激活码（仅开发环境使用）
 */
app.post('/api/keygen/generate', (req, res) => {
    // 只在开发环境或启用激活检查时才允许生成
    if (shouldCheckActivation && isPackaged) {
        return res.status(403).json({ success: false, error: '生产环境禁止使用此接口' });
    }

    try {
        const { machineCode, durationDays } = req.body;

        if (!machineCode || machineCode.length !== 16) {
            return res.json({ success: false, error: '机器码格式错误' });
        }

        if (![1, 3, 7, 30, 90, 365].includes(durationDays)) {
            return res.json({ success: false, error: '有效期参数错误' });
        }

        const activationCode = activationSystem.generateActivationCode(machineCode, durationDays);
        const expiryDate = Date.now() + (durationDays * 24 * 60 * 60 * 1000);

        res.json({
            success: true,
            activationCode: activationCode,
            machineCode: machineCode,
            durationDays: durationDays,
            expiryDate: activationSystem.formatExpiryDate(expiryDate)
        });
    } catch (error) {
        res.json({ success: false, error: error.message });
    }
});

// ==================== 激活检查中间件 ====================

// 需要激活检查的路径白名单（不需要激活的路径）
const publicPaths = [
    '/api/activation/machine-code',
    '/api/activation/activate',
    '/api/activation/status',
    '/api/keygen',
    '/activation.html',
    '/key-generator.html'
];

// 激活检查中间件
const activationMiddleware = (req, res, next) => {
    // 如果不需要检查激活，直接通过
    if (!shouldCheckActivation) {
        return next();
    }

    // 检查激活状态
    const activation = activationSystem.loadActivation();

    // 已激活用户访问 activation.html 时跳转到主页
    if (activation && activation.valid && req.path === '/activation.html') {
        return res.redirect('/');
    }

    // 检查是否在白名单中
    const isPublicPath = publicPaths.some(p => req.path.startsWith(p));
    if (isPublicPath) {
        return next();
    }

    // 已激活用户，通过
    if (activation && activation.valid) {
        return next();
    }

    // 未激活，重定向到激活页面
    if (req.path.startsWith('/api/')) {
        return res.status(403).json({ error: '软件未激活，请先激活' });
    } else {
        return res.redirect('/activation.html');
    }
};

// 应用激活检查中间件
app.use(activationMiddleware);

// ==================== 原有业务逻辑 ====================

// 读取 prizes.json
// 在打包环境下，需要将文件复制到用户目录进行读写
let prizesFilePath;

if (isPackaged) {
    // 打包环境：使用用户目录
    const userDir = path.join(os.homedir(), '.roulette-app');
    if (!fs.existsSync(userDir)) {
        fs.mkdirSync(userDir, { recursive: true });
    }
    prizesFilePath = path.join(userDir, 'prizes.json');

    // 如果用户目录中没有 prizes.json，从打包的资源中复制
    if (!fs.existsSync(prizesFilePath)) {
        const sourcePath = path.join(__dirname, 'prizes.json');
        if (fs.existsSync(sourcePath)) {
            fs.copyFileSync(sourcePath, prizesFilePath);
        }
    }
} else {
    // 开发环境：使用项目目录
    prizesFilePath = path.join(__dirname, 'prizes.json');
}

// 从文件读取并解析 JSON
function readPrizesFromFile() {
    const fileContent = fs.readFileSync(prizesFilePath, 'utf-8');
    return JSON.parse(fileContent);
}

// 将更新后的数据写回到文件
function writePrizesToFile(data) {
    fs.writeFileSync(prizesFilePath, JSON.stringify(data, null, 2), 'utf-8');
}

// 提供静态资源 (public 文件夹)
app.use(express.static(path.join(__dirname, 'public')));

/**
 * 获取当前转盘数据
 */
app.get('/api/roulette/data', (req, res) => {
    const jsonData = readPrizesFromFile();
    res.json(jsonData);
});

/**
 * 抽奖接口 (允许重复)
 */
app.post('/api/roulette/spin', (req, res) => {
    let jsonData = readPrizesFromFile();
    let title = req.body.title;
    let tempData = {};
    let resultNumber;

    for (let i = 0; i < jsonData.length; i++) {
        if (jsonData[i].title === title) {
            tempData = jsonData[i];
            break;
        }
    }

    if (tempData.forceNextNumber !== null && tempData.forceNextNumber !== undefined) {
        resultNumber = tempData.forceNextNumber;
        tempData.forceNextNumber = null;
    } else {
        const maxNumber = tempData.prizes.length;
        resultNumber = Math.floor(Math.random() * maxNumber) + 1;
    }

    const prize = tempData.prizes.find(p => p.number === resultNumber);

    if (!prize) {
        return res.status(400).json({ error: '无效的中奖号码' });
    }

    writePrizesToFile(jsonData);

    res.json({
        number: resultNumber,
        content: prize.content
    });
});


// ==================== 新增：不允许重复的抽奖接口 (START) ====================
/**
 * 不允许重复抽奖的接口
 * 1. 检查 forceNextNumber
 * 2. 从 tempPrizes 中抽取
 * 3. 从 tempPrizes 中移除已抽中的奖品
 * 4. 如果 tempPrizes 为空，则重置它
 */
app.post('/api/roulette/spin-norepeat', (req, res) => {
    let jsonData = readPrizesFromFile();
    const { title } = req.body;

    let wheelData = jsonData.find(w => w.title === title);
    if (!wheelData) {
        return res.status(404).json({ error: '找不到指定的转盘' });
    }

    // 确保 tempPrizes 存在且是一个数组
    if (!wheelData.tempPrizes || !Array.isArray(wheelData.tempPrizes)) {
        wheelData.tempPrizes = [...wheelData.prizes]; // 如果不存在，从主奖品列表复制
    }

    // 检查奖品池是否为空
    if (wheelData.tempPrizes.length === 0) {
        wheelData.tempPrizes = [...wheelData.prizes]; // 重置奖品池
        writePrizesToFile(jsonData);
        return res.status(400).json({
            error: '所有奖品都已抽完！奖品池已自动重置。',
            reset: true // 发送一个重置信号给前端
        });
    }

    let selectedPrize;
    let prizeIndex = -1;

    // 需求 3: 优先处理强制指定的号码
    if (wheelData.forceNextNumber !== null && wheelData.forceNextNumber !== undefined) {
        const forcedNumber = wheelData.forceNextNumber;
        prizeIndex = wheelData.tempPrizes.findIndex(p => p.number === forcedNumber);

        if (prizeIndex !== -1) {
            selectedPrize = wheelData.tempPrizes[prizeIndex];
            wheelData.forceNextNumber = null; // 用完后立即清除
        } else {
            // 如果指定的号码不在可抽奖池中，返回错误
            wheelData.forceNextNumber = null; // 清除无效的指定
            writePrizesToFile(jsonData);
            return res.status(400).json({ error: `指定的号码 ${forcedNumber} 不在当前的奖品池中！` });
        }
    } else {
        // 正常抽奖逻辑
        if (wheelData.isUseWeight) {
            selectedPrize = weightedRandom(wheelData.tempPrizes);
        } else {
            const randomIndex = Math.floor(Math.random() * wheelData.tempPrizes.length);
            selectedPrize = wheelData.tempPrizes[randomIndex];
        }
        prizeIndex = wheelData.tempPrizes.findIndex(p => p.number === selectedPrize.number);
    }

    if (!selectedPrize) {
        return res.status(500).json({ error: '抽奖失败，无法选定奖品' });
    }

    // 需求 2: 从 tempPrizes 中移除抽中的号码
    if (prizeIndex > -1) {
        wheelData.tempPrizes.splice(prizeIndex, 1);
    }

    writePrizesToFile(jsonData);

    res.json({
        number: selectedPrize.number,
        content: selectedPrize.content
    });
});

// 辅助函数: 权重随机
function weightedRandom(prizes) {
    if (!prizes || prizes.length === 0) return null;
    const totalWeight = prizes.reduce((sum, prize) => sum + (prize.weight || 0), 0);
    if (totalWeight === 0) {
        return prizes[Math.floor(Math.random() * prizes.length)];
    }
    const randomValue = Math.random() * totalWeight;
    let cumulativeWeight = 0;
    for (const prize of prizes) {
        cumulativeWeight += (prize.weight || 0);
        if (randomValue <= cumulativeWeight) {
            return prize;
        }
    }
    return prizes[prizes.length - 1];
}
// ==================== 新增：不允许重复的抽奖接口 (END) ====================


/**
 * 后台：设置强制下一次号码
 */
app.post('/api/admin/setForceNext', (req, res) => {
    const { number, title } = req.body;
    if (typeof number !== 'number' || number < 1 || number > 450) {
        return res.status(400).json({ error: '数字必须在 1～450 之间' });
    }

    let jsonData = readPrizesFromFile();
    for (let i = 0; i < jsonData.length; i++) {
        if (jsonData[i].title === title) {
            jsonData[i].forceNextNumber = number;
            break;
        }
    }
    writePrizesToFile(jsonData);

    res.json({ message: `已强制下一次抽奖结果为：${number}` });
});

/**
 * 后台：更新某个号码对应奖品内容
 */
app.post('/api/admin/updatePrize', (req, res) => {
    const { prize, title } = req.body;
    const number = prize.number;

    if (typeof number !== 'number' || number < 1 || number > 1000) {
        return res.status(400).json({ error: '参数不完整或号码超出范围' });
    }

    let jsonData = readPrizesFromFile();
    let tempData = {};

    for (let i = 0; i < jsonData.length; i++) {
        if (jsonData[i].title === title) {
            tempData = jsonData[i];
            break;
        }
    }

    const index = tempData.prizes.findIndex(p => p.number === number);
    if (index === -1) {
        return res.status(404).json({ error: '号码不存在' });
    }

    tempData.prizes[index].content = prize.content;
    tempData.prizes[index].weight = parseFloat(prize.weight);
    writePrizesToFile(jsonData);

    res.json({
        message: `已更新第 ${number} 号的奖品内容`,
        prize: tempData.prizes[index]
    });
});

/**
 * 后台：保存整个数据
 */
app.post('/api/admin/saveData', (req, res) => {
    const newData = req.body;
    if (!Array.isArray(newData)) {
        return res.status(400).json({ error: '无效的数据格式' });
    }

    try {
        writePrizesToFile(newData);
        res.json({ message: '数据保存成功' });
    } catch (error) {
        console.error('保存数据失败:', error);
        res.status(500).json({ error: '保存数据失败' });
    }
});

/**
 * 后台：添加或修改标题（防止数据丢失）
 */
app.post("/api/admin/addTitle", (req, res) => {
    const ytitle = req.body.ytitle;
    const newData = req.body.newFrom;
    let jsonData = readPrizesFromFile();

    const index = jsonData.findIndex(item => item.title === ytitle);

    if (index !== -1) {
        jsonData[index] = {
            ...jsonData[index],  // 保留旧数据
            ...newData,          // 覆盖新数据
            prizes: (newData.prizes && newData.prizes.length > 0)
                ? newData.prizes
                : jsonData[index].prizes
        };
    } else {
        jsonData.push(newData);
    }

    try {
        writePrizesToFile(jsonData);
        res.json({ message: 'success' });
    } catch (error) {
        console.error('添加数据失败:', error);
        res.status(500).json({ error: '添加数据失败' });
    }
});

/**
 * 后台：添加奖品
 */
app.post("/api/admin/prize", (req, res) => {
    const { newPrize, title } = req.body;
    let jsonData = readPrizesFromFile();
    for (let i = 0; i < jsonData.length; i++) {
        if (jsonData[i].title === title) {
            jsonData[i].prizes.push(newPrize);
            break;
        }
    }
    try {
        writePrizesToFile(jsonData);
        res.json({ message: '奖品添加成功' });
    } catch (error) {
        console.error('添加奖品失败:', error);
        res.status(500).json({ error: '添加奖品失败' });
    }
});

/**
 * 后台：删除奖品
 */
app.delete("/api/admin/delete", (req, res) => {
    const { title, index } = req.body;
    let jsonData = readPrizesFromFile();
    for (let i = 0; i < jsonData.length; i++) {
        if (jsonData[i].title === title) {
            jsonData[i].prizes.splice(index, 1);
            break;
        }
    }
    try {
        writePrizesToFile(jsonData);
        res.json({ message: '奖品删除成功' });
    } catch (error) {
        console.error('删除奖品失败:', error);
        res.status(500).json({ error: '删除奖品失败' });
    }
});

/**
 * 后台：删除标题
 */
app.delete("/api/admin/deleteTitle", (req, res) => {
    const { title } = req.body;
    let jsonData = readPrizesFromFile();
    const index = jsonData.findIndex(p => p.title === title);
    if (index !== -1) {
        jsonData.splice(index, 1);
    }
    try {
        writePrizesToFile(jsonData);
        res.json({ message: '标题删除成功' });
    } catch (error) {
        console.error('标题删除失败:', error);
        res.status(500).json({ error: '标题删除失败' });
    }
});

function getLocalIPAddress() {
    const interfaces = os.networkInterfaces();

    // 优先查找局域网地址（192.168.x.x 或 10.x.x.x）
    const lanPatterns = [/^192\.168\./, /^10\./];
    const candidates = [];

    for (const name in interfaces) {
        // 跳过虚拟网卡和常见虚拟机网卡
        if (name.toLowerCase().includes('virtual') ||
            name.toLowerCase().includes('vmware') ||
            name.toLowerCase().includes('vbox') ||
            name.toLowerCase().includes('bluetooth') ||
            name.toLowerCase().includes('loopback')) {
            continue;
        }

        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                candidates.push(iface.address);

                // 优先返回 192.168.x.x 或 10.x.x.x
                for (const pattern of lanPatterns) {
                    if (pattern.test(iface.address)) {
                        return iface.address;
                    }
                }
            }
        }
    }

    // 如果没有找到局域网地址，返回第一个非内部地址
    if (candidates.length > 0) {
        return candidates[0];
    }

    return '127.0.0.1';
}

/**
 * 检查端口是否可用
 */
function isPortAvailable(port) {
    return new Promise((resolve) => {
        const net = require('net');
        let completed = false;
        let checked = 0;
        const totalChecks = 2; // 检查 IPv4 和 IPv6

        const checkComplete = (available) => {
            checked++;
            if (!completed) {
                if (!available) {
                    completed = true;
                    resolve(false);
                } else if (checked === totalChecks) {
                    completed = true;
                    resolve(true);
                }
            }
        };

        // 检查 IPv4
        const server4 = net.createServer();
        server4.once('error', () => checkComplete(false));
        server4.once('listening', () => {
            server4.close();
            checkComplete(true);
        });
        server4.listen(port, '0.0.0.0', () => {
            // 端口绑定成功
        });

        // 检查 IPv6
        const server6 = net.createServer();
        server6.once('error', () => checkComplete(false));
        server6.once('listening', () => {
            server6.close();
            checkComplete(true);
        });
        server6.listen(port, '::', () => {
            // 端口绑定成功
        });

        // 超时处理
        setTimeout(() => {
            if (!completed) {
                completed = true;
                resolve(false);
            }
        }, 1000);
    });
}

/**
 * 查找一个可用端口
 */
async function findAvailablePort(preferredPorts) {
    const net = require('net');

    // 首先尝试首选端口
    for (const port of preferredPorts) {
        const available = await isPortAvailable(port);
        if (available) {
            return port;
        }
    }

    // 如果首选端口都不可用，随机选择一个端口
    const minPort = 1024;
    const maxPort = 65535;
    let attempts = 0;
    const maxAttempts = 100;

    while (attempts < maxAttempts) {
        // 生成随机端口
        const randomPort = Math.floor(Math.random() * (maxPort - minPort + 1)) + minPort;

        // 检查端口是否可用
        const available = await isPortAvailable(randomPort);
        if (available) {
            return randomPort;
        }

        attempts++;
    }

    // 如果随机尝试都失败，返回0让系统自动分配
    return 0;
}

const DEFAULT_PORT = 3000;
const FALLBACK_PORT = 17615;

// 显示页面链接的函数
function displayPageLinks(currentPort, isFallback) {
    console.log('');
    console.log('---------------------------------');
    console.log('可用页面：');
    console.log('');

    const baseUrl = `http://localhost:${currentPort}`;

    // 开发环境显示所有页面
    if (!shouldCheckActivation) {
        console.log(`  🎰 抽奖主页:     ${baseUrl}/`);
        console.log(`  ⚙️  管理后台:    ${baseUrl}/admin.html`);
        console.log(`  🔑 激活码生成器: ${baseUrl}/key-generator.html`);
        console.log(`  🔐 激活页面:     ${baseUrl}/activation.html`);
    } else {
        // 打包环境只显示主页和管理页面
        const activation = activationSystem.loadActivation();
        if (activation && activation.valid) {
            console.log(`  🎰 抽奖主页:     ${baseUrl}/`);
            console.log(`  ⚙️  管理后台:    ${baseUrl}/admin.html`);
        } else {
            console.log(`  🔐 激活页面:     ${baseUrl}/activation.html`);
            console.log('');
            console.log('  (激活后可访问抽奖主页和管理后台)');
        }
    }

    console.log('');
    console.log('局域网访问地址：');
    console.log(`  ${getLocalIPAddress()}:${currentPort}`);
    console.log('');
    console.log('=================================');
    console.log('');
}

// 启动服务器的函数
async function startServer() {
    const envPort = process.env.PORT;
    const preferredPorts = envPort ? [parseInt(envPort)] : [DEFAULT_PORT, FALLBACK_PORT];

    console.log('');
    console.log('=================================');
    console.log('    幸运转盘');
    console.log('=================================');
    console.log('');
    console.log('正在查找可用端口...');

    // 查找可用端口
    const availablePort = await findAvailablePort(preferredPorts);

    let portToUse = availablePort;
    let isRandom = false;

    // 如果随机端口
    if (availablePort !== DEFAULT_PORT && availablePort !== FALLBACK_PORT) {
        if (!envPort) {
            console.log(`⚠ 默认端口 ${DEFAULT_PORT} 和 ${FALLBACK_PORT} 均被占用`);
        }
        console.log(`✓ 使用随机端口: ${availablePort}`);
        isRandom = true;
    } else if (availablePort === FALLBACK_PORT) {
        console.log(`⚠ 默认端口 ${DEFAULT_PORT} 被占用，使用备用端口 ${FALLBACK_PORT}`);
    } else {
        console.log(`✓ 使用默认端口: ${DEFAULT_PORT}`);
    }

    console.log('');

    // 显示激活状态
    if (shouldCheckActivation) {
        const activation = activationSystem.loadActivation();
        if (activation && activation.valid) {
            const remainingDays = activationSystem.getRemainingDays(activation.data.expiryDate);
            console.log('【激活状态】已激活');
            console.log('【到期时间】' + activationSystem.formatExpiryDate(activation.data.expiryDate));
            console.log('【剩余天数】' + remainingDays + ' 天');
        } else {
            console.log('【激活状态】未激活');
            console.log('【机器码】' + activationSystem.getMachineId());
            console.log('');
            console.log('请在浏览器中访问激活页面进行激活。');
        }
    } else {
        console.log('【运行模式】开发模式（激活检查已禁用）');
    }

    displayPageLinks(portToUse, isRandom);

    // 启动服务器
    const server = app.listen(portToUse, () => {
        // 服务器已成功启动
    });

    server.on('error', (err) => {
        console.error('服务器启动失败:', err);
        process.exit(1);
    });
}

// 启动服务器
startServer().catch(err => {
    console.error('启动服务器时出错:', err);
    process.exit(1);
});