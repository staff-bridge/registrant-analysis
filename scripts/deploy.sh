#!/bin/sh
# ビルドして、できあがった dist/ を gh-pages ブランチに上書きpushする（GitHub Pagesの公開用）
set -eu
cd "$(dirname "$0")/.."
npm test
npm run build
touch dist/.nojekyll
REMOTE_URL=$(git remote get-url origin)
cd dist
rm -rf .git
git init -q -b gh-pages
git add -A
git commit -q -m "公開: $(date '+%Y-%m-%d %H:%M')"
git push -q -f "$REMOTE_URL" gh-pages
rm -rf .git
echo "公開しました。1〜2分で反映されます。"
