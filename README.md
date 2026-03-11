# Lucky Draw Wheel (幸运转盘)

一个基于 Node.js 和 Express 的多功能幸运转盘应用，支持自定义奖品、权重设置、后台管理等功能。

## 功能特点

- **多种转盘模式**: 支持创建多个不同的转盘，每个转盘可独立配置
- **自定义奖品**: 可添加、编辑、删除奖品，支持最多 450 个奖品
- **权重系统**: 支持自定义每个奖品的中奖权重
- **不重复抽奖**: 支持奖品抽完自动重置
- **后台管理**: 完整的管理后台，可实时修改奖品配置
- **强制结果**: 管理员可指定下一次抽奖结果
- **激活系统**: 支持机器码激活，保护软件版权
- **响应式设计**: 支持手机和电脑端访问
- **PWA 支持**: 可安装到主屏幕，离线使用

## 技术栈

- **后端**: Node.js + Express
- **前端**: 原生 JavaScript + Canvas
- **打包**: pkg (跨平台可执行文件)
- **样式**: 自定义 CSS

## 安装与运行

### 环境要求

- Node.js 18+
- npm 或 yarn

### 开发模式运行

```bash
# 安装依赖
npm install

# 启动服务器
npm start
```

启动后访问：
- 主页：http://localhost:3000
- 管理后台：http://localhost:3000/admin.html

### 打包为可执行文件

```bash
# Windows 版本
npm run build:win

# Linux 版本
npm run build:linux

# macOS 版本
npm run build:mac

# 免激活版本
npm run build:no-activation
```

## 项目结构

```
roulette-app/
├── public/                 # 前端静态资源
│   ├── index.html         # 抽奖主页
│   ├── admin.html         # 管理后台
│   ├── activation.html    # 激活页面
│   ├── key-generator.html # 激活码生成器
│   ├── script.js          # 前端逻辑
│   ├── style.css          # 样式文件
│   ├── manifest.json      # PWA 配置
│   └── img/               # 图片资源
├── server.js              # 主服务器
├── server-free.js         # 免激活版本
├── activation-system.js   # 激活系统
├── prizes.json            # 奖品配置
├── package.json           # 项目配置
└── README.md              # 项目说明
```

## API 接口

### 抽奖相关

| 接口 | 方法 | 说明 |
|------|------|------|
| /api/roulette/data | GET | 获取转盘数据 |
| /api/roulette/spin | POST | 进行抽奖 |
| /api/roulette/spin-norepeat | POST | 不重复抽奖 |

### 管理相关

| 接口 | 方法 | 说明 |
|------|------|------|
| /api/admin/setForceNext | POST | 设置下次中奖号码 |
| /api/admin/updatePrize | POST | 更新奖品内容 |
| /api/admin/saveData | POST | 保存完整数据 |
| /api/admin/addTitle | POST | 添加/修改转盘 |
| /api/admin/prize | POST | 添加奖品 |
| /api/admin/delete | DELETE | 删除奖品 |
| /api/admin/deleteTitle | DELETE | 删除转盘 |

### 激活相关

| 接口 | 方法 | 说明 |
|------|------|------|
| /api/activation/machine-code | GET | 获取机器码 |
| /api/activation/activate | POST | 激活软件 |
| /api/activation/status | GET | 检查激活状态 |

## 配置说明

### prizes.json 结构

```json
[
  {
    "title": "转盘名称",
    "prizes": [
      {
        "number": 1,
        "content": "奖品内容",
        "weight": 1.0
      }
    ],
    "forceNextNumber": null,
    "isUseWeight": false,
    "tempPrizes": []
  }
]
```

## 许可证

ISC License

## 注意事项

1. 首次运行请确保安装所有依赖
2. 打包后的可执行文件会进行激活验证
3. 奖品数据保存在 prizes.json 文件中，请定期备份
4. 管理后台可进行所有配置操作，请妥善保管访问地址
