#!/usr/bin/env bash
# Instala o Playwright (action.yml ao lado). Cada tentativa tem LIMITE segundos; a segunda usa outro espelho do Ubuntu e
# continua de onde a primeira parou (o que já baixou fica em ~/pacotes-apt e em ~/.cache/ms-playwright).
set -uo pipefail

LIMITE=${LIMITE:-300}
GUARDADOS=${GUARDADOS:-$HOME/pacotes-apt}
APT=${APT:-/etc/apt}
CLI=${CLI:-node_modules/playwright/cli.js}
read -ra NAV <<< "$NAVEGADORES"
read -ra PAC <<< "${PACOTES:-}"

# O apt guarda os pacotes na pasta do cache e desiste cedo de uma conexão parada (uma ficou 6 minutos sem baixar nada)
mkdir -p "$GUARDADOS/partial"
sudo tee "$APT/apt.conf.d/99playwright" > /dev/null <<CONF
Dir::Cache::archives "$GUARDADOS";
APT::Keep-Downloaded-Packages "true";
Acquire::Retries "3";
Acquire::http::Timeout "20";
DPkg::Lock::Timeout "60";
CONF

tentar() {
  local fim=$((SECONDS + LIMITE))
  # segundos que restam desta tentativa (no mínimo 1: "timeout 0" seria sem limite)
  resta() { local r=$((fim - SECONDS)); echo $((r > 0 ? r : 1)); }
  timeout -k 10 "$(resta)" npm i --no-save "playwright@$VERSAO" || return 1
  timeout -k 10 "$(resta)" node "$CLI" install "${NAV[@]}" || return 1
  # o timeout roda como root, para conseguir encerrar o apt
  sudo timeout -k 10 "$(resta)" "$(command -v node)" "$CLI" install-deps "${NAV[@]}" || return 1
  if [ ${#PAC[@]} -gt 0 ]; then
    sudo timeout -k 10 "$(resta)" apt-get install -y --no-install-recommends "${PAC[@]}" || return 1
  fi
}

if ! tentar; then
  echo "::warning::Playwright: a primeira tentativa falhou ou passou de $LIMITE s; tentando de novo por outro espelho do Ubuntu"
  sudo dpkg --configure -a || true
  sudo find "$APT" -type f \( -name "apt-mirrors.txt" -o -name "*.list" -o -name "*.sources" \) \
    -exec sed -i 's|azure\.archive\.ubuntu\.com|archive.ubuntu.com|g' {} +
  if ! tentar; then
    echo "::error::Playwright: as duas tentativas falharam"
    exit 1
  fi
fi

# O cache é lido pelo usuário do job, e os pacotes são do root
sudo rm -rf "$GUARDADOS/partial" "$GUARDADOS/lock"
sudo chown -R "$(id -u):$(id -g)" "$GUARDADOS"
