# App do técnico — defeitos do teste em produção (04/12, PR A)

**Sem mudança de schema e sem SQL que altere dados.** Vem do teste do Edione em produção. Os itens 1 e 2 atingiram
cliente real.

## O que muda

### 1. OS cancelada sai do app e o servidor recusa a execução

O caso: a OS-4470 foi cancelada no escritório. No dia seguinte ela apareceu no Meu dia, e o técnico registrou chegada,
iniciou e concluiu a atividade. A atividade estava aberta; só a OS estava cancelada, e o app olhava só a atividade.

- **Meu dia e Agenda**: a atividade de OS cancelada não aparece mais, nem a que já estava em andamento
  (`ATIVA_NO_APP`, em `lib/tecnico/dia.ts`).
- **No aparelho**: no próximo sync, o que estava guardado some do Meu dia, com o aviso que já existia ("Saiu do seu
  dia: OS-4470, cancelada"). Aberta pelo histórico, a OS mostra a faixa de cancelada e fica só leitura
  (`statusNoApp`).
- **No servidor**: chegada ("Cheguei"), "A caminho", início, pausa, equipamento feito, checklist, fotos, materiais e
  conclusão são recusados com: "Esta OS está cancelada: nada foi registrado. Para continuar o serviço, a OS precisa
  ser reaberta no escritório." A recusa vale para o app e para as telas de execução do escritório: é a mesma porta
  de entrada (`carregarContexto`).
  - O que o técnico gravou sem sinal antes de saber do cancelamento volta recusado. O app já mostra o motivo e
    oferece descartar o que esperava por aquela atividade.
- **Continuam passando**: o comentário, que tem a regra dele (a conversa de OS cancelada fica só para leitura), e a
  despesa que o técnico já pagou, que vai para o escritório decidir.

### 2. Nenhum aviso ao cliente de OS cancelada

- O e-mail "Técnico a caminho" / "Técnico chegou ao local" não sai. A recusa do item 1 já impede, e a regra do aviso
  também confere a OS (`decidirAviso` com `osCancelada`), para nenhum outro caminho escapar.
- O app não oferece o WhatsApp do cliente nem os botões de aviso na OS cancelada.
- Portal: não há aviso automático do app ao portal. Os outros e-mails ao cliente já conferiam a OS cancelada
  (confirmação do serviço e relatório automático).

### 3. Card "Comissões" do Meu dia mostra o que o técnico tem a receber

- Antes: só a Prevista, sem rótulo. Com o gatilho padrão (conclusão da OS), a comissão vira Liberada e o card voltava a
  R$ 0,00, como se o técnico tivesse perdido a comissão.
- Agora: o valor é **a receber** (Prevista + Liberada ainda não paga), com o rótulo "a receber" embaixo.
- O "+ R$ … aguardando envio" continua somando ao vivo. A Paga fica só no extrato do Perfil.

### 4. "Minhas comissões" vazio fala do que a pessoa faz

- Quem tem regra de Executor: "Nenhuma comissão ainda. Ela nasce quando você conclui um equipamento com o relatório
  completo."
- Quem tem só regra de Vendedor: o texto de antes ("…quando um orçamento seu é aprovado").
- Quem tem as duas, ou nenhuma conhecida: um texto que serve às duas.

### 5. A linha do extrato: serviço — equipamento, uma vez

- Antes: nome + marca + modelo do equipamento. A importação que pôs "Não informada" na marca e copiou o nome no modelo
  saía "… Split HW 18.000 Btu Não informada ( LBDF ) - (Apoio) - Sala CPA - Split HW 18.000 Btu".
- Agora: o nome do equipamento como em todo o sistema (`nomeDoEquipamento`). Sem nome, tipo, marca de verdade e
  capacidade. A marca de enchimento ("Não informada", "N/I", "-") não entra.

### 6. OS sem serviço lançado avisa que não gera comissão do técnico

- Com regra de Executor ativa (e o Desempenho ligado), a OS sem nenhuma linha de serviço mostra em "O que falta":
  "Sem serviço lançado, esta OS não gera comissão para o técnico". O item leva à aba Comercial.
- É um lembrete (ação), não um alerta, e não trava nada. Some com a primeira linha de serviço, na OS cancelada e na
  faturada.

## Decisões de produto

- **Cancelar a OS não cancela as atividades dela.**
  - Conferido como pedido. Cancelar a OS é reversível ("Reabrir"). Se as atividades fossem canceladas junto, reabrir
    não saberia quais estavam canceladas antes e quais foram pelo cancelamento da OS.
  - Em vez disso, há uma regra só: **OS cancelada vale como cancelada em todo o app** (lista, OS aberta, servidor).
    Reaberta a OS, tudo volta como estava.
- **O escritório também não grava execução em OS cancelada** (mesma porta de entrada). Para continuar o serviço,
  reabre a OS primeiro, como já era para concluir.
- **Despesa e comentário passam pela recusa**: a despesa é dinheiro que o técnico já gastou, e o comentário segue a
  regra própria da conversa.
- **Card de comissões**: a receber = Prevista + Liberada não paga (decisão aprovada pelo Edione).
- **O lembrete da OS sem serviço** aparece até a OS ser faturada: concluída e não faturada, ainda dá tempo de lançar
  o serviço.
- **Dado de produção não é alterado.** A OS-4470 continua cancelada, com a atividade concluída e o aviso registrado
  no histórico. Para achar os casos assim, há o diagnóstico (só leitura):
  `psql "$DATABASE_URL" -f prisma/sql/diagnostico/os-cancelada-com-execucao.sql`.

## Arquivos

- `lib/tecnico/dia.ts`: `ATIVA_NO_APP` (Meu dia e Agenda); o cartão com `statusNoApp`.
- `lib/tecnico/somente-leitura.ts`: `statusNoApp`.
- `lib/execucao/contexto.ts`: a recusa da OS cancelada (`MSG_OS_CANCELADA`, `permitirOsCancelada`).
- `lib/tecnico/sync.ts`: comentário e despesa passam pela recusa.
- `app/api/tecnico/atividades/[atividadeId]/route.ts`: o retrato da OS cancelada (status, sem aviso e WhatsApp).
- `lib/tecnico/aviso-cliente.ts` e `lib/execucao/aviso-cliente.ts`: o aviso confere a OS.
- `lib/tecnico/comissao.ts` (`aReceber`) e `components/tecnico/comissoes-do-dia.tsx`: o card.
- `lib/comissoes/frase.ts`: `textoSemComissao` e `equipamentoNoExtrato`.
- `lib/comissoes/servidor.ts`: `papeisDoUsuario` e o nome do equipamento no extrato.
- `app/api/perfil/comissoes/route.ts` e `components/perfil/minhas-comissoes.tsx`: o texto do extrato vazio.
- `lib/os/central.ts` e `app/(dashboard)/ordens/[id]/page.tsx`: o lembrete da OS sem serviço.
- `prisma/sql/diagnostico/os-cancelada-com-execucao.sql` (novo, só leitura).
- Testes:
  - `tests/unit/tecnico-os-cancelada-pg.test.ts` (novo, PostgreSQL real): itens 1 e 2;
  - `tests/unit/tecnico-comissoes-defeitos.test.ts` (novo): itens 3 a 6;
  - `com2b-app-ui` (o card), `com2-executor-pg` (a linha do extrato e os papéis da pessoa).
