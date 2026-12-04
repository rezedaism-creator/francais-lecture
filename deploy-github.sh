#!/usr/bin/env bash
# Выкладка тренажёра на GitHub Pages: https://rezedaism-creator.github.io/francais-lecture/
# Использование: ./deploy-github.sh ["сообщение коммита"]
set -euo pipefail
cd "$(dirname "$0")"
msg="${1:-Обновление тренажёра $(date '+%Y-%m-%d %H:%M')}"
[ -d .git ] || { echo "нет git-репозитория"; exit 1; }
git add -A
if git diff --cached --quiet; then echo "Изменений нет"; else git commit -q -m "$msg"; fi
git push -u origin main
echo "Готово: https://rezedaism-creator.github.io/francais-lecture/ (обновление Pages занимает 1-2 минуты)"
