#!/bin/bash

# 🚀 飞牛导航站一键部署脚本
# 支持从 GitHub 克隆 + Caddy 反代

set -e

echo "🚀 飞牛导航站一键部署开始..."

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# 配置变量
GIT_REPO=""
APP_DIR="/root/nav"
PORT=28789
DOMAIN=""

# 显示帮助
show_help() {
    echo ""
    echo "📖 用法: $0 [选项]"
    echo ""
    echo "选项:"
    echo "  -r, --repo     Git 仓库地址"
    echo "  -d, --domain   域名（用于 Caddy）"
    echo "  -p, --port     服务端口（默认 28789）"
    echo "  -h, --help     显示帮助"
    echo ""
    echo "示例:"
    echo "  # 从 GitHub 克隆并部署"
    echo "  $0 -r https://github.com/你的用户名/nav.git -d nav.example.com"
    echo ""
    echo "  # 仅部署到指定端口"
    echo "  $0 -r https://github.com/你的用户名/nav.git -p 8080"
    echo ""
}

# 解析参数
while getopts "r:d:p:h" opt; do
    case $opt in
        r) GIT_REPO="$OPTARG" ;;
        d) DOMAIN="$OPTARG" ;;
        p) PORT="$OPTARG" ;;
        h) show_help; exit 0 ;;
        \?) show_help; exit 1 ;;
    esac
done

# 步骤 1: 安装依赖
echo ""
echo -e "${BLUE}📦 步骤 1/6: 安装系统依赖...${NC}"
echo "-------------------------------------------"

# 检测系统
if [ -f /etc/debian_version ]; then
    apt update -qq
    apt install -y curl git wget unzip
elif [ -f /etc/redhat-release ]; then
    yum install -y curl git wget unzip
else
    echo -e "${YELLOW}⚠️  未检测到支持的系统，请手动安装 curl, git, wget, unzip${NC}"
fi

# 步骤 2: 安装 Node.js
echo ""
echo -e "${BLUE}📦 步骤 2/6: 安装 Node.js...${NC}"
echo "-------------------------------------------"

if ! command -v node &> /dev/null; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash - > /dev/null 2>&1
    apt-get install -y nodejs > /dev/null 2>&1
    echo -e "${GREEN}✅ Node.js 安装完成${NC}"
else
    echo -e "${GREEN}✅ Node.js 已安装: $(node -v)${NC}"
fi

# 步骤 3: 安装 PM2 和 Caddy
echo ""
echo -e "${BLUE}📦 步骤 3/6: 安装 PM2 和 Caddy...${NC}"
echo "-------------------------------------------"

# 安装 PM2
npm install -g pm2 > /dev/null 2>&1
echo -e "${GREEN}✅ PM2 安装完成${NC}"

# 安装 Caddy
if ! command -v caddy &> /dev/null; then
    if [ -f /etc/debian_version ]; then
        apt install -y debian-keyring debian-archive-keyring apt-transport-https > /dev/null 2>&1
        curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/cfg/gpg/gpg.1595FB738FF22F8C.key' | gpg --dearmor > /tmp/caddy.gpg
        mkdir -p /etc/apt/keyrings
        mv /tmp/caddy.gpg /etc/apt/keyrings/caddy.gpg
        echo 'deb [trusted=yes] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main' > /etc/apt/sources.list.d/caddy-stable.list
        apt update -qq
        apt install -y caddy > /dev/null 2>&1
    else
        echo -e "${YELLOW}⚠️  请手动安装 Caddy: https://caddyserver.com/docs/install${NC}"
    fi
    echo -e "${GREEN}✅ Caddy 安装完成${NC}"
else
    echo -e "${GREEN}✅ Caddy 已安装: $(caddy version)${NC}"
fi

# 步骤 4: 克隆项目
echo ""
echo -e "${BLUE}📦 步骤 4/6: 克隆项目...${NC}"
echo "-------------------------------------------"

if [ -z "$GIT_REPO" ]; then
    echo -e "${YELLOW}⚠️  未指定 Git 仓库，使用当前目录${NC}"
    echo "如果要从 GitHub 克隆，请使用: $0 -r https://github.com/你的用户名/nav.git"
else
    # 备份现有数据（如果有）
    if [ -d "$APP_DIR" ]; then
        mv "$APP_DIR" "$APP_DIR.backup.$(date +%s)"
    fi
    
    # 克隆仓库
    git clone "$GIT_REPO" "$APP_DIR"
    echo -e "${GREEN}✅ 项目克隆完成: $GIT_REPO${NC}"
fi

# 步骤 5: 安装并启动服务
echo ""
echo -e "${BLUE}📦 步骤 5/6: 安装依赖并启动服务...${NC}"
echo "-------------------------------------------"

cd "$APP_DIR"

# 安装 Node 依赖
npm install

# 创建 PM2 配置
cat > ecosystem.config.js <<EOF
module.exports = {
  apps: [{
    name: 'nav-site',
    script: 'server.js',
    cwd: '$APP_DIR',
    instances: 1,
    autorestart: true,
    watch: false,
    env: {
      NODE_ENV: 'production',
      PORT: $PORT
    }
  }]
};
EOF

# 停止旧服务
pm2 delete nav-site 2>/dev/null || true

# 启动新服务
pm2 start ecosystem.config.js
pm2 save
pm2 startup

# 配置开机自启
systemctl enable pm2-root 2>/dev/null || true

echo -e "${GREEN}✅ 服务已启动: http://127.0.0.1:$PORT${NC}"

# 步骤 6: 配置 Caddy 反代（如果指定了域名）
echo ""
echo -e "${BLUE}📦 步骤 6/6: 配置 Caddy 反代...${NC}"
echo "-------------------------------------------"

if [ -n "$DOMAIN" ]; then
    # 备份原配置
    [ -f /etc/caddy/Caddyfile ] && cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.backup
    
    # 生成 Caddy 配置
    cat > /etc/caddy/Caddyfile <<EOF
# 飞牛导航站 - 自动生成
# 域名: $DOMAIN
# 日期: $(date +%Y-%m-%d)

{
    admin off
    log {
        format json
    }
}

$DOMAIN {
    # 启用 HTTPS
    tls {
        dns cloudflare YOUR_CLOUDFLARE_API_KEY
    }

    # 反向代理到本地服务
    reverse_proxy localhost:$PORT {
        header_up Host localhost
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
    }

    # 访问日志
    log {
        format json
        output file /var/log/caddy/nav.log {
            roll_size 10MB
            roll_keep 5
        }
    }
}

# 本地测试（HTTP）
localhost:80, 127.0.0.1:80 {
    reverse_proxy localhost:$PORT
}
EOF

    # 创建日志目录
    mkdir -p /var/log/caddy
    
    # 测试配置
    caddy validate --config /etc/caddy/Caddyfile
    
    # 重启 Caddy
    systemctl restart caddy
    
    echo -e "${GREEN}✅ Caddy 配置完成${NC}"
    echo -e "${GREEN}✅ 访问地址: https://$DOMAIN${NC}"
    echo ""
    echo -e "${YELLOW}⚠️  请配置 Cloudflare API Key 以启用 HTTPS${NC}"
    echo "   编辑 /etc/caddy/Caddyfile 将 YOUR_CLOUDFLARE_API_KEY 替换为实际密钥"
    echo ""
else
    echo -e "${YELLOW}⚠️  未指定域名，跳过 Caddy 配置${NC}"
    echo "   如需配置 Caddy，请运行: $0 -d your-domain.com"
fi

# 完成
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo -e "${GREEN}✅ 部署完成！${NC}"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "📋 访问地址："
if [ -n "$DOMAIN" ]; then
    echo "   🌐 前端: https://$DOMAIN"
    echo "   🔐 后台: https://$DOMAIN/admin.html"
    echo "   🔑 登录: https://$DOMAIN/login.html"
else
    echo "   🌐 前端: http://你的VPS_IP:$PORT"
    echo "   🔐 后台: http://你的VPS_IP:$PORT/admin.html"
    echo "   🔑 登录: http://你的VPS_IP:$PORT/login.html"
fi
echo ""
echo "📋 管理命令："
echo "   pm2 status              # 查看状态"
echo "   pm2 logs nav-site       # 查看日志"
echo "   pm2 restart nav-site    # 重启服务"
echo "   systemctl restart caddy # 重启 Caddy"
echo ""
echo "📋 默认登录："
echo "   用户名: admin"
echo "   密码: admin"
echo "   验证码: 5位字母数字混合"
echo ""
echo -e "${YELLOW}⚠️  首次登录后请立即修改密码！${NC}"
echo ""
