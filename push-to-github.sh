#!/bin/bash

# 📤 GitHub 上传脚本
# 用法: ./push-to-github.sh 你的用户名

set -e

GITHUB_USER="$1"

if [ -z "$GITHUB_USER" ]; then
    echo "用法: $0 你的GitHub用户名"
    echo "示例: ./push-to-github.sh zhangsan"
    exit 1
fi

REPO_NAME="nav"
REPO_URL="https://github.com/$GITHUB_USER/$REPO_NAME.git"

echo "🚀 准备推送到 GitHub..."
echo "   用户: $GITHUB_USER"
echo "   仓库: $REPO_URL"
echo ""

# 检查是否已初始化 Git
if [ ! -d .git ]; then
    echo "📦 初始化 Git 仓库..."
    git init
    git branch -M main
else
    echo "✅ Git 仓库已存在"
fi

# 检查 GitHub CLI 是否安装
if ! command -v gh &> /dev/null; then
    echo "⚠️  未安装 GitHub CLI，将使用 Git 直接推送"
    echo "   请先在 GitHub 创建仓库: https://github.com/new"
    echo ""
    read -p "按回车继续..."
fi

# 提示用户创建仓库
echo ""
echo "📋 请先在 GitHub 创建仓库："
echo "   1. 访问: https://github.com/new"
echo "   2. 仓库名: $REPO_NAME"
echo "   3. 设为 Public"
echo "   4. 不勾选 Initialize this repository with a README"
echo ""
read -p "创建完成后按回车继续..."

# 添加文件
echo ""
echo "📝 添加文件..."
git add -A

# 提交
echo "💾 提交代码..."
git commit -m "Initial commit - 飞牛导航站 $(date '+%Y-%m-%d %H:%M:%S')"

# 添加远程仓库
echo "🔗 添加远程仓库..."
if git remote get-url origin &> /dev/null; then
    git remote set-url origin "$REPO_URL"
else
    git remote add origin "$REPO_URL"
fi

# 推送到 GitHub
echo "🚀 推送到 GitHub..."
git push -u origin main

echo ""
echo "✅ 完成！"
echo "   仓库地址: https://github.com/$GITHUB_USER/$REPO_NAME"
echo ""
echo "📖 下一步：在 VPS 上运行一键部署"
echo "   curl -sL https://raw.githubusercontent.com/$GITHUB_USER/$REPO_NAME/main/deploy.sh | bash -s -- -r https://github.com/$GITHUB_USER/$REPO_NAME.git -d 你的域名"
