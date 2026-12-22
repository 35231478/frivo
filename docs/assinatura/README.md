# Assinatura do Frivo pelo Asaas

O Frivo cobrando as empresas clientes: 2 planos configuráveis, teste grátis sem cartão, cartão, Pix e boleto pela
página de pagamento do Asaas (o Frivo nunca recebe dado de cartão), aviso do Asaas conferido, atraso sem apagar dado.

## Como liga

| Variáveis na Vercel                         | Modo          | O que acontece                                                   |
|---------------------------------------------|---------------|------------------------------------------------------------------|
| nenhuma (produção)                          | desligado     | A tela mostra os planos sem botões. Ninguém assina nem é travado. |
| nenhuma (desenvolvimento e QA)              | simulado      | Faturas e página de pagamento simuladas, nada sai para a rede.    |
| `ASAAS_API_KEY` (+ `ASAAS_WEBHOOK_TOKEN`)   | sandbox       | Asaas de teste (api-sandbox).                                      |
| as duas + `ASAAS_AMBIENTE=producao`         | produção      | Asaas de verdade.                                                  |

A chave é cadastrada só pelo Edione, nas variáveis de ambiente da Vercel. Ela não passa pelo código, pelo chat nem
pelo PR.

## Planos (Admin › Assinaturas)

Os valores do PR são os da base aprovada pelo Edione. O SQL os grava uma única vez e, depois, tudo muda pelo painel.

| Plano     | Valor        | Teste grátis | Técnicos | Usuários de escritório | Frivo IA | Licitações |
|-----------|--------------|--------------|----------|------------------------|----------|------------|
| Essencial | R$ 397/mês   | não          | até 5    | até 3                  | não      | não        |
| Completo  | R$ 697/mês   | 30 dias      | até 15   | a preencher            | sim      | sim        |

- O limite de uso da Frivo IA durante o teste fica vazio (sem limite) até ser preenchido no painel.
- Mudar o preço de um plano não altera quem já assinou: a assinatura guarda o valor contratado, e trocar a forma de
  pagamento não reajusta.
- Mudar de plano grava o valor do plano novo.

## Regras

- **Teste grátis:** só no plano com dias de teste (o Completo), sem pedir cartão. A faixa do topo avisa nos últimos
  7 dias. O e-mail aos administradores sai faltando 7, 3 e 1 dia, um de cada, pelo cron diário
  (`/api/cron/assinaturas`).
- **Fim do teste sem assinar:** somente leitura e exportação no dia seguinte ao último dia. Nada é apagado.
- **Atraso de fatura:** 7 dias de carência com aviso, depois somente leitura até pagar. Pagou, destrava em segundos.
- **Somente leitura:**
  - Toda gravação é recusada no servidor (middleware), menos a própria conta, a assinatura (para pagar) e as
    exportações que saem por POST: a exportação de dados da empresa e o "exportar" das ações em massa.
  - Os botões de gravar somem onde a tela confere a permissão.
  - A cobrança em lote de boletos não é exportação e continua recusada.
- **Recursos:** a Frivo IA e as Licitações só existem para quem tem o recurso no plano. No plano que os inclui, nascem
  ligados, e a empresa ainda pode desligar em Módulos.
- **Vagas:**
  - Técnicos de campo ativos e usuários de escritório ativos contam. O login do app do colaborador e o contador
    (que tem as 2 vagas próprias) não contam.
  - No limite, o cadastro novo e a reativação são recusados com o aviso de mudar de plano.
  - Quem já está cadastrado continua, e as OS em andamento seguem.
  - A tela "Plano e assinatura" mostra "X de N".
- **Sem assinatura ou isenta:** a empresa segue como hoje, sem limite. A empresa da casa (Termofrio) é isentada pelo
  menu da linha em Admin › Assinaturas.
- **Aviso do Asaas (webhook):**
  - O token é conferido em tempo constante.
  - O aviso repetido é registrado uma vez e não é aplicado de novo.
  - O aviso antigo não desfaz pagamento.
  - Com a chave, a cobrança é relida no Asaas antes de aplicar.

## O que o Edione precisa fazer

1. Aplicar `prisma/sql/2027-07-01_assinatura_frivo_asaas.sql` no banco de produção **antes** do deploy. Ele é aditivo:
   cria 4 tabelas novas e grava os 2 planos iniciais.
2. Na Vercel, cadastrar:
   - `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN`; e `ASAAS_AMBIENTE=producao` quando sair do sandbox;
   - para os e-mails do fim do teste saírem com o remetente do Frivo, `FRIVO_EMAIL_API_KEY` (Resend) e
     `FRIVO_EMAIL_REMETENTE`. Sem elas, o e-mail usa a configuração de e-mail da própria empresa. Sem nenhuma, o
     aviso fica só na faixa do sistema.
3. No Asaas, criar o webhook `https://<domínio do Frivo>/api/webhooks/asaas` com o mesmo token e os eventos de
   cobrança (PAYMENT_*).
4. Em Admin › Assinaturas:
   - isentar a Termofrio;
   - confirmar os dias de teste (15 a 30);
   - preencher o limite de usuários de escritório do Completo e o limite de uso da IA no teste.
5. Decidir quando as empresas que já usam o Frivo recebem um teste. Até lá, elas seguem sem assinatura e sem nenhuma
   trava.
6. Conferir no sandbox o cabeçalho do token do webhook (`asaas-access-token`) e as URLs da API. Elas vieram dos SDKs
   públicos.

## Prints

Em `prints/`, nas larguras de 390 e 1440. Os de "antes" foram tirados do master e os de "depois", do QA local com o
Asaas simulado.
