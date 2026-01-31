const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const session = require('express-session');
const crypto = require('crypto');

const PORT = 28789;
const DATA_FILE = path.join(__dirname, 'data', 'sites.json');
const CONFIG_FILE = path.join(__dirname, 'data', 'config.json');

// 初始化配置
function initConfig() {
    if (!fs.existsSync(CONFIG_FILE)) {
        const defaultConfig = {
            admin: {
                username: 'admin',
                password: '', // 将被加密存储
                passwordHash: '21232f297a57a5a743894a0e4a801fc3', // admin的MD5
                secret2FA: '', // Google Authenticator secret
                enable2FA: false,
                ipWhitelist: ['127.0.0.1', 'localhost'],
                enableIPWhitelist: false
            },
            security: {
                maxLoginAttempts: 5,
                lockoutTime: 15 * 60 * 1000, // 15分钟
                sessionTimeout: 2 * 60 * 60 * 1000 // 2小时
            },
            lastUpdated: new Date().toISOString()
        };
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2));
        return defaultConfig;
    }
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
}

// 读取数据
function readData() {
    try {
        const data = fs.readFileSync(DATA_FILE, 'utf8');
        return JSON.parse(data);
    } catch (e) {
        return { categories: [], sites: [], settings: {} };
    }
}

// 保存数据
function saveData(data) {
    data.lastUpdated = new Date().toISOString();
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// 读取配置
function readConfig() {
    return initConfig();
}

// 保存配置
function saveConfig(config) {
    config.lastUpdated = new Date().toISOString();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

// 生成验证码
function generateCaptcha() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let captcha = '';
    for (let i = 0; i < 5; i++) {
        captcha += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return captcha;
}

// MD5 哈希
function md5(str) {
    return crypto.createHash('md5').update(str).digest('hex');
}

// TOTP 验证
function verifyTOTP(secret, token) {
    try {
        const otpauth = require('otpauth');
        const totp = new otpauth.TOTP({ secret: otpauth.Secret.fromBase32(secret) });
        return totp.validate({ token: token, window: 1 }) !== null;
    } catch (e) {
        return false;
    }
}

// 生成Google Authenticator Secret
function generateSecret() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let secret = '';
    for (let i = 0; i < 16; i++) {
        secret += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return secret;
}

// 登录锁定存储
const loginAttempts = new Map();

// 检查IP是否在白名单
function isIPWhitelisted(clientIP, config) {
    if (!config.admin.enableIPWhitelist) return true;
    
    // 清理IP地址
    const cleanIP = clientIP.replace(/^::1$/, '127.0.0.1');
    
    return config.admin.ipWhitelist.some(whitelistIP => {
        if (whitelistIP === cleanIP) return true;
        // 支持CIDR格式
        if (whitelistIP.includes('/')) {
            const [subnet, bits] = whitelistIP.split('/');
            const mask = parseInt(bits);
            const ip = require('crypto').createHash('md5').update(cleanIP).digest('hex');
            // 简化处理，实际应该用位运算
            return cleanIP.startsWith(subnet);
        }
        return false;
    });
}

// 生成otpauth URI
function getOtpauthURI(secret, username, issuer) {
    return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(username)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// 生成二维码SVG
function generateQRCodeSVG(otpauthURI, size = 200) {
    // 简化版本，返回一个SVG占位符
    // 实际应该使用qrcode库
    return `
        <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
            <rect width="100%" height="100%" fill="white"/>
            <text x="50%" y="45%" text-anchor="middle" font-size="14">请使用Google Authenticator扫描</text>
            <text x="50%" y="55%" text-anchor="middle" font-size="12" fill="#666">或手动输入密钥</text>
        </svg>
    `;
}

// 静态文件服务
function serveStaticFile(res, filePath, contentType) {
    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404);
            res.end('Not Found');
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content);
        }
    });
}

// 登录页面HTML
const loginPageHTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>登录 - 导航站管理后台</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .login-container {
            background: white;
            padding: 40px;
            border-radius: 16px;
            box-shadow: 0 20px 60px rgba(0,0,0,0.3);
            width: 100%;
            max-width: 400px;
        }
        .login-container h1 {
            text-align: center;
            margin-bottom: 30px;
            color: #333;
        }
        .form-group { margin-bottom: 20px; }
        .form-group label {
            display: block;
            margin-bottom: 8px;
            font-weight: 500;
            color: #555;
        }
        .form-group input {
            width: 100%;
            padding: 12px 16px;
            border: 2px solid #e0e0e0;
            border-radius: 8px;
            font-size: 16px;
            transition: border-color 0.3s;
        }
        .form-group input:focus {
            outline: none;
            border-color: #667eea;
        }
        .captcha-container {
            display: flex;
            gap: 10px;
            align-items: center;
        }
        .captcha-container input { flex: 1; }
        .captcha-img {
            width: 120px;
            height: 44px;
            background: #f0f0f0;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 24px;
            font-weight: bold;
            letter-spacing: 8px;
            color: #333;
            cursor: pointer;
            user-select: none;
        }
        .btn {
            width: 100%;
            padding: 14px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            border: none;
            border-radius: 8px;
            font-size: 16px;
            font-weight: 600;
            cursor: pointer;
            transition: transform 0.2s, box-shadow 0.2s;
        }
        .btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 10px 20px rgba(102, 126, 234, 0.4);
        }
        .error {
            background: #fee;
            color: #c00;
            padding: 12px;
            border-radius: 8px;
            margin-bottom: 20px;
            display: none;
        }
        .2fa-section {
            display: none;
            margin-top: 20px;
            padding-top: 20px;
            border-top: 1px solid #eee;
        }
        .2fa-section.show { display: block; }
    </style>
</head>
<body>
    <div class="login-container">
        <h1>🚀 管理后台登录</h1>
        <div id="error" class="error"></div>
        <form id="loginForm">
            <div class="form-group">
                <label>用户名</label>
                <input type="text" id="username" name="username" required autocomplete="username">
            </div>
            <div class="form-group">
                <label>密码</label>
                <input type="password" id="password" name="password" required autocomplete="current-password">
            </div>
            <div class="form-group">
                <label>验证码</label>
                <div class="captcha-container">
                    <input type="text" id="captcha" name="captcha" maxlength="5" required autocomplete="off">
                    <div id="captchaImg" class="captcha-img" onclick="refreshCaptcha()"></div>
                </div>
            </div>
            <div id="2faSection" class="2fa-section">
                <div class="form-group">
                    <label>Google Authenticator 验证码</label>
                    <input type="text" id="totp" name="totp" maxlength="6" autocomplete="off" placeholder="6位数字验证码">
                </div>
            </div>
            <button type="submit" class="btn">登录</button>
        </form>
    </div>
    <script>
        let currentCaptcha = '';
        
        function refreshCaptcha() {
            fetch('/api/captcha')
                .then(r => r.json())
                .then(data => {
                    document.getElementById('captchaImg').textContent = data.captcha;
                    currentCaptcha = data.captcha;
                });
        }
        
        document.getElementById('loginForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const username = document.getElementById('username').value;
            const password = document.getElementById('password').value;
            const captcha = document.getElementById('captcha').value;
            const totp = document.getElementById('totp').value;
            
            const errorEl = document.getElementById('error');
            errorEl.style.display = 'none';
            
            const res = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password, captcha, totp })
            });
            
            const result = await res.json();
            
            if (result.success) {
                window.location.href = '/admin.html';
            } else {
                errorEl.textContent = result.message;
                errorEl.style.display = 'block';
                if (result.need2FA) {
                    document.getElementById('2faSection').classList.add('show');
                }
                refreshCaptcha();
            }
        });
        
        refreshCaptcha();
    </script>
</body>
</html>`;

// API 路由
const routes = {
    // 获取验证码
    'GET /api/captcha': (req, res) => {
        const captcha = generateCaptcha();
        req.session.captcha = captcha;
        req.session.captchaTime = Date.now();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ captcha }));
    },
    
    // 登录
    'POST /api/login': (req, res) => {
        const clientIP = req.socket.remoteAddress || req.connection.remoteAddress;
        const config = readConfig();
        
        // 检查IP白名单
        if (!isIPWhitelisted(clientIP, config)) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'IP不在白名单中' }));
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const { username, password, captcha, totp } = JSON.parse(body);
                
                // 检查登录锁定
                const attempts = loginAttempts.get(clientIP) || { count: 0, time: 0 };
                if (attempts.count >= config.security.maxLoginAttempts) {
                    if (Date.now() - attempts.time < config.security.lockoutTime) {
                        const remaining = Math.ceil((config.security.lockoutTime - (Date.now() - attempts.time)) / 60000);
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        return res.end(JSON.stringify({ success: false, message: `登录锁定，请${remaining}分钟后重试` }));
                    }
                    loginAttempts.delete(clientIP);
                }
                
                // 验证验证码
                if (!req.session.captcha || captcha.toUpperCase() !== req.session.captcha.toUpperCase()) {
                    loginAttempts.set(clientIP, { count: (attempts.count || 0) + 1, time: Date.now() });
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ success: false, message: '验证码错误' }));
                }
                
                // 验证用户名和密码
                const expectedHash = config.admin.passwordHash;
                const inputHash = md5(password);
                
                if (username !== config.admin.username || inputHash !== expectedHash) {
                    loginAttempts.set(clientIP, { count: (attempts.count || 0) + 1, time: Date.now() });
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ success: false, message: '用户名或密码错误' }));
                }
                
                // 验证2FA
                if (config.admin.enable2FA && config.admin.secret2FA) {
                    if (!totp || !verifyTOTP(config.admin.secret2FA, totp)) {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        return res.end(JSON.stringify({ success: false, message: '2FA验证码错误', need2FA: true }));
                    }
                }
                
                // 登录成功
                loginAttempts.delete(clientIP);
                req.session.loggedIn = true;
                req.session.username = username;
                req.session.loginTime = Date.now();
                
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: '请求格式错误' }));
            }
        });
    },
    
    // 登出
    'POST /api/logout': (req, res) => {
        req.session.destroy();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
    },
    
    // 检查登录状态
    'GET /api/checkAuth': (req, res) => {
        const clientIP = req.socket.remoteAddress || req.connection.remoteAddress;
        const config = readConfig();
        
        // 检查白名单
        if (isIPWhitelisted(clientIP, config)) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ loggedIn: true, whitelisted: true }));
        }
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ 
            loggedIn: req.session.loggedIn, 
            whitelisted: false,
            username: req.session.username 
        }));
    },
    
    'GET /api/data': (req, res) => {
        const clientIP = req.socket.remoteAddress || req.connection.remoteAddress;
        const config = readConfig();
        
        // 检查白名单
        if (!isIPWhitelisted(clientIP, config) && !req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        const data = readData();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, data }));
    },
    
    'POST /api/data': (req, res) => {
        if (!req.session.loggedIn && !isIPWhitelisted(req.socket.remoteAddress, readConfig())) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const newData = JSON.parse(body);
                saveData(newData);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, message: '保存成功' }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: '保存失败' }));
            }
        });
    },
    
    'POST /api/site/add': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const site = JSON.parse(body);
                const data = readData();
                site.id = site.id || Date.now().toString();
                site.order = data.sites.filter(s => s.categoryId === site.categoryId).length + 1;
                site.enable = true;
                data.sites.push(site);
                saveData(data);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, data: site }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: '添加失败' }));
            }
        });
    },
    
    'POST /api/category/add': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const category = JSON.parse(body);
                const data = readData();
                category.id = category.id || Date.now().toString();
                category.order = data.categories.length + 1;
                category.enable = true;
                data.categories.push(category);
                saveData(data);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, data: category }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: '添加失败' }));
            }
        });
    },
    
    'POST /api/site/delete': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const { id } = JSON.parse(body);
                const data = readData();
                data.sites = data.sites.filter(s => s.id !== id);
                saveData(data);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, message: '删除成功' }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: '删除失败' }));
            }
        });
    },
    
    'POST /api/category/delete': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const { id } = JSON.parse(body);
                const data = readData();
                data.categories = data.categories.filter(c => c.id !== id);
                data.sites = data.sites.filter(s => s.categoryId !== id);
                saveData(data);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, message: '删除成功' }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: '删除失败' }));
            }
        });
    },
    
    'POST /api/settings': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const settings = JSON.parse(body);
                const data = readData();
                data.settings = { ...data.settings, ...settings };
                saveData(data);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, message: '设置已更新' }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: '更新失败' }));
            }
        });
    },
    
    // 安全配置相关API
    'GET /api/security/config': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        const config = readConfig();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            success: true,
            data: {
                enable2FA: config.admin.enable2FA,
                ipWhitelist: config.admin.ipWhitelist,
                enableIPWhitelist: config.admin.enableIPWhitelist,
                hasSecret: !!config.admin.secret2FA
            }
        }));
    },
    
    'POST /api/security/setup-2fa': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        const secret = generateSecret();
        const config = readConfig();
        config.admin.secret2FA = secret;
        saveConfig(config);
        
        const otpauthURI = getOtpauthURI(secret, config.admin.username, 'NavSite');
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            success: true,
            data: {
                secret: secret,
                otpauth: otpauthURI
            }
        }));
    },
    
    'POST /api/security/verify-2fa': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const { token } = JSON.parse(body);
                const config = readConfig();
                
                if (!config.admin.secret2FA) {
                    return res.end(JSON.stringify({ success: false, message: '2FA未设置' }));
                }
                
                if (verifyTOTP(config.admin.secret2FA, token)) {
                    config.admin.enable2FA = true;
                    saveConfig(config);
                    res.end(JSON.stringify({ success: true, message: '2FA已启用' }));
                } else {
                    res.end(JSON.stringify({ success: false, message: '验证码错误' }));
                }
            } catch (e) {
                res.end(JSON.stringify({ success: false, message: '验证失败' }));
            }
        });
    },
    
    'POST /api/security/disable-2fa': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        const config = readConfig();
        config.admin.enable2FA = false;
        saveConfig(config);
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, message: '2FA已禁用' }));
    },
    
    'POST /api/security/ip-whitelist': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const { ips, enable } = JSON.parse(body);
                const config = readConfig();
                config.admin.ipWhitelist = ips;
                config.admin.enableIPWhitelist = enable;
                saveConfig(config);
                res.end(JSON.stringify({ success: true, message: 'IP白名单已更新' }));
            } catch (e) {
                res.end(JSON.stringify({ success: false, message: '更新失败' }));
            }
        });
    },
    
    'POST /api/security/change-password': (req, res) => {
        if (!req.session.loggedIn) {
            res.writeHead(401);
            return res.end('Unauthorized');
        }
        
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const { oldPassword, newPassword } = JSON.parse(body);
                const config = readConfig();
                
                if (md5(oldPassword) !== config.admin.passwordHash) {
                    return res.end(JSON.stringify({ success: false, message: '原密码错误' }));
                }
                
                config.admin.passwordHash = md5(newPassword);
                saveConfig(config);
                res.end(JSON.stringify({ success: true, message: '密码已修改' }));
            } catch (e) {
                res.end(JSON.stringify({ success: false, message: '修改失败' }));
            }
        });
    }
};

const server = http.createServer((req, res) => {
    // 简单的session中间件
    if (!req.session) {
        req.session = {};
    }
    
    // CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    
    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }
    
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;
    const method = req.method;
    
    // API 路由
    const routeKey = `${method} ${pathname}`;
    if (routes[routeKey]) {
        routes[routeKey](req, res);
        return;
    }
    
    // 登录页面
    if (pathname === '/login.html') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(loginPageHTML);
        return;
    }
    
    // 后台页面 - 检查登录
    if (pathname === '/admin.html') {
        const clientIP = req.socket.remoteAddress || req.connection.remoteAddress;
        const config = readConfig();
        
        if (!isIPWhitelisted(clientIP, config) && !req.session.loggedIn) {
            res.writeHead(302);
            res.setHeader('Location', '/login.html');
            res.end();
            return;
        }
        
        serveStaticFile(res, path.join(__dirname, 'admin.html'), 'text/html');
        return;
    }
    
    // 静态文件
    if (pathname === '/' || pathname === '/index.html') {
        serveStaticFile(res, path.join(__dirname, 'index.html'), 'text/html');
    } else if (pathname.startsWith('/data/')) {
        const filePath = path.join(__dirname, pathname);
        const ext = path.extname(filePath);
        const contentType = ext === '.json' ? 'application/json' : 'text/plain';
        serveStaticFile(res, filePath, contentType);
    } else {
        res.writeHead(404);
        res.end('Not Found');
    }
});

server.listen(PORT, () => {
    console.log(`🚀 导航站服务已启动`);
    console.log(`   前端:       http://127.0.0.1:${PORT}/index.html`);
    console.log(`   后台:       http://127.0.0.1:${PORT}/admin.html`);
    console.log(`   登录:       http://127.0.0.1:${PORT}/login.html`);
    console.log(`   API:        http://127.0.0.1:${PORT}/api/data`);
});
