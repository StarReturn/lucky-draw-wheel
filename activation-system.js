/*
  激活系统模块
  - 机器码生成（基于硬件信息）
  - 激活码生成（支持不同期限）
  - 激活验证
*/

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

// 激活状态文件路径
const ACTIVATION_FILE = path.join(os.homedir(), '.roulette-activation');

// 密钥（用于加密，实际部署应该更复杂）
const SECRET_KEY = 'ROULETTE_ACTIVATION_KEY_2024_V1';

/**
 * 获取机器唯一标识码
 * 基于多种硬件信息生成唯一指纹
 */
function getMachineId() {
    try {
        let machineInfo = '';

        // 获取 CPU 信息
        const cpus = os.cpus();
        if (cpus && cpus.length > 0) {
            machineInfo += cpus[0].model + cpus[0].speed;
        }

        // 获取主机名
        machineInfo += os.hostname();

        // 获取系统类型
        machineInfo += os.type() + os.arch();

        // 获取网络接口 MAC 地址
        const networkInterfaces = os.networkInterfaces();
        for (const name in networkInterfaces) {
            const interfaces = networkInterfaces[name];
            for (const iface of interfaces) {
                if (!iface.internal && iface.mac && iface.mac !== '00:00:00:00:00:00') {
                    machineInfo += iface.mac;
                    break;
                }
            }
        }

        // 获取系统序列号（Windows）
        if (os.platform() === 'win32') {
            try {
                const motherboardSerial = execSync('wmic baseboard get serialnumber', { encoding: 'utf-8' });
                machineInfo += motherboardSerial.replace(/[\r\n\s]/g, '');
            } catch (e) {
                // 忽略错误
            }
        }

        // 生成 SHA256 哈希作为机器码
        const machineId = crypto.createHash('sha256').update(machineInfo + SECRET_KEY).digest('hex');

        // 返回前16位作为显示的机器码
        return machineId.substring(0, 16).toUpperCase();
    } catch (error) {
        console.error('获取机器码失败:', error);
        // 降级方案：使用简单信息
        const fallback = crypto.createHash('sha256').update(os.hostname() + os.platform() + SECRET_KEY).digest('hex');
        return fallback.substring(0, 16).toUpperCase();
    }
}

/**
 * 生成激活码
 * @param {string} machineId - 机器码
 * @param {number} durationDays - 有效天数（1, 3, 7, 30, 90, 365）
 * @returns {string} 激活码
 */
function generateActivationCode(machineId, durationDays) {
    const now = Date.now();
    const expiryDate = now + (durationDays * 24 * 60 * 60 * 1000);

    // 组合数据：机器码 + 过期时间戳 + 密钥
    const data = `${machineId}|${expiryDate}|${SECRET_KEY}`;

    // 生成签名
    const signature = crypto.createHash('sha256').update(data).digest('hex');

    // 组合最终激活码：机器码(8位) + 过期时间戳 + 签名(16位)
    const expiryHex = expiryDate.toString(16).toUpperCase();
    const activationCode = `${machineId.substring(0, 8)}-${expiryHex}-${signature.substring(0, 16)}`;

    return activationCode;
}

/**
 * 验证激活码
 * @param {string} activationCode - 激活码
 * @param {string} machineId - 当前机器码
 * @returns {object} { valid: boolean, expiryDate: number, error: string }
 */
function verifyActivationCode(activationCode, machineId) {
    try {
        const parts = activationCode.split('-');
        if (parts.length !== 3) {
            return { valid: false, error: '激活码格式错误' };
        }

        const [codePrefix, expiryHex, signature] = parts;

        // 验证机器码前缀是否匹配
        if (machineId.substring(0, 8) !== codePrefix) {
            return { valid: false, error: '激活码与此设备不匹配' };
        }

        // 解析过期时间
        const expiryDate = parseInt(expiryHex, 16);

        // 验证签名
        const data = `${machineId}|${expiryDate}|${SECRET_KEY}`;
        const expectedSignature = crypto.createHash('sha256').update(data).digest('hex');

        if (signature !== expectedSignature.substring(0, 16)) {
            return { valid: false, error: '激活码无效或已篡改' };
        }

        // 检查是否过期
        const now = Date.now();
        if (now > expiryDate) {
            return { valid: false, error: '激活码已过期' };
        }

        return { valid: true, expiryDate: expiryDate };
    } catch (error) {
        return { valid: false, error: '激活码验证失败' };
    }
}

/**
 * 保存激活状态到本地文件
 */
function saveActivation(activationCode, machineId) {
    const verification = verifyActivationCode(activationCode, machineId);
    if (!verification.valid) {
        throw new Error(verification.error);
    }

    const activationData = {
        machineId: machineId,
        activationCode: activationCode,
        expiryDate: verification.expiryDate,
        activatedAt: Date.now()
    };

    fs.writeFileSync(ACTIVATION_FILE, JSON.stringify(activationData, null, 2), 'utf-8');
    return activationData;
}

/**
 * 从本地文件读取激活状态
 */
function loadActivation() {
    try {
        if (!fs.existsSync(ACTIVATION_FILE)) {
            return null;
        }

        const data = fs.readFileSync(ACTIVATION_FILE, 'utf-8');
        const activationData = JSON.parse(data);

        // 验证保存的激活状态
        const currentMachineId = getMachineId();
        if (activationData.machineId !== currentMachineId) {
            return { valid: false, error: '设备已更换，需要重新激活' };
        }

        // 检查是否过期
        const now = Date.now();
        if (now > activationData.expiryDate) {
            return { valid: false, error: '激活已过期，请重新激活' };
        }

        return { valid: true, data: activationData };
    } catch (error) {
        return { valid: false, error: '读取激活状态失败' };
    }
}

/**
 * 清除激活状态
 */
function clearActivation() {
    try {
        if (fs.existsSync(ACTIVATION_FILE)) {
            fs.unlinkSync(ACTIVATION_FILE);
        }
        return true;
    } catch (error) {
        return false;
    }
}

/**
 * 格式化过期时间
 */
function formatExpiryDate(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN');
}

/**
 * 获取剩余天数
 */
function getRemainingDays(expiryDate) {
    const now = Date.now();
    const remaining = expiryDate - now;
    return Math.ceil(remaining / (24 * 60 * 60 * 1000));
}

module.exports = {
    getMachineId,
    generateActivationCode,
    verifyActivationCode,
    saveActivation,
    loadActivation,
    clearActivation,
    formatExpiryDate,
    getRemainingDays
};
