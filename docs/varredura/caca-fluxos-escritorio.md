# Caça de defeitos: fluxos do escritório (22/12)

Continuação de `docs/varredura/caca-escritorio.md` (VO-38 e VO-39, PR #1349). Base: banco local de QA (empresa "Polar"),
build de produção na porta 3400, 1440 e 390. Em cada fluxo: fazer, desfazer, repetir, duas pessoas ao mesmo tempo e
celular, conferindo Agenda, Linha do tempo, app do técnico, portal e relatório.

## Achados

| Nº | Fluxo | Defeito | Situação |
|----|-------|---------|----------|
| VO-40 | Trocar a equipe no meio do dia | Salvar a visita com a tela já aberta desfazia a troca de equipe feita por outra pessoa | Corrigido |
| VO-41 | Equipamento: troca de local e garantia | Salvar o equipamento com a tela já aberta desfazia a troca de local feita por outra pessoa | Corrigido |
| VO-42 | Frota: manutenção | Excluir a manutenção deixava a próxima revisão dela no veículo; lançar uma antiga voltava a revisão para o passado | Corrigido |
| VO-43 | App do técnico: selo de garantia | O app usa 30 dias para "vencendo" e ignora o prazo da empresa | Avisado à sessão do PR #1315 |

### VO-40: a troca de equipe sumia quando outra pessoa salvava a visita

- **Como reproduzir (master):** A abre "Editar atividade" da OS-1245 (Thiago e Igor). B, em outra tela, troca para
  Rafael e salva. A muda só a observação e salva. A visita volta para Thiago e Igor, sem aviso. O app do Rafael perde a
  visita e o histórico registra "data agendada" em todo salvar, mesmo sem mudança de data.
- **Causa:** o editor (página e modal da aba Atividades) mandava todos os campos, com a equipe que a tela carregou.
- **Correção:** os dois editores mandam só o que mudou desde que a tela abriu. A equipe vai quando muda ou quando o tipo
  de OS muda, porque a competência é conferida contra o tipo. Salvar sem mudança não chama o servidor.
- **Conferido:** iniciais no cartão da Agenda, linha do técnico na Linha do tempo, ficha da OS e app do técnico. Desfazer
  volta tudo. Repetir não duplica. Seis rodadas de salvar ao mesmo tempo nunca misturaram técnicos. O técnico tirado vê
  "OS passou para outro técnico" no app.
- **Teste:** `tests/unit/varredura-fluxos-escritorio.test.ts`.
- **Prints:** `vo40-equipe-dois-usuarios-{antes,depois}-{1440,390}.png` e `vo40-app-equipe-{trocada,desfeita}-390.png`.

### VO-41: a troca de local do equipamento sumia quando outra pessoa salvava a garantia

- **Como reproduzir (master):** A abre "Editar" do equipamento "Cassete sala de espera". B, em outra tela, troca o local
  para "Local do robô" e salva. A muda o fim da garantia na aba "Dados técnicos" e salva. O local volta para Matriz.
- **Causa:** o PUT do equipamento grava o cadastro inteiro que a tela carregou.
- **Correção:** a tela manda a versão que abriu (`atualizadoEm`). A rota responde 409 quando o equipamento mudou depois.
  A tela mostra "Este equipamento foi alterado por outra pessoa depois que esta tela abriu. Recarregue a página e refaça a
  mudança." PUT sem versão (integração, importação) segue como antes.
- **Achado junto:** na edição, qualquer erro do Salvar aparecia no topo, embaixo do cabeçalho fixo. Quem salvava do fim
  da aba "Dados técnicos" não via o aviso; a tela parecia não responder. Agora a tela rola até o aviso, como no cadastro.
- **Teste:** `tests/unit/varredura-fluxos-escritorio.test.ts`.
- **Prints:** `vo41-equipamento-dois-usuarios-{antes,depois}-{1440,390}.png`.

### VO-42: a próxima revisão do veículo não acompanhava as manutenções

- **Como reproduzir (master):** no veículo PLR0A01, aba Manutenções, registrar uma revisão de 20/12/2026 com próxima em
  20/06/2027 e 55.000 km. O veículo passa a mostrar essa revisão. Excluir a manutenção: o veículo continua com 20/06/2027
  e 55.000 km, e o "Salvar alterações" grava de novo. Lançar depois uma manutenção antiga (10/03/2026, próxima
  10/09/2026) troca a revisão para 10/09/2026, data que já passou.
- **Correção:** a próxima revisão vem da manutenção de realização mais recente que a informa
  (`lib/veiculos/proxima-revisao.ts`). Excluir a manutenção que definiu a revisão volta para a anterior, ou deixa vazio.
  Revisão digitada no cadastro, diferente da manutenção, não muda. A rota devolve a revisão gravada e o formulário mostra
  essa, para o "Salvar alterações" não regravar a antiga. Corrigir uma manutenção (PUT) segue sem mexer na revisão.
- **Teste:** `tests/unit/varredura-fluxos-escritorio.test.ts`.
- **Prints:** `vo42-revisao-veiculo-{antes,depois}-{1440,390}.png`.

### VO-43: o selo de garantia do app usa 30 dias fixos

- `lib/tecnico/garantia.ts › seloGarantia` chama `situacaoGarantia(fim)` sem o prazo da empresa
  (Configurações › aviso de garantia). Com a empresa em 60 dias, um equipamento que vence em 45 dias aparece "Garantia
  vencendo" no escritório e "Em garantia" no app. Na base de QA o prazo é 30, então não aparece.
- A correção passa por `components/tecnico/contexto.tsx` e `app-tecnico.tsx`, que o PR #1315 está mexendo. A sessão dele
  foi avisada; não mexi.

## Decisões para o Edione

### D-18: reativar o equipamento não o devolve às OS futuras do plano

- Inativar retira o equipamento das OS futuras do PMOC (na QA: 9 visitas e as execuções delas) e cancela a OS que fica
  vazia. Reativar devolve o equipamento à lista de seleção, mas não às OS futuras, e não avisa. O equipamento continua no
  plano (`pmoc_equipamentos`), então a próxima geração do plano o inclui; as OS já geradas ficam sem ele.
- **Recomendação:** ao reativar, perguntar "Recolocar nas OS futuras do plano" (padrão sim). No mínimo, o aviso de
  reativação diz "As OS futuras do plano já geradas continuam sem este equipamento."

## Fluxos sem defeito

- **Escala e plantão:** o Frivo não tem escala nem plantão como registro. A jornada fica no cadastro do colaborador
  (`jornadaFaixas`) e a sugestão de horário da Agenda usa o expediente da empresa. Nada para fazer e desfazer.
- **Abastecimento:** não existe como registro próprio. O combustível entra como despesa do veículo (fluxo coberto pela
  sessão de números) ou como reembolso do colaborador.
- **Garantia no escritório:** ficha do equipamento, OS e portal usam o dia civil de Brasília e o prazo da empresa.
- **Baixa do equipamento:** inativar duas vezes responde "Já estava inativo". A lista de seleção da OS esconde o inativo e
  volta a mostrar depois de reativar. O retorno às OS futuras ficou na D-18.
- **Chamado do portal até virar OS (390 no portal):** o cliente abre o chamado e o duplo toque em "Enviar chamado" cria um
  só. Duas pessoas aceitam ao mesmo tempo: uma recebe 200 e a outra "Esta solicitação já foi tratada (aceita ou
  recusada) por outra pessoa." (409). O chamado aceito aparece na Agenda, na Linha do tempo, no app do técnico e no
  portal como "Agendada". Cancelar tira da Agenda e do app. A Linha do tempo mostra a visita como cancelada, que é a
  regra dela, e o portal mostra "Cancelada" com o acompanhamento. Repetido em duas rodadas.
  Prints: `chamado-portal-{aceito,cancelado}-390.png` e `chamado-portal-duplo-toque-390.png`.

Todos os prints estão em `docs/varredura/prints/cobertura-operacional/` e foram tirados só na base de QA.
