# Logos dos bancos

Os logos que aparecem nas contas financeiras, nos seletores de conta e em Integrações bancárias.

- **Arquivos:** `public/bancos/<código COMPE>.svg`, um por banco.
- **Tabela:** `lib/financeiro/bancos-marcas.ts` (`MARCAS_BANCO`).
- **Componente:** `components/financeiro/logo-banco.tsx` (`LogoBanco`).

## Regra

- O logo aparece sempre num círculo.
- Banco sem logo: as iniciais do nome do banco num círculo neutro.
- Conta sem banco (Caixinha, dinheiro): o ícone de carteira.
- Uso só para **identificar o banco** da conta (uso nominativo). Não se recolore, não se deforma e não se usa em material de divulgação do Frivo.

## De onde vêm

Cada arquivo é o SVG que o próprio banco publica no diretório de participantes do Open Finance Brasil
(`CustomerFriendlyLogoUri`). Esse cadastro oficial do ecossistema regulado pelo Banco Central existe para que terceiros identifiquem as instituições.
Os arquivos foram tirados do pacote npm `logos-bancos-br` 0.8.6. O pacote guarda a origem e o SHA-256 de cada original; os logos em si continuam marca dos bancos e não fazem parte da licença MIT do pacote.
Na cópia para o Frivo saíram só o cabeçalho `<?xml …?>`, o `<!DOCTYPE …>` e os comentários do editor.
Nenhum arquivo tem script, atributo de evento ou link externo; o teste `contas-financeiras-lista-ui` confere isso.

| Código | Banco | Origem (publicada pelo banco) | SHA-256 do original | Conferido em |
| --- | --- | --- | --- | --- |
| 001 | Banco do Brasil | https://www.bb.com.br/docs/pub/inst/img/LogoBB.svg | `8bd7640e0e08e49c…` | 2026-07-17 |
| 004 | Banco do Nordeste | https://consentimento.openfinance.bnb.gov.br/logo_bnb.svg | `e07c03253a3b5f81…` | 2026-07-17 |
| 033 | Santander | https://cms.santander.com.br/sites/WPS/imagem/santander_chama/23-10-31_194829_P_santander_chama.svg | `3db65acca8651f09…` | 2026-07-17 |
| 041 | Banrisul | https://banrisul.com.br/bob/data/Simbolo-Banrisul.svg | `e6568098371a05f4…` | 2026-07-17 |
| 070 | BRB | https://novo.brb.com.br/wp-content/uploads/2025/07/brb-preto-1.svg | `72483b9add352f24…` | 2026-07-17 |
| 077 | Inter | https://marketing.bancointer.com.br/arquivos/images/app-icon.svg | `09b8e88439fd0106…` | 2026-07-17 |
| 104 | Caixa | https://consentimento.openbanking.caixa.gov.br/assets/images/logomarca_caixa.svg | `3073827b49f87a32…` | 2026-07-17 |
| 197 | Stone | https://public-assets.stone.com.br/openfinance/stone-logo.svg | `c9ea826d04836516…` | 2026-07-17 |
| 208 | BTG Pactual | https://banking-public-prd.s3.sa-east-1.amazonaws.com/open-finance/logo/btginvestimentos/btginvestimentos.svg | `ac521163417436f9…` | 2026-07-17 |
| 237 | Bradesco | https://banco.bradesco/open-finance/logo/icones_vetorial-pf.svg | `eab31731175c5229…` | 2026-07-17 |
| 260 | Nubank | https://nuapp.nubank.com.br/open-banking/logo.svg | `a4a63bd7d76bd7f3…` | 2026-07-17 |
| 290 | PagBank | https://openfinance.api.pagseguro.uol.com.br/img/logo_pagbank.svg | `ea47e0f0d6687547…` | 2026-07-17 |
| 323 | Mercado Pago | https://http2.mlstatic.com/open-banking/assets/logo.svg | `a1dbab9a3efb581b…` | 2026-07-17 |
| 336 | C6 Bank | https://cdn.c6bank.com.br/open-banking/c6bank-logo.svg | `deb2fd2d220ad110…` | 2026-07-17 |
| 341 | Itaú | https://www.itau.com.br/media/dam/m/4ee2c952e1fa91a2/original/Novo_itau.svg | `9b2cadfb4ec44d8a…` | 2026-07-17 |
| 364 | Efí | https://gerencianet-pub-prod-1.s3.amazonaws.com/openbanking/efi-by-gn-512x512.svg | `185517da3805bc5c…` | 2026-07-17 |
| 380 | PicPay | https://picpay.s3.sa-east-1.amazonaws.com/openbanking/picpay-logo-icon-pf.svg | `5dda49002fc6d9b3…` | 2026-07-17 |
| 403 | Cora | https://corastatic.com/openbank/img/logo-cora.svg | `251c9f35b91fa264…` | 2026-07-17 |
| 422 | Safra | https://www.safra.com.br/shared/assets/img/safra-of.svg | `9c25f4839fe8a258…` | 2026-07-17 |
| 461 | Asaas | https://asaas-obb.s3.sa-east-1.amazonaws.com/public/Logo-Asaas-Azul.svg | `5ca9eddd469ff29a…` | 2026-07-17 |
| 536 | Neon | https://opbk-brasil.s3.sa-east-1.amazonaws.com/neon/logo.svg | `6fcb82100b54c355…` | 2026-07-17 |
| 623 | Banco Pan | https://www.bancopan.com.br/content/dam/documentos/outros-produtos/open-banking/logo_pan_openbanking.svg | `4ca9e04c2f27ab62…` | 2026-07-17 |
| 655 | Banco Votorantim | https://www.bv.com.br/ng15-open-base-recepcao-jornada/assets/images/logo-bv.svg | `936bddaa9bcebecc…` | 2026-07-17 |
| 745 | Citibank | https://corporateportal.brazil.citibank.com/resources-responsive/img/Citi_Blue-RedArc_RGB.svg | `84e7b604b27ab997…` | 2026-07-17 |
| 748 | Sicredi | https://www.sicredi.com.br/openbanking/app/assets/images/shared/logo/logo_sicredi_512.svg | `046e1c6e7cd6c285…` | 2026-07-17 |
| 756 | Sicoob | https://sicoob-openbanking.s3.sa-east-1.amazonaws.com/icone-sicoob.svg | `8d4b418f1c75262a…` | 2026-07-17 |

## Banco novo

1. Pegue o SVG oficial do banco: o do diretório do Open Finance, ou o do manual de marca do banco.
2. Salve em `public/bancos/<código>.svg` sem script nem link externo.
3. Acrescente o código em `MARCAS_BANCO`, com o nome curto e os apelidos se precisar.
4. Acrescente a linha na tabela acima.
