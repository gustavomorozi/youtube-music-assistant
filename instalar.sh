#!/bin/bash
# Instala no Debian/Ubuntu (Node 18 ou mais novo). Rode como root, dentro desta pasta.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode como root."; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
[ -f config.json ] || { echo "Copie config.exemplo.json para config.json e preencha."; exit 1; }
AQUI=$PWD; DESTINO=/opt/ytcast; PECA=/opt/ytcast-peca
VERSAO=83d61fa169e33c5e0046c2440b99a17cd9493e73   # yt-cast-receiver 2.1.1
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends nodejs npm git ca-certificates curl >/dev/null
if [ ! -s /etc/ytcast/ha_token ]; then
  read -rsp "Token de longa duração do Home Assistant (não aparece na tela): " T; echo
  [ -n "$T" ] || { echo "Token vazio."; exit 1; }
  mkdir -p /etc/ytcast; (umask 077; printf %s "$T" > /etc/ytcast/ha_token); unset T
fi
rm -rf "$PECA"; mkdir -p "$PECA" "$DESTINO/node_modules"
curl -sfL "https://github.com/patrickkfkan/yt-cast-receiver/archive/$VERSAO.tar.gz" | tar xz --strip-components=1 -C "$PECA"
( cd "$PECA"
  git apply "$AQUI/correcoes/yt-cast-receiver-pr12.patch"
  npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
  npx tsc -p tsconfig.json
  npm prune --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error )
cp package.json index.mjs tocador.mjs teste.mjs config.json "$DESTINO/"
ln -sfn "$PECA" "$DESTINO/node_modules/yt-cast-receiver"
( cd "$DESTINO" && node teste.mjs >/dev/null ) || { echo "Os testes falharam; veja: node $DESTINO/teste.mjs"; exit 1; }
cp ytcast.service /etc/systemd/system/
systemctl daemon-reload; systemctl enable ytcast; systemctl restart ytcast
echo "Pronto. Registro: journalctl -u ytcast -f"
