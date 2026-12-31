# O dia de ligar o Asaas

Roteiro do Edione, cerca de uma hora. A conta do Asaas foi aprovada em 26/12/2026.
`tests/unit/assinatura-dia-de-ligar-pg.test.ts` percorre as partes 3 a 6 no Asaas falso, nesta ordem.

**A chave e o token só passam do Asaas para a Vercel.** Nunca por conversa, e-mail, print ou repositório.
O cadastro público (#1431) continua desligado: nada aqui o liga.

## 1. Antes do dia

- [ ] Publicados os PRs da assinatura: método do Asaas, avisos fora de ordem e conexão no painel.
- [ ] Aplicados em produção os SQL `2027-07-04_assinatura_cancelamento_pela_empresa`, `2027-07-05_assinatura_plano_e_faturamento` e `2027-07-13_nota_da_mensalidade`.
- [ ] Em Admin › Assinaturas › Planos: nome, preço e dias de teste conferidos.
- [ ] Em Admin › Assinaturas › Empresas: **Termofrio como Isenta** e as demais como **Uso livre** ou **Isenta**.
  - Se alguma estiver em teste, em atraso ou em somente leitura, **não ligar**: ela travaria na hora. Isentar primeiro.
- [ ] Pedir ao suporte do Asaas a **tokenização de cartão**. Sem ela, o Asaas recusa mudar o valor de assinatura no cartão (troca de plano, reajuste e fim de desconto).

## 2. O que colar e onde

**No Asaas**, menu do usuário › Integrações › Webhooks › Criar Webhook:

| Campo | Valor |
|---|---|
| URL | `https://<domínio do Frivo>/api/webhooks/asaas` |
| E-mail | O do Edione: o Asaas avisa ali se a fila parar |
| Versão da API | 3 |
| Token | Gerar token, e copiar |
| Envio | Sequencial |
| Eventos | Todos de cobrança; os de assinatura "removida" e "inativada". Os de nota fiscal, só se a nota automática for ligada |

Depois, Integrações › Chaves de API › gerar a chave de **produção**, e copiar. Ela aparece uma vez só.

**Na Vercel**, projeto do Frivo › Settings › Environment Variables, só em **Production**:

| Nome | Valor |
|---|---|
| `ASAAS_API_KEY` | A chave, que começa com `$aact_prod_` |
| `ASAAS_WEBHOOK_TOKEN` | O token do webhook |
| `ASAAS_AMBIENTE` | `producao` (sem isso, o Frivo fala com o ambiente de teste e a chave é recusada) |
| `FRIVO_EMAIL_API_KEY` e `FRIVO_EMAIL_REMETENTE` | A chave do Resend e o remetente. Sem elas, os avisos do fim do teste ficam só na tela |

Por fim, Deployments › último deploy › **Redeploy**. A variável só vale no deploy novo.

## 3. Conferir em 2 minutos

1. Admin › Assinaturas mostra **Asaas ligado** e **Ambiente de produção**, sem faixa vermelha.
2. Empresas continua com Uso livre e Isenta, como antes.
3. Um administrador da Termofrio **não** vê Plano e faturamento em Configurações.

Algo diferente: parte 6.

## 4. O teste de R$ 5,00

A empresa de teste precisa de um CNPJ válido que ainda não esteja no Frivo, de preferência do Edione.

1. Admin › Empresas › **Nova empresa**.
2. Admin › Assinaturas › Cupons › **novo cupom** `TESTE5`: valor fixo, **R$ 392,00** por mês, 1 mês, plano Essencial, limite de 1 empresa. O Essencial de R$ 397,00 sai por R$ 5,00, o mínimo da fatura. Com outro preço, o desconto é o preço menos R$ 5,00.
3. Na lista de empresas, **Ligar cobrança** só na empresa de teste.
4. Entrar com o administrador dela, em Configurações › Plano e faturamento: plano **Essencial**, **Pix**, cupom `TESTE5`. **Conferir R$ 5,00 antes de assinar.**
5. Abrir a fatura e pagar o Pix.

Tem de acontecer, em até um minuto:

- ao voltar para a aba do Frivo, a fatura está **Paga**;
- Admin › Assinaturas mostra a data do **último aviso do Asaas**.

Pagou e continua em aberto: o aviso não chegou. No Asaas, abrir o webhook e ver a resposta. **401** é token diferente do da Vercel. A rotina das 7h43 corrige a fatura no dia seguinte.

6. Na mesma empresa, trocar para **Cartão** e conferir no Asaas que a próxima fatura mudou de forma. É a única prova da troca com o Asaas de verdade.

## 5. Encerrar o teste

1. No Asaas, **estornar** a cobrança de R$ 5,00. A fatura passa a **Estornada** no Frivo. A tarifa do Asaas pode não voltar.
2. Admin › Assinaturas › **Cancelar assinatura**. No Asaas, a assinatura e as faturas em aberto somem.
3. **Isentar** a empresa de teste e **pausar** o cupom `TESTE5`.

Sem o cancelamento, a fatura do segundo mês sai no preço cheio.

Só então liberar a primeira empresa de verdade, uma de cada vez: **Dar teste grátis** ou **Ligar cobrança**.

## 6. Como voltar atrás

**Uma empresa:** Isentar. A cobrança dela para no Asaas e o uso continua livre.

**Tudo, nesta ordem:**

1. **Cancelar ou isentar no painel cada empresa que assinou.** Sem a chave, o Frivo não consegue mais parar a cobrança, e o Asaas continuaria cobrando.
2. Na Vercel, apagar `ASAAS_API_KEY` e fazer o Redeploy. Ninguém fica travado e ninguém vê a assinatura; nada é apagado.
3. No Asaas, desligar o webhook.

**A chave vazou:** apagar a chave no Asaas primeiro, gerar outra, trocar na Vercel e fazer o Redeploy.

**Ligar de novo depois:** repetir a conferência da parte 1. O teste grátis continua contando os dias com a chave fora.
