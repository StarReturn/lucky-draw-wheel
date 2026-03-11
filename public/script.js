// 获取前端页面中的 DOM 元素
const canvas = document.getElementById('wheelCanvas');
const ctx = canvas.getContext('2d');
const spinButton = document.getElementById('spinButton');
const popup = document.getElementById('popup');
const resultText = document.getElementById('resultText');
const closePopup = document.getElementById('closePopup');
let title = document.getElementById('title')
let titleSelector = document.getElementById("titleSelector")
const luck = 5;

// 设定一些初始变量
let prizes = []; // 用于绘制转盘的完整奖品列表
let extraRotations = 5;
let currentRotation = 0;
let sectors = [];
let data = []
let titles = []
let isViewOnlyNumber=true;
let isUseWeight = false;
let speechEngineUnlocked = false;
// ==================== 修改/新增变量 (START) ====================
// 控制是否允许重复抽奖的标志，将从后端数据中读取
let isRepeat = false;
// "奖品池"，用于存放未被抽中的奖品
let availablePrizes = [];
// 标志：正在请求后端，防止重复请求
let isRequesting = false;
// ==================== 修改/新增变量 (END) ====================


// 页面加载后自动获取后端奖品数据并渲染
window.onload = async () => {
    try {
        const res = await fetch('/api/roulette/data');
        if (!res.ok) {
            throw new Error(`后端请求失败，状态码: ${res.status}`);
        }
        data = await res.json();

        // 建议：增加数据类型转换，防止从JSON读取的数字变为字符串
        data.forEach(theme => {
            if (theme.prizes && Array.isArray(theme.prizes)) {
                theme.prizes.forEach(prize => {
                    prize.number = parseInt(prize.number || 0, 10);
                    prize.weight = parseFloat(prize.weight || 0);
                });
            }
        });

        initializeDropdown(data);
        updateWheel(0);
    } catch (err) {
        console.error('获取转盘数据失败：', err);
    }
};

luck.onchange = () => {
    let selectedValue = parseInt(luck.value, 10);
    if (selectedValue === 0) {
        selectedValue = Math.floor(Math.random() * 20) + 1;
    }
    extraRotations += selectedValue;
}

// 初始化下拉框
function initializeDropdown(data) {
    data.forEach((item, index) => {
        const option = document.createElement('option');
        option.value = index;
        option.textContent = item.title;
        titleSelector.appendChild(option);
    });

    titleSelector.onchange = () => {
        const selectedIndex = parseInt(titleSelector.value);
        updateWheel(selectedIndex);
    };
}


// ==================== (1/3) 已修改的函数 (START) ====================
// 更新标题和轮盘
function updateWheel(index) {
    const selectedData = data[index];
    title.textContent = selectedData.title;
    isUseWeight = selectedData.isUseWeight;
    isViewOnlyNumber = selectedData.isViewOnlyNumber;
    isRepeat = selectedData.isRepeat || false;

    prizes = shuffleArray(selectedData.prizes); // 绘制转盘始终使用完整的奖品列表

    // 需求 1: 不允许重复时，读取 tempPrizes 作为可抽奖的奖品池
    // 如果 isRepeat 为 true 并且 tempPrizes 存在，则使用它，否则退回使用完整的 prizes
    if (isRepeat && selectedData.tempPrizes && Array.isArray(selectedData.tempPrizes)) {
        availablePrizes = [...selectedData.tempPrizes];
    } else {
        availablePrizes = [...prizes];
    }
    console.log(`转盘 "${selectedData.title}" 已加载, 奖品池剩余 ${availablePrizes.length} 个。`);
    drawWheel();
}
// ==================== (1/3) 已修改的函数 (END) ====================


/**
 * 绘制轮盘
 */
function drawWheel() {
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = Math.min(centerX, centerY);
    const sliceAngle = prizes.length > 0 ? (2 * Math.PI) / prizes.length : 0;
    const DENSITY_THRESHOLD = 200;
    const needDrawSplitLine = prizes.length <= DENSITY_THRESHOLD;
    const colors = [
        '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEEAD',
        '#D4A5A5', '#9B59B6', '#3498DB', '#E67E22', '#1ABC9C',
        '#F1C40F', '#E74C3C', '#2ECC71', '#34495E', '#16A085',
        '#27AE60', '#2980B9', '#8E44AD', '#F39C12', '#D35400'
    ];

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    sectors = []
    if (prizes.length === 0) return;

    prizes.forEach((prize, index) => {
        const startAngle = index * sliceAngle;
        const endAngle = (index + 1) * sliceAngle;

        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.arc(centerX, centerY, radius, startAngle, endAngle);
        ctx.closePath();
        ctx.fillStyle = colors[index % colors.length];
        ctx.fill();
        if (needDrawSplitLine){
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 0.5;
            ctx.stroke();
        }

        const angle = startAngle + sliceAngle / 2;
        const x = radius + Math.cos(angle) * (radius * 0.85);
        const y = radius + Math.sin(angle) * (radius * 0.85);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle + Math.PI);
        ctx.font = 'bold 14px Arial';
        ctx.fillStyle = '#FFF';
        if (isViewOnlyNumber === true) {
            ctx.fillText(prize.number, -20, 5);
        } else {
            ctx.fillText(prize.content, -20, 5);
        }
        ctx.restore();

        sectors.push({
            startAngle: startAngle,
            endAngle: endAngle,
            prize: prize
        });
    });

    ctx.beginPath();
    ctx.arc(centerX, centerY, 20, 0, 2 * Math.PI);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
}


let animationId = null;
let targetNumber = null;
let isSpinning = false;
let spinCount = 0;
let isUnlockingSpeech = false;

// ==================== (2/3) 已修改的函数 (START) ====================
spinButton.onclick = async () => {
    if (!speechEngineUnlocked && 'speechSynthesis' in window && !isUnlockingSpeech) {
        isUnlockingSpeech = true;
        const unlockUtterance = new SpeechSynthesisUtterance('');
        unlockUtterance.volume = 0;
        unlockUtterance.onend = () => {
            speechEngineUnlocked = true;
            isUnlockingSpeech = false;
            console.log("Speech synthesis engine unlocked by user gesture.");
        };
        window.speechSynthesis.speak(unlockUtterance);
    }
    spinCount++;
    const currentSpin = spinCount;

    // 如果正在请求中且有目标号码，直接重新开始动画（加速效果）
    if (isRequesting && targetNumber !== null) {
        cancelAnimationFrame(animationId);
        // 重新开始动画，使用已获取的号码
        startSpinAnimation(targetNumber, currentSpin);
        return;
    }

    // 如果正在请求中但还没有获取到号码，忽略这次点击
    if (isRequesting && targetNumber === null) {
        return;
    }

    // 如果正在动画中，取消当前动画
    if (isSpinning) {
        cancelAnimationFrame(animationId);
    }
    isSpinning = false;

    // 如果已经有目标号码，直接开始动画
    if (targetNumber !== null) {
        startSpinAnimation(targetNumber, currentSpin);
        return;
    }

    // 没有目标号码，需要获取
    if (prizes.length === 0) {
        spinCount = 0;
        return;
    }

    let selectedPrizeData; // 用于存储从后端或本地获取的奖品信息

    try {
        if (isRepeat === true) {
            // --- 不允许重复的逻辑 (调用新后端接口) ---
            isRequesting = true; // 标记正在请求
            const res = await fetch('/api/roulette/spin-norepeat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: title.textContent }),
            });

            selectedPrizeData = await res.json();
            isRequesting = false; // 请求完成

            if (!res.ok) {
                // 如果奖品池已空，后端会返回错误
                alert(selectedPrizeData.error || `抽奖失败，状态码: ${res.status}`);
                // 如果是因为奖品池重置，则静默更新数据
                if (selectedPrizeData.reset) {
                    await updateCurrentData();
                }
                targetNumber = null;
                spinCount = 0;
                return; // 中断执行
            }
            targetNumber = selectedPrizeData.number;
            console.log(`不重复模式，后端抽中: ${targetNumber}, 奖品池已在后端更新`);

        } else {
            // --- 允许重复的逻辑 (保持不变) ---
            if (!isUseWeight) {
                isRequesting = true; // 标记正在请求
                const res = await fetch('/api/roulette/spin', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title: title.textContent }),
                });
                selectedPrizeData = await res.json();
                isRequesting = false; // 请求完成
                targetNumber = selectedPrizeData.number;
            } else {
                // 概率抽奖，本地计算
                const prize = weightedRandom(prizes);
                targetNumber = prize.number;
            }
            console.log(`可重复模式，抽中: ${targetNumber}`);
        }

        // 获取到号码后开始动画
        startSpinAnimation(targetNumber, currentSpin);

    } catch (err) {
        isRequesting = false; // 出错也要重置标志
        console.error('抽奖请求失败:', err);
        alert('抽奖请求失败，请检查网络或联系管理员。');
        targetNumber = null;
        spinCount = 0;
        return;
    }
};

// 新增：开始转盘动画的函数
function startSpinAnimation(number, currentSpin) {
    isSpinning = true;

    const targetSector = sectors.find(s => s.prize.number === number);
    if (!targetSector) {
        alert(`错误：无法在转盘上找到编号为 ${number} 的奖品！`);
        isSpinning = false;
        targetNumber = null;
        spinCount = 0;
        return;
    }

    const sliceAngle = (2 * Math.PI) / prizes.length;
    const sectorCenter = (targetSector.startAngle + targetSector.endAngle) / 2;
    const randomOffset = (Math.random() - 0.5) * (sliceAngle / 2);
    const finalAngle = (270 * Math.PI / 180 - sectorCenter) + 2 * Math.PI * (extraRotations);

    animateRotation(currentRotation, finalAngle, 6000 + Math.random() * 1000, () => {
        if (currentSpin === spinCount) {
            resultText.innerHTML = isViewOnlyNumber === true
                ? `<p>${numberToChinese(number)}</p>`
                : `<p>${numberToChinese(number)}</p>` + `<p>${targetSector.prize.content}</p>`;

            compatibleSpeech(number, speechFallbackTip);
            popup.classList.remove('hidden');
            currentRotation = finalAngle % (2 * Math.PI);
            targetNumber = null;
            spinCount = 0;
            isSpinning = false;
        }
    });
}
// ==================== (2/3) 已修改的函数 (END) ====================


function animateRotation(startAngle, targetAngle, duration, callback) {
    const startTime = performance.now();

    function step(currentTime) {
        const progress = Math.min((currentTime - startTime) / duration, 1);
        const newRotation = startAngle + (targetAngle - startAngle) * easeOutExpo(progress);

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(newRotation);
        ctx.translate(-canvas.width / 2, -canvas.height / 2);
        drawWheel();
        ctx.restore();
        if (progress < 1) {
            animationId = requestAnimationFrame(step);
        } else if (callback) {
            callback();
        }
    }

    animationId = requestAnimationFrame(step);
}

function numberToChinese(num) {
    num = parseInt(num, 10);
    if (isNaN(num)) return '';
    const chineseNumbers = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    const unit = ['', '十', '百', '千', '万'];
    if (num === 0) return chineseNumbers[0];
    let result = '';
    let i = 0;
    let tempNum = num;
    while (tempNum > 0) {
        const digit = tempNum % 10;
        if (digit === 0) {
            if (result.length > 0 && result[0] !== chineseNumbers[0]) {
                result = chineseNumbers[0] + result;
            }
        } else {
            result = chineseNumbers[digit] + unit[i] + result;
        }
        tempNum = Math.floor(tempNum / 10);
        i++;
    }
    result = result.replace(/(零)+/g, '零');
    result = result.replace(/^一十/, '十');
    if (result.endsWith('零')) {
        result = result.slice(0, -1);
    }
    return result;
}

function easeOutExpo(x) {
    return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

// ==================== (3/3) 已修改/新增的函数 (START) ====================
// 需求 4: 新增一个函数，用于从后端静默更新当前转盘的数据
async function updateCurrentData() {
    try {
        const res = await fetch('/api/roulette/data');
        if (!res.ok) {
            console.error(`获取最新数据失败，状态码: ${res.status}`);
            return;
        }
        const latestData = await res.json();
        const selectedIndex = parseInt(titleSelector.value);

        // 更新全局数据对象中对应转盘的数据
        data[selectedIndex] = latestData[selectedIndex];

        const currentWheelData = data[selectedIndex];
        // 重新同步可抽奖的奖品池
        if (currentWheelData.isRepeat && currentWheelData.tempPrizes) {
            availablePrizes = [...currentWheelData.tempPrizes];
        } else {
            availablePrizes = [...currentWheelData.prizes];
        }
        console.log(`数据已同步。当前奖品池剩余 ${availablePrizes.length} 个。`);

    } catch (err) {
        console.error('同步转盘数据失败：', err);
    }
}

/**
 * 关闭弹窗
 */
closePopup.onclick = () => {
    popup.classList.add('hidden');
    extraRotations = 5;
    // 需求 4: 每次关闭弹窗后，调用函数更新当前转盘的数据状态
    updateCurrentData();
};
// ==================== (3/3) 已修改/新增的函数 (END) ====================


function shuffleArray(array) {
    if (!Array.isArray(array)) return [];
    const newArr = [...array];
    for (let i = newArr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
    }
    return newArr;
}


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

function compatibleSpeech(text, fallback) {
    if (!window.speechSynthesis) {
        fallback && fallback();
        return;
    }
    const speakText = typeof text === 'number' ? text.toString() : text;
    const langOptions = ['zh-CN', 'zh', 'en-US'];
    let selectedLang = langOptions[0];
    let utterance = null;
    for (const lang of langOptions) {
        try {
            utterance = new SpeechSynthesisUtterance(speakText);
            utterance.lang = lang;
            utterance.volume = 1;
            utterance.rate = 0.9;
            utterance.pitch = 1.1;
            selectedLang = lang;
            break;
        } catch (e) {
            continue;
        }
    }
    setTimeout(() => {
        let isSpoken = false;
        utterance.onstart = () => {
            isSpoken = true;
            console.log(`语音播报开始（语言：${selectedLang}）`, speakText);
        };
        utterance.onend = (e) => {
            if (!isSpoken) {
                console.warn('语音未实际播放（可能被浏览器静音）');
                fallback && fallback();
            }
        };
        utterance.onerror = (err) => {
            console.error('语音播报错误：', err);
            fallback && fallback();
        };
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
    }, 100);
}


function speechFallbackTip() {
    console.warn('语音播报失败或不可用，结果已通过自定义弹窗显示。');
}
