# Documento que chega por e-mail: o caminho e o custo

Linha 251 de `diferencas-conta-azul.csv`. Aqui só estão o caminho e o custo: nada foi construído nem ligado.

## Resumo

- No Conta Azul, o documento mandado por e-mail cai direto na lista de Importações.
- No Frivo, essa parte **já está escrita e testada desde o PR #1291**. Está desligada: falta um endereço que receba e-mail.
- Para ligar: um subdomínio com registro MX, uma conta que receba (Resend) e três variáveis no servidor. Cerca de 1 hora de configuração, sem código novo e sem SQL novo.
- Custo no volume da Termofrio: **zero** no plano grátis do Resend. Se um dia passar do limite, US$ 20 por mês.

## Como fica para quem usa

1. Em Importações › Integrações, a empresa vê o endereço dela (`notas-<sorteio>@entrada.frivo.com.br`) e copia.
2. Cadastra quem pode mandar: o e-mail inteiro ou o domínio (`@contabilidade.com.br`).
3. Encaminha o PDF, a foto ou o XML para esse endereço. Cada anexo vira um documento em Pendentes, com a origem "Recebido por e-mail".

O que já está protegido no código:

- cada empresa tem o seu endereço, sorteado, e pode trocar por outro na hora;
- remetente fora da lista é recusado, e a tela mostra a última recusa;
- só entram PDF, imagem e XML, até 10 MB cada e 10 por e-mail; o mesmo arquivo não entra duas vezes;
- o assunto e o texto do e-mail não são lidos nem guardados;
- o aviso do Resend só vale com a assinatura conferida.

## O que falta para ligar

| Passo | Quem | Onde |
|---|---|---|
| 1. Escolher o subdomínio (sugestão: `entrada.frivo.com.br`) | Edione | decisão |
| 2. Criar o domínio na conta do Resend do Frivo e ligar o recebimento | quem tem a conta | painel do Resend |
| 3. Criar o registro MX que o painel mostrar, só no subdomínio | quem cuida do DNS | DNS de `frivo.com.br` |
| 4. Criar o webhook `email.received` para `https://<endereço do Frivo>/api/webhooks/resend-recebimento` | quem tem a conta | painel do Resend |
| 5. Gravar `RESEND_RECEBIMENTO_DOMINIO`, `RESEND_RECEBIMENTO_CHAVE` e `RESEND_RECEBIMENTO_SEGREDO` e publicar de novo | quem publica | variáveis de Produção |
| 6. Salvar a caixa em Importações, com um remetente, e mandar um PDF de teste | quem usa | Frivo |

**O MX vai no subdomínio, nunca em `frivo.com.br`.** No domínio principal, ele desviaria os e-mails normais da empresa. O próprio Resend recomenda o subdomínio.

Antes do passo 6, conferir que a tabela `importacoes_caixas_email` existe em Produção (`prisma/sql/2027-06-30_importacoes_fila.sql`).

Para desligar tudo: apagar uma das três variáveis. A caixa some da tela e o recebimento para.

## Custo

Preços do Resend vistos em 24/12/2026 pela busca no site deles. A página de preços não abriu daqui: conferir no painel antes de contratar.

| | Grátis | Pro |
|---|---|---|
| Por mês | US$ 0 | US$ 20 |
| E-mails por mês | 3.000 | 50.000 |
| Por dia | 100 | sem limite diário |
| Acima do limite | não passa do limite: confirmar no painel o que acontece com o e-mail que chega depois | US$ 0,90 a cada 1.000, se ligado |

- **O e-mail recebido conta no mesmo limite do enviado.** Com a mesma conta para os dois, um dia cheio de cobranças pode parar o recebimento. No plano grátis, vale uma conta só para receber.
- 100 documentos por mês, um por e-mail, usam cerca de 3% do limite mensal grátis.
- Ler a NF-e em XML não usa IA. O PDF e a foto só usam IA quando alguém pede a leitura, como já é hoje.
- Remetente recusado também gasta um e-mail do limite.

## Alternativas

| Caminho | Por que não |
|---|---|
| Ler uma caixa do Gmail da empresa | Pede login e autorização de cada empresa, e o robô teria acesso a todos os e-mails dela |
| Outro serviço de recebimento (SES, Mailgun, Cloudflare) | Funciona, mas pede código novo; o do Resend está pronto |
| Só o botão Enviar arquivos, como está | Funciona, mas a pessoa baixa o anexo do e-mail e envia à mão |

## Recomendação

Ligar com o Resend grátis, numa conta separada, em `entrada.frivo.com.br`. A decisão é do Edione: o subdomínio e a conta.

## Fora desta linha

O envio por WhatsApp, que a mesma linha cita, é outro assunto: depende de um número ligado à API do WhatsApp.

Fontes: [preços](https://resend.com/pricing), [limites da conta](https://resend.com/docs/knowledge-base/account-quotas-and-limits), [webhook de recebimento](https://resend.com/docs/dashboard/receiving/create-receiving-webhook), [anexos](https://resend.com/docs/dashboard/receiving/attachments).
