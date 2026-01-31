# 🚀 飞牛导航站

一个简单实用的个人网址导航系统，支持后台管理、Google 2FA 验证。

## ✨ 功能特点

- 🔍 **搜索功能** - 支持百度/Google/Bing
- 📱 **响应式设计** - PC/手机自适应
- 🎨 **分类管理** - 可自定义分类和站点
- 🔐 **安全登录** - 验证码 + 密码 + Google 2FA
- 🌙 **夜间模式** - 自动跟随系统
- 📊 **数据持久化** - JSON 文件存储

## 🚀 快速部署

### 方式一：从 GitHub 一键部署（推荐）

```bash
# SSH 登录 VPS 后执行
curl -sL https://raw.githubusercontent.com/你的用户名/nav/main/deploy.sh | bash -s -- -r https://github.com/你的用户名/nav.git -d nav.yourdomain.com
```

或下载脚本后执行：

```bash
# 克隆脚本
curl -sL https://raw.githubusercontent.com/你的用户名/nav/main/deploy.sh -o deploy.sh

# 添加执行权限
chmod +x deploy.sh

# 运行部署（指定域名）
./deploy.sh -r https://github.com/你的用户名/nav.git -d nav.yourdomain.com

# 或仅指定端口
./deploy.sh -r https://github.com/你的用户名/nav.git -p 8080
```

### 方式二：手动部署

```bash
# 1. 克隆项目
git clone https://github.com/你的用户名/nav.git /root/nav
cd /root/nav

# 2. 安装依赖
npm install

# 3. 安装 PM2（进程管理）
npm install -g pm2

# 4. 启动服务
pm2 start server.js --name "nav"
pm2 save
pm2 startup

# 5. 配置开机自启
systemctl enable pm2-root
```

## 🛠️ 配置 Caddy 反代

部署脚本会自动配置 Caddy，如需手动配置：

### 安装 Caddy

```bash
# Debian/Ubuntu
apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/cfg/gpg/gpg.1595FB738FF22F8C.key' | gpg --dearmor > /tmp/caddy.gpg
mkdir -p /etc/apt/keyrings
mv /tmp/caddy.gpg /etc/apt/keyrings/caddy.gpg
echo 'deb [trusted=yes] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main' > /etc/apt/sources.list.d/caddy-stable.list
apt update
apt install caddy
```

### Caddy 配置

编辑 `/etc/caddy/Caddyfile`：

```Caddyfile
nav.yourdomain.com {
    tls {
        dns cloudflare YOUR_API_KEY
    }

    reverse_proxy localhost:28789 {
        header_up Host localhost
        header_up X-Real-IP {remote_host}
    }
    
    log {
        format json
        output file /var/log/caddy/nav.log
    }
}
```

启动 Caddy：
```bash
caddy run --config /etc/caddy/Caddyfile
systemctl enable --now caddy
```

## 📁 项目结构

```
nav/
├── index.html       # 前端页面
├── admin.html       # 后台管理页面
├── server.js        # 服务端
├── package.json     # 项目配置
├── deploy.sh        # 一键部署脚本
├── Caddyfile        # Caddy 反代配置
├── README.md        # 说明文档
└── data/
    └── sites.json   # 数据文件
```

## 🔐 默认登录

| 项目 | 默认值 |
|------|--------|
| 用户名 | `admin` |
| 密码 | `admin` |
| 验证码 | 5位字母数字混合 |

> ⚠️ **重要**：首次登录后请立即修改密码！

## 📖 管理命令

```bash
# PM2 管理
pm2 status              # 查看服务状态
pm2 logs nav-site       # 查看日志
pm2 restart nav-site    # 重启服务
pm2 stop nav-site       # 停止服务
pm2 monit               # 实时监控

# Caddy 管理
caddy fmt               # 格式化配置
caddy run --config      # 测试并运行
systemctl restart caddy # 重启 Caddy

# 系统服务
systemctl status nav-site   # 服务状态
systemctl restart nav-site  # 重启服务
```

## ⚙️ 配置文件说明

### 数据文件 (data/sites.json)

```json
{
  "categories": [
    { "id": "tools", "name": "🔧 常用工具", "icon": "🔧", "order": 1, "enable": true }
  ],
  "sites": [
    { "id": "baidu", "name": "百度", "desc": "搜索引擎", "url": "https://www.baidu.com", "icon": "...", "categoryId": "tools" }
  ],
  "settings": {
    "siteName": "我的导航站",
    "siteDesc": "快速访问",
    "searchEngine": "baidu"
  }
}
```

### 环境变量

```bash
export PORT=28789              # 服务端口
export DOMAIN=your-domain.com  # 域名（用于生成链接）
```

## 🔒 安全建议

1. **修改默认密码** - 首次登录后立即修改
2. **启用 Google 2FA** - 后台管理 → 安全设置
3. **配置 IP 白名单** - 可选，仅允许特定 IP 访问后台
4. **使用 HTTPS** - 通过 Caddy 自动配置
5. **定期备份** - 备份 `data/sites.json`

## 📝 更新升级

```bash
cd /root/nav
git pull origin main
npm install
pm2 restart nav-site
```

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📄 License

MIT License
