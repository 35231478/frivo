# Itaú: API de Cobrança (resumo da documentação oficial)

Fonte: o material que o Itaú mandou à Termofrio por e-mail (implantação da API Cobrança, protocolo IT-000175200), em
16/12. Ele traz o guia de implantação, o guia do certificado e do token, o guia do webhook e a coleção Postman oficial
"Boletos".

Os tokens e as credenciais reais foram retirados antes de chegar aqui. A coleção guardada
(`itau-api-boletos.postman.json`) também está sem os pedidos de certificado (CSR) de exemplo, que traziam um Client ID
no CN. O código é `lib/bancos/itau*.ts`.

## Endereços (todos com mTLS: certificado `.crt` e chave `.key` da aplicação)

| Uso | Método e endereço |
|---|---|
| Certificado (1ª vez) | `POST https://sts.itau.com.br/seguranca/v1/certificado/solicitacao` (corpo: o `.csr` em text/plain; `Authorization: Bearer <token temporário de 7 dias>`) |
| Renovar certificado | `POST https://sts.itau.com.br/seguranca/v1/certificado/renovacao` |
| access_token | `POST https://sts.itau.com.br/api/oauth/token` (form: `grant_type=client_credentials`, `client_id`, `client_secret`; vale 5 min) |
| Emitir | `POST https://api.itau.com.br/cash_management/v2/boletos` |
| Consultar | `GET https://secure.api.cloud.itau.com.br/boletoscash/v2/boletos?id_beneficiario=&codigo_carteira=&nosso_numero=&view=specific` |
| Listar | `GET https://boleto.api.itau.com/boleto/v1/boletos?idBeneficiario=&dataVencimento=ini,fim&page=&pageSize=` |
| Francesinha | `GET https://boleto.api.itau.com/extrato/v1/francesas...` (não usado) |
| Instruções | `PATCH https://api.itau.com.br/cash_management/v2/boletos/{id_boleto}/<instrução>` |
| Aviso de pagamento | `POST/GET https://boletos.cloud.itau.com.br/boletos/v3/notificacoes_boletos` |

Cabeçalhos das chamadas da API:
- `Authorization: Bearer <access_token>`;
- `x-itau-apikey: <client_id>`;
- `x-itau-correlationID` e `x-itau-flowID` (um UUID por chamada).

Instruções (`PATCH`, corpo como na coleção):

| Instrução | Corpo | Usada pelo Frivo |
|---|---|---|
| `baixa` | `{}` | sim (cancelar) |
| `data_vencimento` | `{"data_vencimento":"AAAA-MM-DD"}` | sim |
| `valor_nominal` | | não |
| `juros` | | não |
| `multa` | | não |
| `desconto` | | não |
| `abatimento` | | não |
| `protesto` | | não |
| `seu_numero` | | não |
| `data_limite_pagamento` | | não |
| `negativacao` | | não |
| `pagador` | | não |
| `recebimento_divergente` | | não |

## Regras da implantação

- **Teste sem registrar**: `"etapa_processo_boleto": "validacao"` faz o banco conferir o boleto sem registrar nada.
  `"efetivacao"` registra. No Frivo, o modo "Teste" da gaveta usa `validacao`; Produção usa `efetivacao`. O Itaú não
  tem um endereço de sandbox à parte.
- **Beneficiário**: o Itaú não usa código de cedente nem convênio. O `id_beneficiario` é formado por:
  - a agência (4);
  - "00";
  - a conta (5);
  - o dígito (1).

  São 12 números ao todo.
- **Carteira 109**: o nosso número (8 números) é gerado pela empresa, crescente e sem repetir. No Frivo, a coluna
  `integracoes_bancarias.nosso_numero_proximo` sobe dentro do próprio `UPDATE`, sob a trava da linha. O número
  nunca volta: a gaveta recusa um valor menor.
- **`id_boleto` das instruções**: é o beneficiário (12), mais a carteira (3), mais o nosso número (8): 23 números.
  O exemplo da coleção confirma: `8161 00 15315 3 109 20000002`. O Frivo grava esse valor em
  `contas_receber.boleto_id`.
- **Valores**:
  - `valor_titulo` vai em centavos, com 17 números (`00000000000005000` = R$ 50,00);
  - os percentuais vão com 5 casas, em 12 números (`000000100000` = 1%).
- **Multa e juros**: multa `codigo_tipo_multa "02"` (percentual); juros `codigo_tipo_juros 90` (percentual ao
  mês), como na coleção.
- **Pagador de teste**: o boleto pode aparecer no DDA de quem paga, por isso o Itaú recomenda usar o CPF ou CNPJ de
  alguém da própria empresa.
- **Homologação**: depois do primeiro boleto em produção, mandar ao Itaú 1 boleto em PDF com o QR code, ou validar a
  linha digitável no Bankline: Mais > Transmissão de arquivos > Validação > Validar linha digitável.

## Certificado (guia do Itaú)

1. Gerar a chave e o pedido:
   `openssl req -new -subj "/CN=CLIENT_ID/OU=EMPRESA/L=CIDADE/ST=UF/C=BR" -out itau.csr -nodes -sha512 -newkey rsa:2048 -keyout itau.key`.
2. Enviar o `.csr` com o token temporário (7 dias) para `.../certificado/solicitacao`.
3. A resposta traz o **Client Secret** na primeira linha e o **certificado** (vale 1 ano) depois.
4. **Renovar** (certificado ainda em dia, mesmo Client ID): o mesmo pedido vai para `.../certificado/renovacao`, com o
   certificado atual na conexão. Se o banco recusar por ali, o Frivo segue pela `solicitacao` com o mesmo token. A
   coleção não diz se a renovação devolve o Client Secret: sem ele, o de antes continua.
5. A resposta é lida em texto (como no guia) ou em JSON. O token temporário vale uma vez só: a leitura não pode perdê-lo.
6. No Frivo, enviar o `.crt` e o `.key` e colar o Client Secret. Tudo é cifrado por empresa (`lib/crypto`) e nunca
   volta para a tela.

## Aviso de pagamento (webhook v3)

O registro é um `POST .../notificacoes_boletos` com o corpo:

```json
{"data":{
  "id_beneficiario": "...",
  "webhook_url": "...",
  "webhook_client_id": "...",
  "webhook_client_secret": "...",
  "webhook_oauth_url": "...",
  "valor_minimo": 0.01,
  "tipos_notificacoes": ["BAIXA_EFETIVA", "BAIXA_OPERACIONAL"]
}}
```

Os tipos de baixa:
- a baixa operacional chega no processamento noturno;
- a baixa efetiva chega na liquidação.

Como o Itaú avisa:
1. Chama `webhook_oauth_url` com `Authorization: Basic base64(client_id:client_secret)` e
   `grant_type=client_credentials`.
2. Usa o token que recebeu e faz `POST` em `webhook_url` com
   `{"boletos":[{ numeroNossoNumero, idBeneficiario, codigoCarteira, idBoleto, numeroLinhaDigitavel, valorPagoTotalCobranca, dataInclusaoPagamento, txid, pixCopiaECola, ... }]}`.

No Frivo:
- **OAuth**: `POST /api/webhooks/itau/token`. O client_id é o id da integração; o segredo é gerado ao registrar e
  gravado cifrado em `webhook_secret`. O token devolvido é assinado com esse segredo e vale 5 min.
- **Aviso**: `POST /api/webhooks/itau`. O aviso só dispara a conferência: o Frivo consulta o boleto no Itaú e só
  baixa o que o banco confirma. Um corpo forjado não baixa nada.
- **Registro**: acontece ao ligar em Produção, e de novo ao trocar a credencial ou o beneficiário. Sem o aviso
  registrado, a conferência diária baixa os pagos.

## O que a documentação recebida não traz (conferir no primeiro teste)

- **O formato da resposta da emissão e da consulta.** A coleção não tem exemplos dessas respostas. O leitor
  (`codigosDaRespostaItau`, `situacaoDaRespostaItau`) aceita os nomes da v2 (`dados_individuais_boleto[0]`:
  `numero_linha_digitavel`, `codigo_barras`, `numero_nosso_numero`, `situacao_geral_boleto`; `pagamentos_cobranca`)
  e os da listagem (camelCase). A linha digitável e o código de barras saem um do outro quando só um vem. A situação
  é lida por palavra:
  - "PAGO", "PAGA" ou "LIQUIDADA" = pago;
  - "AGUARDANDO PAGAMENTO" ou "emPagamento" = em aberto (o dinheiro ainda não entrou);
  - "BAIXADA" = cancelado;
  - "VENCIDA" = em aberto (o cliente ainda paga, com multa e juros, e a conferência segue);
  - "EM ABERTO" = em aberto.

  Confirmar com o primeiro boleto de teste (Validação) e o primeiro de produção.
- **O PDF.** A API de Cobrança não devolve PDF: o Frivo monta o boleto (`lib/bancos/itau-pdf.ts`) com:
  - o recibo do pagador e a ficha de compensação;
  - o código de barras intercalado 2 de 5;
  - o QR do Pix, quando o banco dá.
- **Pix no boleto (bolecode).** É a "API PIX Bolecode", um serviço à parte no Itaú, com acompanhamento próprio, que
  ainda não está na documentação recebida. O leitor já pega o Pix se a resposta trouxer (`dados_qrcode.emv`); sem
  ele, o boleto sai sem QR. Para a homologação com QR, pedir ao gerente a ativação do Bolecode e a documentação.
- **`desconto` e `recebimento_divergente` na emissão.** O desconto vai como valor fixo até o vencimento
  (`codigo_tipo_desconto "01"`), e o recebimento divergente como `"03"` (não aceita valor diferente). Os códigos não
  estão explicados na coleção: a Validação aponta se o banco discordar.
