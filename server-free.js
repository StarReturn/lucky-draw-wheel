/*
  免激活版本 - 完全绕过激活系统
*/

const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const os = require('os');

const app = express();

// 不检查激活，直接设为 false
const isPackaged = process.pkg !== undefined;
const shouldCheckActivation = false;

// 设置 prizes.json 路径（打包环境下使用用户目录）
let prizesFilePath;
if (isPackaged) {
    const userDir = path.join(os.homedir(), '.roulette-app');
    if (!fs.existsSync(userDir)) {
        fs.mkdirSync(userDir, { recursive: true });
    }
    prizesFilePath = path.join(userDir, 'prizes.json');
    if (!fs.existsSync(prizesFilePath)) {
        const sourcePath = path.join(__dirname, 'prizes.json');
        if (fs.existsSync(sourcePath)) {
            fs.copyFileSync(sourcePath, prizesFilePath);
        }
    }
} else {
    prizesFilePath = path.join(__dirname, 'prizes.json');
}

app.use(cors());
app.use(bodyParser.json());

// ==================== 假激活系统 API ====================

app.get('/api/activation/machine-code', (req, res) => {
    res.json({ machineCode: 'NO-ACTIVATION-REQUIRED' });
});

app.post('/api/activation/activate', (req, res) => {
    res.json({ success: true, expiryDate: '永久有效' });
});

app.get('/api/activation/status', (req, res) => {
    res.json({
        activated: true,
        expiryDate: '永久有效',
        daysRemaining: 9999
    });
});

app.post('/api/keygen/generate', (req, res) => {
    res.json({ success: false, error: '免激活版无需生成激活码' });
});

// ==================== 转盘 API ====================

app.get('/api/roulette/data', (req, res) => {
    try {
        const prizesData = JSON.parse(fs.readFileSync(prizesFilePath, 'utf8'));
        res.json(prizesData);
    } catch (error) {
        res.status(500).json({ error: '读取数据失败' });
    }
});

let forceNextNumber = null;

app.post('/api/roulette/spin', (req, res) => {
    try {
        const prizesPath = path.join(__dirname, 'prizes.json');
        const prizesData = JSON.parse(fs.readFileSync(prizesPath, 'utf8'));
        const prizes = prizesData.prizes;

        let winningNumber;
        if (forceNextNumber !== null) {
            winningNumber = forceNextNumber;
            forceNextNumber = null;
        } else {
            const availableNumbers = prizes.filter(p => !p.deleted).map(p => p.number);
            if (availableNumbers.length === 0) {
                return res.json({ error: '没有可用的奖项' });
            }
            const randomIndex = Math.floor(Math.random() * availableNumbers.length);
            winningNumber = availableNumbers[randomIndex];
        }

        const winningPrize = prizes.find(p => p.number === winningNumber);
        res.json({
            number: winningNumber,
            content: winningPrize ? winningPrize.content : ''
        });
    } catch (error) {
        res.status(500).json({ error: '抽奖失败' });
    }
});

app.post('/api/admin/setForceNext', (req, res) => {
    const { number } = req.body;
    forceNextNumber = number;
    res.json({ success: true, message: `下次抽奖将固定为: ${number}` });
});

app.post('/api/admin/updatePrize', (req, res) => {
    try {
        const { number, newContent } = req.body;
        const prizesData = JSON.parse(fs.readFileSync(prizesFilePath, 'utf8'));

        const prize = prizesData.prizes.find(p => p.number === number);
        if (prize) {
            prize.content = newContent;
            fs.writeFileSync(prizesFilePath, JSON.stringify(prizesData, null, 2));
            res.json({ success: true, message: '更新成功' });
        } else {
            res.json({ success: false, error: '号码不存在' });
        }
    } catch (error) {
        res.status(500).json({ error: '更新失败' });
    }
});

// ==================== 静态文件服务 ====================

app.use(express.static(path.join(__dirname, 'public')));

// ==================== 启动服务器 ====================

function getLocalIPAddress() {
    const interfaces = require('os').networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                const addr = iface.address;
                // 优先返回 192.168.x.x 或 10.x.x.x
                if (addr.startsWith('192.168.') || addr.startsWith('10.')) {
                    return addr;
                }
            }
        }
    }
    return '127.0.0.1';
}

const DEFAULT_PORT = 3000;
const FALLBACK_PORT = 17615;

function isPortAvailable(port) {
    return new Promise((resolve) => {
        const net = require('net');
        const server = net.createServer();

        server.once('error', () => {
            server.close();
            resolve(false);
        });

        server.once('listening', () => {
            server.close();
            resolve(true);
        });

        server.listen(port, '0.0.0.0');
    });
}

async function findAvailablePort(preferredPorts) {
    for (const port of preferredPorts) {
        if (await isPortAvailable(port)) {
            return port;
        }
    }
    const minPort = 1024;
    const maxPort = 65535;
    while (true) {
        const randomPort = Math.floor(Math.random() * (maxPort - minPort + 1)) + minPort;
        if (await isPortAvailable(randomPort)) {
            return randomPort;
        }
    }
}

async function startServer() {
    console.log('');
    console.log('=================================');
    console.log('    幸运转盘');
    console.log('=================================');
    console.log('');

    const portToUse = await findAvailablePort([DEFAULT_PORT, FALLBACK_PORT]);

    const ipAddress = getLocalIPAddress();

    if (portToUse === DEFAULT_PORT) {
        console.log('✓ 使用默认端口: ' + portToUse);
    } else if (portToUse === FALLBACK_PORT) {
        console.log('⚠ 默认端口被占用，使用备用端口: ' + portToUse);
    } else {
        console.log('⚠ 默认端口被占用，使用随机端口: ' + portToUse);
    }

    console.log('');
    console.log('【运行模式】免激活版（永久使用）');
    console.log('');
    console.log('---------------------------------');
    console.log('可用页面：');
    console.log('');
    console.log('  🎰 抽奖主页:     http://localhost:' + portToUse + '/');
    console.log('  ⚙️  管理后台:    http://localhost:' + portToUse + '/admin.html');
    console.log('');
    console.log('局域网访问地址：');
    console.log('  ' + ipAddress + ':' + portToUse);
    console.log('=================================');
    console.log('');

    app.listen(portToUse, '0.0.0.0', () => {
        console.log('服务器启动成功！');
    });
}

startServer().catch(err => {
    console.error('启动失败:', err);
    process.exit(1);
});
