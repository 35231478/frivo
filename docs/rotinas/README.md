# O que roda sozinho: rotinas agendadas e avisos de fora

Rotinas agendadas (cron da Vercel, `vercel.json`) e avisos que chegam de fora (PlugNotas, WhatsApp, Itaú, Inter):
o que cada um faz, o que pode dar errado e o que acontece quando dá.

- Código: `lib/rotinas/catalogo.ts` (a lista) e `lib/rotinas/servidor.ts` (registro, trava, nova tentativa, aviso).
- Tela do dono do Frivo: `/admin/rotinas` (só SUPER_ADMIN).
- SQL: `prisma/sql/2027-07-01_rotinas_execucoes.sql`, só aditivo. **Aplicar antes do merge.**
  - Se o código subir antes do SQL, as rotinas seguem rodando: o registro falha em silêncio e vai ao console.
  - A trava fica desligada até o SQL entrar (a rodada roda mesmo sem a tabela).

## Como funciona

1. **Registro.** Cada rodada agendada grava uma linha em `rotina_execucoes`:
   - situação (RODANDO, OK, FALHOU, PULADA), início, fim, duração, resumo e falhas por empresa;
   - o histórico guarda 90 dias.
2. **Trava contra duas rodadas juntas** (`rotina_travas`, prazo de 15 min).
   - A segunda rodada que chega junto fica PULADA e registrada.
   - A rodada que morreu no meio libera a trava quando o prazo vence.
3. **Por empresa.**
   - Empresa inativa (`Empresa.ativo = false`) fica de fora.
   - Empresa em somente leitura (teste vencido, fatura do Frivo em atraso ou assinatura cancelada): a rotina que cria cobrança, conta, pedido ou OS, ou que manda mensagem ao cliente, para (`soEmUso`). Retoma quando a assinatura volta, sem repetir. Seguem a conferência do que já saiu (boleto, NFS-e, notas recebidas), os avisos internos e os relatórios.
   - A falha de uma empresa não para as outras.
   - O estado de cada empresa fica em `rotina_estados`: último acerto, última falha, erro e falhas seguidas.
4. **Nova tentativa com limite.** Só para falha passageira: tempo esgotado, rede, 429 e 5xx, banco ocupado.
   - São 3 tentativas no total, com espera de 2 s e 6 s.
   - Dado inválido ou credencial recusada não tenta de novo.
   - Onde repetir poderia mandar e-mail em dobro, a rotina não tenta de novo na mesma rodada, só marca a falha. É o caso de ARTs, régua e lembretes.
5. **Aviso ao administrador.** Aparece no sino e em Pendências como "Rotinas automáticas com falha".
   - Vale para a rotina que falhou nos últimos 7 dias e não voltou a dar certo.
   - Quem vê: Configurações › Gerenciar.
   - O detalhe diz o problema e o que fazer, e o clique leva à tela que resolve.
   - O aviso some sozinho na primeira rodada que dá certo.
   - Fica fora do aviso dele a rotina que não rodou: isso é do Frivo (item 6).
6. **Rotina que não rodou** (`lib/rotinas/vigia.ts`). A Vercel não avisa quando o agendamento não dispara nem quando corta a rodada.
   - Não rodou: passaram 2 h do horário previsto e nenhuma rodada começou.
   - Interrompida: a rodada passou do prazo da trava sem terminar. A rodada seguinte fecha a linha como FALHOU.
   - Falhou: a rodada inteira deu erro.
   - Onde aparece: em `/admin/rotinas`, no sino de quem administra o Frivo (SUPER_ADMIN) e num e-mail, cada rotina no máximo uma vez por dia.
   - Quem confere: o fim das rodadas e o sino, no máximo uma vez por hora em cada instância. A rodada que falha inteira confere sempre. O sino de quem usa o sistema cobre o agendador inteiro parado.
   - Rotina nova ou com horário novo só conta depois de vista pela primeira vez (marca `vista:` em `rotina_marcas`).
7. **O que fez.** A tela soma os números do resumo da rodada (`lib/rotinas/quanto-fez.ts`).
8. **Mensagem sem segredo.** O erro guardado passa por `mensagemDoErro`, que troca `Bearer …` e `?token=` por `***`.
9. **Fuso.** O horário do cron é UTC. A tela mostra o horário de Brasília. Contagem de dias usa dia civil de Brasília (`lib/fuso.ts`).

## Tempo e fila (`lib/rotinas/tempo.ts`)

- A Vercel corta a função aos 300 s, sem avisar. Aos 230 s a rodada para de começar trabalho.
- O que faltou continua numa parte seguinte, que a própria rota chama com o segredo do cron (até 20 por dia).
- Saem até 2 mensagens ao mesmo tempo por empresa e até 4 empresas juntas (`juntos`). Exceções: o faturamento de contratos trata um contrato de cada vez em cada empresa, e o e-mail de detalhes sai em 2 ao todo, porque segura uma conexão do banco.
- A empresa grande para no meio e continua dela na parte seguinte: vale para régua, lembretes de orçamento e do pedido, relatórios em espera, faturamento e OS do PMOC. O contrato que a rodada já tratou não volta na mesma rodada.
- Limite por segundo do provedor de e-mail: a mensagem recusada espera o tempo pedido e sai de novo, até 15 s no total (`lib/email-provedor.ts`).
- A fila começa pela empresa há mais tempo sem vez. Se uma parte se perder, o dia seguinte começa por quem faltou.
- Vários itens da mesma empresa com erro contam uma falha por rodada. A rodada completa sem erro limpa a falha anterior.
- Fora do agendador (botão da tela), a função roda até o fim.
- A conferência diária dos boletos segue numa rodada só e começa por outra empresa a cada dia.
- Ficam sem partes: Reconciliar NFS-e (50 notas por rodada, e o sino também consulta), municípios, encerramentos e assinaturas.
- Laço novo por empresa: `for (const id of await filaDoDia(ids))`. Lista de itens: `enquantoDerTempo(itens)`. Mais de um por vez: `juntos(fila, quantos, fn)`. Rota: `responderRotina("<id>", fn, req)`.

## Inventário

Legenda: **ok** = já estava certo; **novo** = mudou neste PR; **aberto** = fica para depois (ver abaixo).

| Rotina (Brasília) | Autenticação | Rodada repetida | Duas juntas | Fora do ar / tempo | Metade gravada | Empresa inativa / módulo | Fuso |
|---|---|---|---|---|---|---|---|
| Notas recebidas (07:07) | ok CRON_SECRET | ok (chave da nota) | novo trava | ok erro na empresa; novo aviso | aberto conta a pagar | novo inativa; ok busca ligada | ok |
| Reconciliar NFS-e (07:17) | ok | ok | novo trava | novo um erro não para a rodada | novo efeitos retomados | ok módulo na emissão | ok |
| Lembretes de orçamento (08:12, segunda a sábado) | ok | ok (chave por etapa) | novo trava | novo por empresa | ok | ok módulo | novo dia civil |
| Relatórios de serviço em espera (08:05, segunda a sábado) | ok | ok (chave por atividade, contato e canal) | ok trava | ok por empresa | ok | ok inativa | ok |
| Relatórios agendados (06:51) | ok | ok (chave do dia) | novo trava | ok por agendamento; novo aviso | novo em partes; envio parado sai de novo | novo inativa | ok |
| Assinatura do Frivo (07:43) | ok CRON_SECRET | ok (avisos marcados; conferência relê o Asaas) | novo trava | ok uma falha do Asaas não para as outras | ok | ok só empresa com assinatura | ok dia civil |
| Pedidos de compra recorrentes (06:17) | ok | ok (idempotente no dia) | novo trava | ok | ok | ok inativa e somente leitura | ok |
| Faturar contratos (08:23) | ok | ok (execução com lease) | ok lease + novo trava | novo um passo não para os outros | ok | ok inativa e somente leitura; ok módulo | ok |
| Municípios (08:29) | ok | ok | novo trava | ok | ok | não se aplica | ok |
| Ocorrências (08:37) | ok | novo resumo diário sem repetir | novo trava | ok por empresa; novo aviso | ok | novo inativa; ok ligada | aberto dias em ms |
| Lembretes do pedido (08:41) | ok | ok | novo trava | ok por cliente; novo aviso | ok | ok inativa | ok |
| Orçamentos a fazer (08:47) | ok | ok (avisoEm) | novo trava | ok | ok | novo inativa; ok módulo | aberto dias em ms |
| ARTs (08:53) | ok | ok (chave depois do envio) | novo trava (fecha o e-mail em dobro) | ok por empresa; novo aviso | ok | novo inativa | ok |
| Boletos sem resposta do banco (de 15 em 15 min, 6h às 24h) | ok | ok (posse na conta) | trava; posse de 90 s por conta | novo por empresa; prazo de 240 s | ok (o pedido fica anotado) | só com `BOLETO_INTER_CONFIRMAR=1` e a chave do Inter ligada; sem a geral, nenhuma consulta | ok |
| Conferir boletos (09:13) | ok | ok | ok trava e registro | ok por empresa; prazo de 270 s | ok | só com o banco ligado | ok |
| Régua de cobrança (09:31, segunda a sábado) | ok | ok (chave) | novo trava; novo ENVIANDO preso volta em 30 min | novo por empresa; novo aviso | ok | novo inativa; ok módulo | aberto UTC-3 fixo |
| E-mails de cobrança devolvidos (10:41, 14:41 e 18:41, segunda a sábado) | ok | ok (`devolvido_em` marca uma vez) | trava; só consulta, não envia | por empresa; aviso | ok; a chave só de envio fica sem o aviso | inativa | ok |
| Push esquecidas (agendador externo) | ok | ok (PushEnvio) | novo trava | novo por empresa | ok | ok inativa | ok |

| Aviso de fora | Autenticação | Aviso repetido | Fora de ordem | Fora do ar | Metade gravada | Empresa inativa / módulo |
|---|---|---|---|---|---|---|
| PlugNotas | ok segredo por empresa (hash) | ok consulta a situação real | ok consulta a situação real | ok 503 (reenvio); novo estado e aviso | novo efeitos retomados | ok módulo |
| WhatsApp (Meta) | ok assinatura HMAC | ok wamid único | ok relógio só avança | ok 500 (reenvio); novo estado e aviso | novo mensagem e conversa juntas | novo inativa; ok módulo |
| Itaú | ok token por integração (cifrado) | ok conferência | ok conferência | novo estado e aviso; novo 500 em erro inesperado | ok | processa mesmo inativa (pagamento real não se perde) |
| Inter | só nota (ver abaixo) | ok | ok | só nota | ok | só nota |
| E-mail (Resend) | Não há aviso de volta: a rotina de devolvidos pergunta ao Resend | | | | | |
| Assinatura / plano | Não há webhook de cobrança; `Empresa.plano` não é usado | | | | | |

## O que muda para quem já usa

- As rotas de cron devolvem `ok: true` e, se houver, `falhasPorEmpresa`.
  - A rodada PULADA devolve 200 com `pulada: true`.
  - A rodada que lança erro devolve 500 com `erro`; a Vercel registra a falha.
- **Empresa inativa** não recebe mais régua, ARTs, ocorrências, notas recebidas, relatórios agendados, orçamentos a fazer nem lembretes de orçamento.
  - Também não recebe aviso de WhatsApp: o aviso é ignorado com 200.
- **Lembretes de orçamento:** a contagem de dias passou a ser por dia civil de Brasília, e não mais em blocos de 24 h desde o UTC.
  - Um lembrete que saía no fim do dia pode sair no dia certo.
- **Faturar contratos:** um passo com erro não impede os outros 4. A rodada termina com 500 e o nome do passo.
- **Reconciliar NFS-e:** um erro inesperado numa nota não para mais a rodada; fica na nota e segue.
- **Ocorrências:** o resumo diário por e-mail sai uma vez por dia, mesmo com duas rodadas no mesmo dia.
- **Aviso novo** no sino e em Pendências para quem tem Configurações › Gerenciar: "Rotinas automáticas com falha".

## Inter (só leitura e nota; nada mudou)

A rota da conferência diária (`/api/cron/conferir-boletos`) passa pelo registro e pela trava; a conferência em si (`boleto-conferir-server.ts`) é a mesma. O caminho de emissão e o aviso do Inter (`/api/webhooks/inter`) ficaram como estão. A tela do dono lê o estado do Inter em `IntegracaoInter.ultimoErro` e `ultimoAvisoEm`, e o do Itaú em `IntegracaoBancaria`. Notas para um PR futuro, com aprovação:

1. A conferência compara a situação com `===`: um texto novo do banco (maiúsculas, acento) cai como "sem mudança".
2. O token do aviso do Inter fica em texto puro no banco. Os outros segredos ficam cifrados.
3. O aviso do Inter não confere se a integração está ativa antes de processar.
4. O aviso do Inter e o do Itaú respondem 200 mesmo quando o banco não responde à consulta. O banco não reenvia, e a conferência diária cobre a lacuna.

## Corrigido depois (#1412)

- **Relatórios agendados em partes:** cada parte para de começar agendamentos aos 220 s. A parte seguinte é chamada pela própria rota, com o segredo do cron, e continua de onde parou (até 12 partes no dia). O envio preso em "Enviando" há mais de 20 min fica como "Falhou", com o motivo, e sai de novo.
- **Régua de cobrança:** o e-mail e o WhatsApp ligam cada um sozinho. Antes, com o e-mail desligado, o WhatsApp também não saía.

## O que fica em aberto

- **Notas recebidas:** a nota é gravada antes da conta a pagar. Se a segunda parte falhar, a conta não nasce, e nada a retoma.
- **Fuso:** ocorrências (`regras.ts`) e orçamentos a fazer ainda contam dias em milissegundos. A régua usa UTC-3 fixo, o que hoje está certo porque o Brasil não tem horário de verão.
- **Tempo esgotado:** as chamadas ao Resend e ao web-push não têm limite próprio. Hoje vale o limite da função (`maxDuration`).
- **Push:** `/api/cron/push` precisa de um agendador externo, que não está no repositório (docs/push-notificacoes.md).
- **Faturar contratos:**
  - A falha ainda não é ligada à empresa do contrato. Aparece na tela do dono, mas não no aviso ao administrador.

## Passagem

- Branch `claude/admiring-cori-01k450-rotinas`, um PR contra a master.
- Testes: `tests/unit/rotinas-pg.test.ts` (Postgres real) e `tests/unit/rotinas-catalogo.test.ts` (catálogo igual ao vercel.json).
- Para pôr uma rotina nova no registro:
  1. Entrada em `ROTINAS`.
  2. Na rota, `return responderRotina("<id>", (ctx) => …)`.
  3. Use `ctx.porEmpresa` no laço, ou `falhaNaRotina`/`acertoNaRotina` no `catch` que já existe.
