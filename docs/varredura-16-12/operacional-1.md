# Varredura do Operacional, parte 1 (16/12/2026)

Escopo: **Operações** (OS, Atividades, Conversas, Agenda, Linha do tempo, Obras, Cumprimento de prazos, Conferir materiais,
Pendências técnicas, Mapa), **Equipamentos** (lista, Conferir cadastro, QR Codes, PMOC, ARTs) e **Frota** (Veículos, Checklists).
O menu lateral (`components/layout/sidebar.tsx`) ficou de fora: a reorganização do menu é outra tarefa.

## Como foi feito

1. **Leitura do código**, tela por tela: cada `fetch` contra as rotas que existem (e o método), cada link contra as
   páginas, botões sem ação, criar sem editar ou inativar, textos, termos, emoji, código morto. Os achados estão nas
   seções "Operações", "Equipamentos" e "Frota" abaixo, com arquivo e linha (da master de 16/12).
2. **Navegador** (Chromium, servidor de produção local, empresa de teste com dados fictícios, perfil de gestão,
   1366 px): cada tela aberta e cada elemento clicável do conteúdo clicado, recarregando a tela entre cliques. Ações
   destrutivas (excluir, inativar, cancelar) ficaram de fora do robô e foram conferidas na leitura do código. Resultado
   na seção "No navegador".

Severidade: **alta** = quebrado para o usuário; **média** = confuso, redundante ou inconsistente; **baixa** = limpeza.

## Situação de cada achado

| Achado | O que é | Situação |
|---|---|---|
| OP A1 | Sino "Etapas vencendo hoje" abre a lista errada | Corrigido: #873 |
| OP M1 | Trilha de Cumprimento de prazos | Corrigido: #873 |
| OP M2 | "Conferir materiais" e o filtro "OS a conferir" | Decidido em 18/12 e feito no #1022: a conferência fica dentro da OS; sai o item do menu, e o endereço antigo leva à lista de OS filtrada "a conferir" |
| OP M3 | "Exportar em PDF" e "Mais opções › Imprimir" abrem o mesmo relatório | Decidido em 18/12 e feito no #1023: um botão só ("Exportar em PDF", que também imprime) |
| OP M4 | Lápis da lista só abre a OS; clique na linha de Atividades não abre | Linha e cartão de Atividades abrem a OS: #973. O lápis da lista de OS: decisão (ver "Pontos para levar ao Edione") |
| OP M5 | Pendência técnica: Dispensar só em lote; não se edita | Dispensar na gaveta: #881. Editar (descrição e equipamento, só a aberta, com o rastro): decidido em 18/12 e feito no #1025 |
| OP M6 | Mapa: "Nova atividade" e texto do link de configuração | Texto: #877. "Nova atividade" fica: pedido do Edione na tarefa do Mapa (#857) |
| OP M7 | OS "inativada" no lugar de "cancelada" | Corrigido nas mensagens: #885. O texto gravado no histórico fica (o portal o reconhece) |
| OP M8 | A mesma explicação três vezes na lista de OS | Corrigido: #973 (fica no ⓘ da tela) |
| OP M9 | Técnico ou Colaborador conforme a tela | Sem mudança: `docs/vocabulario.md` não define o nome de quem executa (ver "Pontos para levar ao Edione") |
| OP M10 | "Calendário" no lugar de "Agenda" | Corrigido: #885 |
| OP M11 | "Unidade" ou "local de atendimento" no lugar de "Local" | Corrigido: #978 |
| OP M12 | Duas telas de Nova OS | Decidido em 18/12: fica a completa. #1026: o "+ no dia" da Agenda abre a Nova OS com o dia e a hora padrão; sai o modal. #1041: "+ Nova OS" também no topo da Agenda, como no Calendário do Field |
| OP M13 | "Comentários" na OS, "Conversas" no menu | Sem mudança: a regra não define (ver "Pontos para levar ao Edione") |
| OP M14 | Obra: Cancelar e Inativar; selo no masculino | Selo: #879. Cancelar e Inativar ficam: não são a mesma coisa (explicado no #879) |
| OP B8 | "Filtrar" no Mapa | Corrigido: #885 |
| OP B1 a B7, B9 | Código morto, rotas sem tela, dicas | B1, B3, B4 e B9: #898. B2, B6, B7 e a rota `respostas` (B5): #974. As outras três rotas do B5 ficam: testes de integração as chamam |
| EQ A1 | Cadastro por foto promete QR com o módulo desligado | Corrigido: #874 |
| EQ M1 | "Vincular QR existente" vazio para quem só cria | Corrigido: #890 |
| EQ M2 | Duas portas para vincular etiqueta, regras diferentes | Corrigido o que divergia (cancelada e corrida): #874 |
| EQ M3 | Imprimir etiqueta pela ficha: o voltar leva a QR Codes | Corrigido: #890 |
| EQ M4 | Mensagem cita botão que não existe | Corrigido: #874 |
| EQ M5 | "Cadastrar condensadora" sem a volta e sem conferir permissão | Corrigido: #889 |
| EQ M6 | Aba "Atendimentos" repetida na edição | Corrigido: #975 |
| EQ M7 | Filtro da lista repete "Conferir cadastro" | Corrigido: #975 (o filtro virou "Falta nº de série, marca ou modelo") |
| EQ M8 | ART encerrada trava | Corrigido: #882 |
| EQ M9 | "Etiqueta" para dois conceitos; "QR Code" e "etiqueta" | Selo e filtro da etiqueta: #879. Grafia "QR Code" na ficha: #978. Placa do fabricante: a regra não define (ver "Pontos para levar ao Edione") |
| EQ M10 a M12 | Nomes do local, apelido, nº de série, nome do PMOC | M10 (Local): #978. M11 e M12: a regra não define (ver "Pontos para levar ao Edione") |
| EQ M13 | "Arts" na trilha | Corrigido: #873 |
| FR 1 | Documento do veículo não abre | Corrigido: #872 |
| FR 2 | Checklist do escritório confia no alerta da tela | Corrigido: #875 (também recusa veículo inativo). Modelo inativo: #976. O caminho do app: ver "Rodada de 17/12 (correções)" |
| FR 3 | Lista de checklists corta em 200 sem paginar | Corrigido: #892 |
| FR 4 | "Frequência" do modelo sem efeito | Decidido em 18/12: usar. #1029 (com SQL aditivo): diário, semanal, quinzenal ou mensal; "Sem checklist", o sino e o app seguem o período. #1044: a semana vai de domingo a sábado, como no Calendário do Field |
| FR 5 | Textos do checklist apontam para lugares errados | Textos "Configurações › Checklists de veículo": #877. O resto: #976 |
| FR 6 | App do técnico só preenche pelo checklist obrigatório | Fica para depois (o Edione vai decidir) |
| FR 7 | Permissão "Veículos › Checklist" sozinha não abre a tela | Corrigido: #893 |
| FR 8 a 16 | Rota sem tela, trilhas, termos, textos repetidos, código morto | FR 14 (sino): #873. Trilhas FR 9 e FR 10: #894. FR 11 e FR 12: #976. FR 8, FR 13, FR 16 e o CRLV do FR 11: #977. FR 15 e o resto que fica: ver "Rodada de 17/12 (correções)" |

Outros textos com caminho de menu velho, achados no caminho (Usuários, ficha do colaborador, app do técnico): #877.

## Operações

### Como foi verificado

- **Mapa de rotas**: todos os `page.tsx` e `app/api/**/route.ts` com os métodos exportados (772 rotas de API, 256 páginas).
- **Fecho de imports**: a partir das páginas das rotas listadas (283 arquivos em components/app/hooks).
- **`fetch()` → API**: cada literal `/api/...` e cada `${base}/...` resolvido contra o mapa de rotas, com o método. Nenhuma chamada para rota inexistente nem método que falte. As 33 suspeitas automáticas eram ternários (`editando ? PUT : POST`) ou URLs montadas; conferi uma a uma.
- **Links** (`href`, `router.push`, `redirect`, `backHref`): cada destino conferido contra as páginas existentes. Nenhum link quebrado.
- **`href="#"`, `onClick` vazio, `disabled` fixo, TODO/"em breve"**: nenhum.
- **Emoji**: busca por faixas Unicode de pictogramas em todos os .ts/.tsx da área. **Nenhum emoji** (só setas "→"/"←" em textos de histórico e atalhos, que não são emoji).
- **Parágrafo longo na tela**: varredura de texto JSX com mais de 170–230 caracteres. **Nenhum parágrafo longo à vista**: as explicações estão no ⓘ (`Dica`). Há só a repetição do item M8.
- **Código morto**: exports sem uso fora de testes; arquivos que nada importa; rotas de API que nenhum cliente chama (app, components, lib, hooks, worker e public, fora `app/api`).

---

### ALTA (quebrado para o usuário)

#### A1. Sino: "Etapas vencendo hoje" abre a lista errada
- **Categoria**: 1 (link com destino errado)
- **Arquivo**: `components/layout/header.tsx:373`
- **O que está errado**: o número vem de `alertas.etapasVencendoHoje` (as que vencem hoje), mas o link é `/ordens/etapas?status=ATIVO`, que lista **todas as etapas ativas**.
- **Evidência**: `app/(dashboard)/ordens/etapas/page.tsx:41` só filtra "vence hoje" com `status === STATUS_VENCE_HOJE` (`"VENCE_HOJE"`, `lib/prazo-helpers.ts:51`). O Painel faz certo: `components/dashboard/blocos.tsx:316` usa `` `/ordens/etapas?status=${STATUS_VENCE_HOJE}` ``.
- **Correção**: em header.tsx:373, trocar `status=ATIVO` por `status=${STATUS_VENCE_HOJE}`.

---

### MÉDIA (confuso ou redundante)

#### M1. Breadcrumb de Cumprimento de prazos diz só "Cumprimento"
- **Categoria**: 8
- **Arquivo**: `components/layout/header.tsx:41-146` (mapa `ROTULOS_ROTA`)
- **O que está errado**: não existe chave `cumprimento`, então a trilha de `/ordens/cumprimento` mostra "Ordens de serviço › Cumprimento". O menu (`sidebar.tsx:92`), o `metadata.title` (`ordens/cumprimento/page.tsx:15`) e o título (`components/prazos/cumprimento-client.tsx:114`) dizem "Cumprimento de prazos".
- **Evidência**: grep de `cumprimento` em header.tsx sem resultado. O `gerarBreadcrumb` (header.tsx:157-160) usa `seg.charAt(0).toUpperCase()` quando falta a chave.
- **Correção**: adicionar `cumprimento: "Cumprimento de prazos"` em ROTULOS_ROTA.

#### M2. "Conferir materiais" e o filtro rápido "OS a conferir": duas telas para a mesma fila
- **Categoria**: 4
- **Arquivos**: `app/(dashboard)/ordens/conferir-materiais/page.tsx` (menu "Conferir materiais") e `components/ordens/ordens-lista-client.tsx:381` (contador "OS a conferir", `?conferencia=materiais`)
- **Evidência**: as duas leem a mesma fila de `lib/materiais/conferencia-server.ts` (`filaConferencia`/`ondeDaFila` na página, via `/api/materiais/conferencia`; `osPendentesConferencia`/`whereOrdensDaLista` na lista, `lib/os/lista-server.ts:86`). O item do sino/Pendências (`lib/alertas/pendencias.ts:231`, `URL_MATERIAIS_A_CONFERIR`) manda para a lista filtrada, não para a tela do menu. A mesma lista ainda tem um terceiro contador parecido, "Material de campo a conferir" (`ordens-lista-client.tsx:383`, `?material=conferir`).
- **Correção**: escolher um destino para a fila. O mais simples: o sino e o contador apontam para `/ordens/conferir-materiais`, ou o item do menu vira a lista filtrada. Deixar claro, no rótulo, a diferença para "Material de campo a conferir".

#### M3. Cabeçalho da OS: "Exportar em PDF" e "Mais opções › Imprimir" abrem o mesmo relatório
- **Categoria**: 4
- **Arquivo**: `components/os/ficha/cabecalho-ficha.tsx:176` (`/ordens/${id}/relatorio`), `:186` (`/ordens/${id}/relatorio?imprimir=1`) e `:191` ("Abrir relatório", `?versao=cliente`)
- **Evidência**: `app/(impressao)/ordens/[id]/relatorio/page.tsx:34` mostra a versão interna nos dois primeiros (o `imprimir=1` só dispara o diálogo de impressão). "Abrir relatório" é a versão do cliente, mas o rótulo não diz isso.
- **Correção**: manter um só entre "Exportar em PDF" e "Imprimir". Renomear "Abrir relatório" para "Ver como o cliente vê" (ou parecido).

#### M4. Listas: o lápis "Editar" só abre a OS; nas Atividades, o clique na linha não faz nada
- **Categoria**: 1 e 4
- **Ordens de serviço**: `components/ordens/ordens-lista-client.tsx:513` (a linha tem `href`), `:519` (o número é link) e `:546` (o lápis "Editar a OS", coluna "Editar" em :509). Os três levam ao mesmo `/ordens/${id}`. O lápis não abre a edição (a gaveta `EditarOs`).
- **Atividades**: `components/atividades/atividades-lista-client.tsx:198` e `:230`: clicar no cartão ou na linha só liga `marcada`, que não tem uso nenhum (não há ação em lote nem detalhe). A única ação é o lápis "Editar" (:156), que abre a OS e também não edita.
- **Correção**: renomear a coluna e o lápis para "Abrir", ou fazer o lápis abrir a gaveta Editar OS. Nas Atividades, o clique na linha pode abrir a OS, como na lista de OS.

#### M5. Pendência técnica: depois de registrada não dá para editar, e não se dispensa pela gaveta
- **Categoria**: 3
- **Arquivos**: `components/ocorrencias/painel-ocorrencias.tsx:154` ("Registrar pendência") e `:476-528` (modal); gaveta em `:282-360`; `app/api/ocorrencias/[id]/route.ts:19-24`
- **Evidência**: o PATCH aceita só `confirmar`, `resolver` e `reabrir`. Não há campo para corrigir tipo, equipamento ou descrição. "Dispensar" só aparece na barra de lote, com caixa marcada (:166). Na gaveta de uma pendência não há "Dispensar".
- **Correção**: incluir `acao: "editar"` (descrição e equipamento) no PATCH e um "Editar" na gaveta. Pôr "Dispensar" na gaveta, reaproveitando `ModalDispensar` com um id.

#### M6. Mapa: "Nova atividade" cria uma OS; o texto do link de configuração está velho
- **Categoria**: 6 e 7
- **`components/mapa/mapa-client.tsx:176`**: o botão "Nova atividade" vai para `/ordens/nova` (:157). Na Linha do tempo, o mesmo botão se chama "Nova OS" (`linha-do-tempo.tsx:242`). Nas Atividades também (`atividades-lista-client.tsx:169`).
- **`mapa-client.tsx:192`**: "Abrir Equipes › App do colaborador" aponta para `/equipes/app-colaborador`, que hoje só redireciona (`app/(dashboard)/equipes/app-colaborador/page.tsx`: "saiu de Equipes (D12)"). O texto manda o usuário a um menu que não existe mais.
- **Correção**: trocar para "Nova OS". Trocar o link por `hrefSecaoConfig("app-colaborador")` e o texto por "Abrir Configurações › App do colaborador".

#### M7. OS "inativada" no lugar de "cancelada" (vocabulário)
- **Categoria**: 6
- **Regra**: `docs/vocabulario.md`: "Inativar … Não use para: OS"; "Cancelar: OS e orçamento". O botão é "Cancelar"/"Reabrir" (`components/os/os-inativar.tsx:40`) e o menu diz "Cancelar a OS" (`cabecalho-ficha.tsx:201`).
- **Onde não segue**:
  - `components/calendario/gaveta-os.tsx:31`: `"OS inativada. Para editar, use “Reabrir” na página da OS."`
  - `app/api/ordens/[id]/route.ts:205`: `"OS inativada: use “Reabrir” para voltar a trabalhar nela."`
  - `lib/projetos/os-server.ts:200`: histórico `"OS inativada (cancelada)"`
- **Correção**: "OS cancelada…" nos três.

#### M8. Lista de OS: a mesma explicação aparece três vezes
- **Categoria**: 5
- **Arquivo**: `components/ordens/ordens-lista-client.tsx`:
  - `:129` `AJUDA` (ⓘ do título)
  - `:97` `AVISO_FILTROS` (fixo no alto da gaveta Filtros)
  - `:401` `dica` da BarraPeriodo
- **Evidência**: os três dizem "pela data agendada ou de execução das atividades e pela data prevista" e que "as canceladas ficam fora".
- **Correção**: deixar só no ⓘ do título (Princípio 7, citado no próprio arquivo, :128) e tirar o `aviso` da gaveta.

#### M9. Termo para quem executa: "Técnico" ou "Colaborador", conforme a tela
- **Categoria**: 6
- **"Colaborador"**:
  - `components/atividades/atividades-lista-client.tsx:121` (filtro), `:224` (coluna)
  - `components/atividades/otimizador-rotas.tsx:52-53`
  - `app/(dashboard)/ordens/nova/page.tsx:569` ("Equipe ou colaboradores") e `:536` (dica "Filtra os colaboradores…")
- **"Técnico"**:
  - `components/calendario/calendario-painel.tsx:153` (placeholder "Técnico") e `:250` ("Todos os técnicos")
  - `components/linha-do-tempo/linha-do-tempo.tsx:262` (filtro) e `:275` (cabeçalho da coluna)
  - `components/mapa/mapa-client.tsx:215` (filtro)
- **Na lista de OS** (`components/ordens/ordens-lista-client.tsx`):
  - `:351`: o filtro "Técnico responsável" filtra `responsavelId`. É o responsável do escritório: a coluna é "Responsável" (:498), e o comentário em :496-497 diz que quem executa está na coluna "Equipe".
  - `:353-356`: o filtro "Atribuição" com a opção "Sem técnico".
- **Correção**: usar "Colaborador" (ou "Quem executa") nos filtros de quem executa. Renomear o filtro de :351 para "Responsável", como a coluna. O vocabulário deixa "Técnico" só como função.

#### M10. "Calendário" no lugar de "Agenda"
- **Categoria**: 6. Regra do vocabulário: "Agenda, no lugar de Calendário".
- **Onde**:
  - `components/atividades/otimizador-rotas.tsx:13`: "…Reagendar é no Calendário ou na OS."
  - `components/dashboard/blocos.tsx:130`: o link do bloco Agenda tem o texto `link="Calendário"` e leva a `/calendario`.
- **Correção**: trocar por "Agenda".

#### M11. "Unidade" ou "local de atendimento" no lugar de "Local"
- **Categoria**: 6. Regra do vocabulário: "Local, no lugar de Endereço, Unidade, Local de atendimento". O grupo "Ordens de serviço" consta como "Feito".
- **Onde**:
  - `components/ordens/ordens-lista-client.tsx:312`: "Nenhum local de atendimento com o estado preenchido."
  - `components/ordens/ordens-lista-client.tsx:315`: placeholder "O nome do local (unidade)"
  - `components/calendario/calendario-painel.tsx:293`: "… não tem unidade cadastrada."
  - `components/calendario/calendario-painel.tsx:301`: `rotulo="Localização ou unidade"`
  - `components/calendario/calendario-painel.tsx:305`: placeholder "Localização / unidade"
- **Correção**: "Local" ("Nenhum local com o estado preenchido", "O nome do local", "… não tem local cadastrado", "Local").

#### M12. Duas telas de "Nova OS" com campos e nomes diferentes
- **Categoria**: 4 e 6
- **Arquivos**: `components/calendario/calendario-grid.tsx:839-916` (modal "Nova OS" da Agenda) e `app/(dashboard)/ordens/nova/page.tsx` ("Nova ordem de serviço", aberta pela lista, Atividades, Linha do tempo e Mapa).
- **Evidência**:
  - O modal não tem Local, Contrato, Prazo nem Equipamentos. O POST (:815-821) manda só cliente, descrição, prioridade, previsão e execução.
  - O mesmo campo tem nomes diferentes: "Quem executa" no modal, "Equipe ou colaboradores" na página. "Descrição rápida" no modal, "Descreva o serviço ou problema" na página.
- **Correção**: pelo menos incluir o Local no modal e alinhar os rótulos. Ou fazer o "+ no dia" abrir `/ordens/nova?agendarPara=…`, como já fazem a Linha do tempo e o Mapa.

#### M13. A conversa da OS se chama "Comentários" dentro da OS e "Conversas" no menu
- **Categoria**: 6
- **Arquivo**: `lib/os/abas.ts:41` (`comentarios: "Comentários"`) e `:48` (`"Com o técnico"`). O menu e a tela usam "Conversas" (`app/(dashboard)/conversas/page.tsx:9`, `components/chat/conversas-escritorio.tsx:190`). É o mesmo chat interno por OS.
- **Correção**: renomear a aba para "Conversa" e "Com o técnico" para "Com o colaborador" (vocabulário: "Técnico" só como função).

#### M14. Obra: "Cancelar obra" e "Inativar obra" no mesmo menu; selo no masculino
- **Categoria**: 4 e 6
- **Arquivos**:
  - `components/projetos/projeto-tela.tsx:146-149`: a transição `CANCELADO` aparece como "Cancelar obra" (`lib/projetos/regras.ts:74`).
  - `components/projetos/projeto-tela.tsx:154`: "Inativar obra", logo abaixo e também como ação de perigo.
  - `components/projetos/projeto-tela.tsx:124` e `app/(dashboard)/projetos/page.tsx:193`: selo "Inativo" para "a obra", que o `InativarRegistro` trata no feminino (`entidade="obra" feminino`).
- **Correção**: explicar a diferença no rótulo ou na confirmação (cancelar = situação; inativar = tirar das listas), ou deixar só um dos dois. Trocar o selo para "Inativa".

---

### BAIXA (limpeza)

#### B1. Nova OS: o modo "Aceitar solicitação" não é alcançável
- **Categoria**: 7 (código morto)
- **Arquivo**: `app/(dashboard)/ordens/nova/page.tsx`:
  - `:75-78`: estado `solicitacao`
  - `:127-146`: leitura de `?solicitacao=`
  - `:234-265`: `aceitarSolicitacao` e o POST `/api/solicitacoes/[id]/aceitar`
  - trechos de tela condicionados a `solicitacao`: `:309-323`, `:335-336`, `:411-414`, `:446-475`, `:590-591`
- **Evidência**: nenhum arquivo monta `ordens/nova?solicitacao=` (grep de `solicitacao=` em components, app, lib e worker). O aceite foi para a gaveta da Agenda (`components/calendario/aceitar-na-gaveta.tsx:94`, mesma API). Os comentários em :75-76 ("vindo da gaveta de Solicitações do calendário") estão desatualizados.
- **Correção**: remover o modo solicitação da página.

#### B2. Componente inteiro sem uso: `components/os/central/cabecalho-os.tsx` (≈20 KB)
- **Categoria**: 7
- **Evidência**: é o único arquivo das pastas da área que nada importa fora de `tests/`. Só `tests/unit/padronizacao-leva5-ui.test.ts`, `os-central-ui.test.ts` e `sla-responsabilidade.test.ts` usam. Foi trocado por `components/os/ficha/cabecalho-ficha.tsx`. O comentário de `components/os/ficha/status-manual.tsx:14` ainda aponta para ele.
- **Correção**: remover o arquivo e ajustar ou retirar esses testes.

#### B3. Exports usados só em testes, ou em lugar nenhum
- **Categoria**: 7
- `components/os/os-aceite.tsx:171` `OsAceite`: só nos testes `os-aceite-ui` e `os-aceite-avaliacao-ui`. A tela usa `AceiteNaOs`/`useAceiteOs`.
- `components/os/os-separacao.tsx:293` `resumoDaLista`: sem uso nenhum, nem no próprio arquivo nem em testes.
- `components/chat/use-novidades.ts:17` `avisarNovidades`: só nos testes.
- **Correção**: remover, ou mover para os testes o que eles precisam.

#### B4. Lista de OS: sete constantes `DICA_*` importadas e não usadas
- **Categoria**: 7. Os contadores rápidos perderam o `title`.
- **Arquivo**: `components/ordens/ordens-lista-client.tsx:4,17,18,19,20,41`: `DICA_SEM_AGENDAMENTO`, `DICA_FILTRO_MATERIAL`, `DICA_FILTRO_ORCAMENTO`, `DICA_MATERIAIS_A_CONFERIR`, `DICA_OS_A_FATURAR`, `DICA_FILTRO_AGUARDANDO`, `DICA_FILTRO_CONFERIR`.
- **Evidência**: cada nome aparece uma vez só no arquivo (no import). `Contador` aceita `dica` (`components/listagem/filtros-lista.tsx:103-105`, vira `title`). Os contadores em :387-393 não passam `dica`. Em Orçamentos e Medições essas dicas são passadas.
- **Correção**: incluir `dica` em cada item de `rapidos` (:372-385) e passá-la no map de :389, ou tirar os imports.

#### B5. Rotas de API que nenhuma tela ou app chama (só testes)
- **Categoria**: 7
- `app/api/ocorrencias/reclamacao-tecnico/route.ts` (POST): o comentário diz "Para o app chamar", mas nada chama. Só `tests/unit/a34-ocorrencias-pg.test.ts`.
- `app/api/ordens/[id]/atividades/[atividadeId]/respostas/route.ts` (POST): legado (o próprio teste o chama de `respostasLegado`, `tests/unit/leva1-historico.test.ts:113`). A execução usa `…/execucao/equipamentos/[equipamentoId]/formulario`.
- `app/api/ordens/[id]/comentarios/route.ts` (GET/POST): a tela usa `/api/conversas/[osId]` (`components/chat/conversa-escritorio.tsx:71`). Só `tests/unit/app-campo-leva2-pg.test.ts`.
- `app/api/projetos/[id]/recebimento/route.ts` (PUT): a aba Financeiro da obra usa `/api/projetos/[id]/plano-recebimento` (`components/projetos/projeto-financeiro.tsx:47`).
- **Correção**: remover, ou ligar `reclamacao-tecnico` ao app, se ainda for o plano.

#### B6. Pendências técnicas: a volta leva ao Painel
- **Categoria**: 1 e 8
- **Arquivo**: `app/(dashboard)/ocorrencias/page.tsx:28`: `<Link href="/dashboard">← Início</Link>`. Nenhuma outra tela de Operações tem esse link. A trilha já mostra o caminho, e o "Início" leva para fora do grupo Operações.
- **Correção**: remover o link.

#### B7. Dica que só repete o óbvio
- **Categoria**: 5
- `components/ocorrencias/painel-ocorrencias.tsx:511`: `dica="Opcional."` num campo de select que já tem a opção "Sem equipamento".
- **Correção**: remover a dica.

#### B8. "Filtrar" no Mapa, "Filtros" na Linha do tempo e na lista de OS
- **Categoria**: 6
- `components/mapa/mapa-client.tsx:170` ("Filtrar"), `components/linha-do-tempo/linha-do-tempo.tsx:235` ("Filtros"), `ordens-lista-client.tsx:421` (`rotulo="Filtros"`).
- **Correção**: usar "Filtros".

#### B9. Export que não precisa ser export
- **Categoria**: 7
- `components/ordens/ordens-lista-client.tsx:136` `TITULO_PRAZO_HERDADO` e `components/atividades/atividades-lista-client.tsx:28` `ROTA_ATIVIDADES`: exportados, mas só usados no próprio arquivo.
- **Correção**: tirar o `export`.

---

### Verificado e sem problema (para não refazer)

- **Títulos**: `metadata.title` e h1 de Ordens de serviço, Atividades, Conversas, Agenda, Linha do tempo, Obras, Conferir materiais, Pendências técnicas e Mapa batem com o menu.
- **Breadcrumb**: bate com o menu para `ordens`, `atividades`, `calendario`→Agenda, `linha-do-tempo`, `projetos`→Obras, `conferir-materiais`, `ocorrencias`→Pendências técnicas. `conversas` e `mapa` usam o nome capitalizado, que coincide com o menu. A exceção é Cumprimento (M1).
- **Páginas fora do menu, mas alcançáveis**:
  - `/ordens/etapas`: pelo sino e pelo Painel.
  - `/ordens/[id]/atividades/[atividadeId]/executar`: por `os-atividades.tsx:383` e `formularios-aba.tsx:93`.
  - `/prazos`: redireciona de propósito.
- **CRUD com editar e excluir/inativar na tela**:
  - OS
  - atividades da OS
  - etapas com prazo da OS (`os-prazos.tsx`)
  - obra (gaveta + `InativarRegistro`)
  - etapas da obra
  - modelos de obra
  - composições
  - aditivos
  - medições da obra
  - documentos da obra
  - pendências da entrega
  - vínculos de OS da obra
- **Rotas interceptadas `@camada`**: as páginas fixas (`nova`, `etapas`, `cumprimento`, `conferir-materiais`) estão em `PAGINAS_FIXAS_ORDENS` (`lib/os/painel.ts:30`). Um id desconhecido cai na página da OS (notFound).
- **Termo "Obra"**: consistente na área. "Projeto" aparece só como tipo de documento (`lib/projetos/regras.ts:123`), que é outro conceito.
- **Emoji e parágrafos longos na tela**: nenhum.

## Equipamentos

Severidade: **alta** = quebrado para o usuário · **média** = confuso ou redundante · **baixa** = limpeza.

Verificado e **sem problema**: toda chamada fetch() nestas telas aponta para uma rota que existe e usa um método que a rota exporta. Nenhum href="#", nenhum onClick vazio nem TODO em botão. Todos os destinos de Link (/equipamentos/novo, /novo/foto, /conferir, /[id], /[id]/editar, /qrcodes, /qrcodes/imprimir, /pmoc, /pmoc/novo, /pmoc/[id], /arts, /ordens/nova, /equipes/app-colaborador, /api/importacao/[entidade]/exportar) têm page.tsx ou route.ts. Não há emoji nos textos de interface.

---

### ALTA

#### A1. Cadastro pela foto promete QR Code mesmo com o módulo QR Codes desligado
- Categoria: 1 (botão que não faz o que diz)
- Arquivos: components/equipamentos/cadastro-por-foto.tsx:573, 583-589; app/api/equipamentos/route.ts:134
- O que está errado: o botão final diz "Salvar e gerar QR Code". A tela de pronto mostra "Ver e imprimir a etiqueta" (link para urlQrDoEquipamento → `/equipamentos/<id>?qr=1`). O componente não confere `useModulos().tem("qrcodes")` (grep: nenhuma ocorrência no arquivo). Com o módulo desligado, a API pula a geração em silêncio (`temModulo(...)`, linha 134) e não devolve `avisoQr`. A tela então mostra o texto padrão "Gere pela ficha do equipamento (botão “QR Code”)", mas a ficha esconde esse botão sem o módulo (`mostraQr = temQr && ...`, equipamento-perfil.tsx:124). O link "Ver e imprimir a etiqueta" abre uma ficha sem QR.
- Correção mínima: em cadastro-por-foto, ler `useModulos().tem("qrcodes")`. Sem o módulo, o botão vira "Salvar", o envio vai sem `gerarQrCode` e a tela de pronto esconde a linha do QR e o link "Ver e imprimir a etiqueta".

---

### MÉDIA

#### M1. "Vincular QR existente" na ficha fica sempre vazio para quem só tem Equipamentos › Criar
- Categoria: 2 (fetch recusado pela permissão da rota)
- Arquivos: components/forms/equipamento-qr-section.tsx:61-67; app/api/qrcodes/route.ts:13; components/equipamentos/equipamento-perfil.tsx:118, 122
- O que está errado: a ficha mostra o seletor e o botão "Vincular" sempre que `podeVincular = temQr && (editar || criar)`. O seletor é carregado por `GET /api/qrcodes?vinculado=false`, que só aceita `qrcodes.visualizar` ou `equipamentos.editar`. Para quem só pode criar, a rota devolve 403 `{erro}`. Aí `lista.map` quebra, o `.catch(() => {})` engole o erro e o seletor fica vazio para sempre. Já a gravação (POST /api/equipamentos/[id]/qrcode) aceita "criar".
- Correção mínima: aceitar `["equipamentos","criar"]` no GET de /api/qrcodes, ou esconder o seletor quando a resposta não for OK.

#### M2. Duas portas para vincular e desvincular etiqueta, com regras e permissões diferentes
- Categoria: 4 (redundância com comportamento diferente)
- Arquivos: app/api/equipamentos/[id]/qrcode/route.ts:24, 43-48, 58-65 (ficha) vs app/api/qrcodes/[id]/route.ts:52, 70 + lib/qrcodes/regras.ts:82-99 (tela QR Codes)
- O que está errado: na ficha, vincular e desvincular exigem `equipamentos.editar/criar` e gravam direto com `prisma.qrcode.update`. Na tela /qrcodes, a mesma ação exige `qrcodes.gerenciar` e passa por `vincularQrcode`, que recusa etiqueta cancelada (`canceladoEm`). O POST da ficha só confere `qr.equipamentoId`. Como a etiqueta cancelada perde o equipamento, ela pode voltar a ser vinculada por essa rota (com uma lista desatualizada no seletor ou com uma chamada direta à API).
- Correção mínima: no POST e no DELETE de /api/equipamentos/[id]/qrcode, chamar `vincularQrcode(...)` em vez de `prisma.qrcode.update`. Assim valem as mesmas regras, com o cancelamento incluído.

#### M3. Imprimir etiqueta a partir da ficha abre outra aba cujo "voltar" leva a /qrcodes
- Categoria: 4 (mesma tela, comportamentos diferentes)
- Arquivos: components/forms/equipamento-qr-section.tsx:145 (`target="_blank"`); app/(dashboard)/qrcodes/qrcodes-client.tsx:173, 274 (mesma aba); app/(dashboard)/qrcodes/imprimir/imprimir-client.tsx:47 e imprimir/page.tsx:56 (voltar fixo para "/qrcodes")
- O que está errado: a mesma página de impressão abre na mesma aba a partir de /qrcodes e em aba nova a partir da ficha. Nos dois casos a seta "Voltar para QR Codes" leva à lista de etiquetas, nunca ao equipamento de origem. Quem não tem permissão de ver /qrcodes cai num bloqueio.
- Correção mínima: abrir na mesma aba nos dois casos e passar a origem (`&de=/equipamentos/<id>`) para a seta voltar ao lugar de onde a pessoa veio.

#### M4. Mensagem de erro manda clicar num botão que não existe
- Categoria: 1 e 6
- Arquivo: app/api/equipamentos/route.ts:141 — `avisoQr: '... Gere pela ficha do equipamento (botão "Gerar QR").'`
- O que está errado: o botão da ficha se chama "QR Code" (components/equipamentos/qr-botao.tsx:28) e a ação dentro dele "Gerar QR Code" (equipamento-qr-section.tsx:166). O texto padrão do cliente (cadastro-por-foto.tsx:585) já usa “QR Code”, então as duas mensagens se contradizem.
- Correção mínima: trocar por `(botão "QR Code")`.

#### M5. "Cadastrar condensadora" perde a volta e aparece para quem não pode criar
- Categoria: 1
- Arquivos: components/equipamentos/unidade-externa-ligacao.tsx:96; app/(dashboard)/equipamentos/novo/page.tsx:18
- O que está errado: o link `/equipamentos/novo?unidadeId=...` não leva `de=`. Ao salvar, o formulário vai para `/equipamentos` (equipamento-form.tsx:142) e não volta à ficha em que a pessoa estava ligando a unidade externa. O link é mostrado só com `podeEditar`. Para quem tem Editar sem Criar, a página faz um redirect silencioso para a lista. O mesmo problema de permissão existe em "Cadastrar equipamento" no PMOC (components/pmoc/pmoc-editor.tsx:791, que pelo menos tem `de=`).
- Correção mínima: acrescentar `&de=/equipamentos/<id>` e só mostrar o link com `pode("equipamentos","criar")`.

#### M6. A aba "Atendimentos" da edição repete a aba "Atendimento" da ficha
- Categoria: 4
- Arquivos: components/forms/equipamento-form.tsx:401, 807-821; app/(dashboard)/equipamentos/[id]/editar/page.tsx:38-47; components/equipamentos/equipamento-perfil.tsx:167, 405
- O que está errado: a edição carrega até 30 OS (consulta extra) e mostra uma tabela que já está na ficha. A própria aba diz "Ver linha do tempo completa na ficha". Além disso, `?aba=historico` significa coisas diferentes nas duas telas: na ficha é o histórico do cadastro (resolverAba, perfil:168), na edição é a lista de OS (form:401).
- Correção mínima: tirar a aba "historico" da edição e a consulta `ordensServico` de editar/page.tsx. O link "Ver atendimentos" já existe na ficha.

#### M7. O filtro "Dados da etiqueta a confirmar" da lista se sobrepõe a "Conferir cadastro"
- Categoria: 4
- Arquivos: app/(dashboard)/equipamentos/equipamentos-lista-client.tsx:225, 285-292; lib/equipamento-listagem.ts:87-93; app/(dashboard)/equipamentos/conferir/page.tsx (aba "Alterados em campo")
- O que está errado: o filtro da lista inclui `alteracoesCampo: { some: { situacao: "PENDENTE", campo in CAMPOS_ETIQUETA } }`, ou seja, as mesmas alterações pendentes que /equipamentos/conferir lista e permite decidir. São duas entradas para o mesmo trabalho, com nomes diferentes ("a confirmar" vs "a conferir"). Na lista não dá para decidir nada.
- Correção mínima: tirar do filtro a parte `alteracoesCampo` (fica só "falta série/marca/modelo") ou renomear e ligar o filtro a Conferir cadastro.

#### M8. ART encerrada não pode ser reaberta, editada nem excluída
- Categoria: 3
- Arquivos: components/arts/gaveta-art.tsx:128 (Editar some com `art.encerrada`), 232-237 (Excluir e Encerrar somem); app/api/arts/[id]/route.ts:29 (só existe `acao=encerrar`)
- O que está errado: depois de "Encerrar ART" (um clique com confirmação), nenhuma ação volta a aparecer. Nem uma ART encerrada por engano e não usada pode ser excluída.
- Correção mínima: deixar "Excluir" para a ART encerrada (a rota já recusa a que está em uso) ou acrescentar `acao=reabrir`.

#### M9. A mesma palavra "etiqueta" para dois conceitos, e "QR Code" e "etiqueta" misturados na mesma tela
- Categoria: 6
- "Etiqueta" = placa do fabricante: equipamentos-lista-client.tsx:135 "Por foto da etiqueta"; :225 "Dados da etiqueta a confirmar"; conferir-cadastro-client.tsx:246 "Lido da etiqueta"; equipamento-form.tsx:435 "Fotografe a etiqueta"; cadastro-por-foto.tsx:443 "Outras informações da etiqueta"
- "Etiqueta" = QR Code: cadastro-por-foto.tsx:588 "Ver e imprimir a etiqueta" (no mesmo fluxo que começou com "foto da etiqueta"); equipamento-qr-section.tsx:101 "Desvincular a etiqueta", :109 "Etiqueta X desvinculada", :147 "Imprimir etiqueta"
- No mesmo diálogo (equipamento-qr-section.tsx): :78 "QR Code X gerado.", :93 "QR Code X vinculado.", :109 "Etiqueta X desvinculada."
- Em /qrcodes (qrcodes-client.tsx): :216 título "QR Codes", :217 "Pesquisar etiquetas", :219 "Gerar QR Codes", :226 "Nenhum QR Code gerado" vs "Nenhuma etiqueta cancelada", :285 "Etiqueta X vinculada", :364 "Vincular a etiqueta"
- Grafia: equipamento-perfil.tsx:338 "QR code" (c minúsculo); em todos os outros lugares é "QR Code". Lista: "Sem QR"/"Com QR" (:114, :212)
- Correção mínima: na interface, usar "QR Code" para o adesivo do Frivo e "placa/etiqueta do fabricante" para a placa. Corrigir perfil:338 para "QR Code".

#### M10. O mesmo conceito "unidade" aparece com cinco nomes
- Categoria: 6
- equipamento-perfil.tsx:332 "Local"; equipamentos-lista-client.tsx:239/242 "Unidade" / "Todas as unidades"; :319 coluna "Cliente e unidade"; equipamento-form.tsx:498 e :712 "Endereço / Unidade"; cadastro-por-foto.tsx:496 "Endereço / Unidade" e :311/:545 "Local"; pmoc-editor.tsx:481 "Unidade / local"; app/(dashboard)/pmoc/page.tsx:131 "Local"; imprimir-client.tsx:100 "Localização ou unidade"; gaveta-art.tsx:178 "Local"
- Correção mínima: escolher um termo (ex.: "Local") e aplicar nos rótulos dessas linhas.

#### M11. O mesmo campo com nomes diferentes no cadastro e na edição
- Categoria: 6
- equipamento-form.tsx:481 "Apelido" (novo) vs :656 "Nome do equipamento" (edição); :479 "Nº de série" (novo) vs :681 "Número de série" (edição); perfil:335 "Nº de série"
- Abas da ficha (perfil:167) "Atendimento" vs edição (form:401) e indicador (perfil:269) "Atendimentos"
- Correção mínima: usar o mesmo rótulo nos dois modos do formulário.

#### M12. Nome do PMOC
- Categoria: 6
- O botão da lista é "Novo PMOC" (topo-lista-pmoc.tsx:40) e o título da página nova também (pmoc-editor.tsx:335, pmoc/novo/page.tsx:10). O contrato leva à mesma página por "Novo plano de manutenção" (pmoc-do-contrato.tsx:68), e o cabeçalho que aparece é "Novo PMOC". Dentro do editor aparecem "Mais ações do plano" (:379) e "Este PMOC está inativo" (:424). Em planos-da-proposta.tsx:46 o título é "Planos de manutenção".
- Correção mínima: escolher um nome na interface (ex.: "Plano PMOC") e alinhar o botão, o título e os textos do editor.

#### M13. "Arts" no breadcrumb
- Categoria: 8
- Arquivo: components/layout/header.tsx:41-147 (ROTULOS_ROTA não tem "arts")
- O que está errado: o segmento vira "Arts" (capitalização automática, linha 162), mas o menu e o título dizem "ARTs" (arts/page.tsx:10, arts-tela.tsx:107).
- Correção mínima: acrescentar `arts: "ARTs"` em ROTULOS_ROTA.

---

### BAIXA

#### Títulos e breadcrumb (categoria 8)
- B1. components/layout/header.tsx: falta `conferir`. A trilha mostra "Equipamentos › Conferir", mas o menu e o h1 dizem "Conferir cadastro" (conferir/page.tsx:9; conferir-cadastro-client.tsx:128). Correção: `conferir: "Conferir cadastro"` (a chave é genérica; conferir-materiais tem chave própria).
- B2. /equipamentos/novo/foto: a trilha diz "Equipamentos › Novo › Foto" (header.tsx:95, 138), o h1 "Cadastro pela foto" (cadastro-por-foto.tsx:353; novo/foto/page.tsx:7), o menu Novo "Por foto da etiqueta" (lista:135) e o cartão do cadastro "Preencher com foto" / "Usar fotos" (equipamento-form.tsx:431, 439). Correção: um nome só (ex.: "Cadastro pela foto") no botão, no cartão e na trilha.
- B3. /qrcodes/imprimir: a trilha diz "QR Codes › Imprimir" (header.tsx:136) e o h1/título "Imprimir etiquetas" (imprimir/page.tsx:9; imprimir-client.tsx:51).
- B4. /equipamentos: título e h1 "Equipamentos" (page.tsx:16; equipamentos-lista-client.tsx:128). O item de menu é "Todos os equipamentos". (Correção na página, se o objetivo for igualar; sidebar não alterada.)
- B5. /equipamentos/[id] e /pmoc/[id]: a trilha mostra "Detalhes" porque nenhuma das duas usa NomeNaTrilha (só orçamento, OS, contrato e cliente usam — grep). Correção: colocar `<NomeNaTrilha>` com o nome do equipamento e do plano.
- B6. O menu "Conferir cadastro" exige `equipamentos.editar` (sidebar.tsx:104, não alterar), mas a página aceita `visualizar` (conferir/page.tsx:23) e a faixa da ficha leva até lá qualquer pessoa que veja o equipamento (perfil:286-291). Quem só visualiza chega pela ficha, mas não pelo menu.

#### Redundância e textos (categorias 4 e 5)
- B7. "Mais ações › QR Codes" na lista de equipamentos (equipamentos-lista-client.tsx:122) repete o item "QR Codes" do menu lateral, no mesmo grupo.
- B8. Textos de ajuda (Dica) longos demais: laudos-qualidade-ar.tsx:166 (331 caracteres), pmoc-editor.tsx:511 (278), planos-da-proposta.tsx:47 (264), qrcodes-client.tsx:37 (251), app/(dashboard)/pmoc/page.tsx:28 (234), pmoc-editor.tsx:582 (241). Correção: reduzir a uma frase.
- B9. Texto que conta o histórico do desenvolvimento: pmoc-editor.tsx:581, hint "Vazio: as OS nascem sem técnico, **como antes**." Correção: tirar "como antes".
- B10. Etiqueta de filtro com o texto "um só": conferir-cadastro-client.tsx:118 (`Equipamento: ... ?? "um só"`, aparece quando o equipamento filtrado não tem mais pendências) e arts-tela.tsx:89 (`Cliente: ... ?? "um só"`).
- B11. arts-tela.tsx:116: quando a busca ou os filtros não acham nada, aparece "Nenhuma ART por aqui. Cadastre a ART do cliente...", como se não houvesse nenhuma ART.
- B12. conferir-cadastro-client.tsx:220: o link "{g.total} equipamentos" abre `/equipamentos?q=<modelo>`. A busca ignora a marca e procura também em nome, série etc., então a lista pode mostrar mais ou menos itens que o número do link (que conta ativos com mesma marca e modelo).
- B13. cadastro-por-foto.tsx:351: a seta "Voltar ao cadastro manual" sempre leva a /equipamentos/novo, mesmo quando a pessoa entrou pela opção "Por foto da etiqueta" da lista.
- B14. Status da etiqueta mistura masculino e feminino: qrcodes-client.tsx:156 "Ativo" / "Inativo" / "Cancelada"; lib/qrcodes/lista.ts:57-59 "Ativos" / "Inativos" / "Canceladas". Correção: "Ativa / Inativa / Cancelada".

#### Código morto (categoria 7, confirmado com grep em app/components/lib/hooks/worker)
- B15. components/pmoc/pmoc-config-botao.tsx:18 `PmocConfigBotao`: só usado em tests/unit/pmoc-etapa3-ui.test.ts. A lista usa `PmocConfigModal`.
- B16. components/pmoc/pmoc-do-contrato.tsx:10 `PlanosDoContrato`: só usado em tests/unit/pmoc-b1.test.ts.
- B17. components/pmoc/pmoc-envio.tsx:18 `PmocBaixarDocumento`: nenhum uso (o editor usa ItemMenu "Baixar documento", pmoc-editor.tsx:384).
- B18. lib/qrcode-server.ts:6 `codigoQr`: nenhum uso.
- B19. components/forms/equipamento-qr-section.tsx:30 tem comentário velho ("Usado na aba QR Code da edição", aba removida). A saída com moldura (`semMoldura=false` → FormSection, linha 182) só é usada em teste; o único chamador (qr-botao.tsx:31) passa `semMoldura`.
- B20. Imports sem uso: `Printer` (components/equipamentos/equipamento-perfil.tsx:19) e `AlertTriangle` (components/pmoc/pmoc-editor.tsx:10).
- B21. Ramos que nunca rodam: equipamento-form.tsx:612 (`isEditing ? ... : "Novo equipamento"`), :622 (`isEditing ? "Salvar" : "Cadastrar"`) e :808 (`&& isEditing`). Esse JSX só roda com `isEditing` verdadeiro, porque o `if (!isEditing) return` está na linha 406.
- B22. Rotas GET que nenhuma tela chama (a página carrega os dados no servidor): app/api/equipamentos/alteracoes-campo/route.ts (GET) e app/api/equipamentos/mesmo-modelo/route.ts (GET; só o POST é usado, conferir-cadastro-client.tsx:92). Aparecem só em testes.
- B23. equipamentos-lista-client.tsx:74-75: dois comentários JSDoc seguidos para a mesma função. O primeiro ("Unidade · Setor · Ambiente") está desatualizado.

#### Criar sem editar ou inativar (categoria 3): verificado, sem problema
Equipamento: editar (PUT), inativar (DELETE soft) e reativar (PATCH). Plano PMOC: editar, inativar e reativar (InativarRegistro). Cronograma, ocorrências e laudos: CRUD completo. Lote de QR: não tem exclusão de propósito; inativar, reativar e cancelar ficam nas ações em massa (lib/acoes-massa/acoes.ts:171-185). Fotos: dá para trocar na edição (GaleriaImagens). Anexos da ficha: só leitura de propósito (vêm das OS). A única lacuna real é a ART encerrada (M8).

## Frota

### Verificado SEM defeito (para não repetir a checagem)
- **Multiempresa**: todas as rotas da área filtram por `empresaId` antes de ler/gravar por id (veículo, foto, impacto,
  manutenções POST/PUT/DELETE, pedido-fotos, checklists GET/PUT/DELETE/PATCH, checklist-templates GET/PUT/DELETE/impacto,
  checklist-diario, configuracoes/veiculos). `update({ where: { id } })` só ocorre depois de um `findFirst({ id, empresaId })`.
  Itens de modelo: `planejarFilhos` recusa id que não é do modelo. Nenhuma falha de isolamento encontrada.
- **Permissão**: toda rota tem `exigirPermissao`/`exigirAlgumaPermissao` (ou `pode()` manual em `/api/tecnico/checklist-diario`).
- **Link para /veiculos/[id]**: nenhum. Lista, cartões, celular, busca (`lib/listas/sugestoes.ts:84`) e sino
  (`lib/alertas/destinos-sino.ts`) usam `/veiculos/<id>/editar`. A trilha trata o segmento do id como texto sem link.
- **fetch → rota/método**: todos os pares existem (veículos PUT/DELETE/PATCH/impacto; checklist-templates PUT/DELETE/impacto
  — o Reativar usa `reativarCom={{metodo:"PUT"}}` e o PUT aceita `{ativo:true}`; checklists GET/PUT/DELETE/PATCH; manutenções
  POST/PUT/DELETE; pedido-fotos GET/POST/DELETE; ocr POST; responsavel-como-padrao POST; checklist-diario GET; config PUT).
- **Emoji**: nenhum nas strings de UI da área.
- **Técnico**: o app tem o checklist de veículo como "porteiro" (`/api/tecnico/checklist-diario` → `ChecklistPreenchido`),
  e o gestor vê o resultado em /veiculos/checklist (abas Preenchidos e Diário), na aba Checklists da ficha e no sino.

---

### ALTA

#### 1. Documento do veículo anexado não pode ser aberto nem baixado
- Categoria: 3 (registro criado sem como consultar) / botão faltando
- Arquivo: `components/forms/veiculo-form.tsx:296-299`
- O que está errado: a pessoa anexa o arquivo (CRLV, apólice, IPVA) e a tela só mostra o texto "Arquivo anexado" e o botão
  "Trocar arquivo". Não há link para ver/baixar o arquivo, nem na ficha (editar) nem para quem só consulta. Também não há
  rota que sirva o arquivo (`grep arquivoUrl app/api` só acha a gravação em `api/veiculos/route.ts` e `[id]/route.ts`).
- Evidência: `{doc.arquivoUrl && <span className="text-xs text-success-600">Arquivo anexado</span>}` é o único uso de leitura.
- Correção mínima: link "Abrir" no item (rota `GET /api/veiculos/[id]/documentos/[n]` com `exigirPermissao("veiculos","visualizar")`
  + filtro por empresa, servindo como `respostaFoto`/download), visível também em modo somente leitura (fora do `fieldset disabled`).

### MÉDIA

#### 2. POST /api/checklists confia no alerta calculado no navegador e não confere os obrigatórios
- Categoria: integridade de dados
- Arquivo: `app/api/checklists/route.ts:63-79` (e `lib/validations.ts:571`, `alerta: z.boolean()`)
- O que está errado: `temAlerta = itens.some((i) => i.alerta)` usa o `alerta` enviado pelo cliente; o status
  "Com alertas"/"Concluído" e o sino dependem disso. Os obrigatórios também não são conferidos no servidor. O PUT da mesma
  área (`[id]/route.ts:172-184`) e o app do técnico (`lib/checklist-diario/servidor.ts:162-170`) recalculam com
  `itemGeraAlerta`/`primeiroObrigatorioFaltando`. Também não recusa veículo INATIVO nem modelo inativo.
- Correção mínima: carregar os itens do modelo, recalcular `alerta` com `itemGeraAlerta` e chamar `primeiroObrigatorioFaltando`
  (como no PUT); recusar `veiculo.status === "INATIVO"`.

#### 3. Lista "Preenchidos" (e a aba Checklists da ficha) corta em 200 sem aviso nem paginação
- Categoria: dado some da tela
- Arquivo: `app/api/checklists/route.ts:30` (`take: 200`); filtro/busca no cliente em `components/veiculos/checklists-preenchidos.tsx:116`
- O que está errado: com 10 veículos e checklist diário, em ~20 dias os mais antigos deixam de aparecer; a busca e
  "Só com alertas" só olham os 200 carregados, e o contador mostra "200 checklists" como se fosse o total.
- Correção mínima: paginação no servidor (ou período de/até como no Diário) e busca/alertas como parâmetros da rota.

#### 4. "Frequência" do modelo de checklist é gravada e exibida, mas não tem efeito
- Categoria: campo sem ação
- Arquivo: `components/config/checklist-templates-client.tsx:22,227` (campo e coluna); `lib/validations.ts:546`
- Evidência: `grep frequencia` não acha uso fora do cadastro. "Sem checklist hoje"/"Checklists pendentes" é sempre diário
  (`lib/veiculo-server.ts:39`, `lib/veiculo-listagem.ts:82-85`): um modelo "Mensal" gera pendência todo dia.
- Correção mínima: ou usar a frequência no cálculo de pendência, ou tirar o campo/coluna da tela.

#### 5. Navegação do checklist: menu, títulos e instruções apontam para lugares errados
- Categoria: 4 (redundância/confusão) + 6 (termos)
- Arquivos/linhas:
  - Menu "Frota › Checklists" (`sidebar.tsx:151`) abre os MODELOS; os checklists preenchidos e o Diário ficam em
    /veiculos/checklist, que não tem item de menu (só o ícone da linha, a ficha, o sino e o KPI do painel).
  - Títulos quase iguais para telas diferentes: "Checklist de veículo" (`veiculos/checklist/page.tsx:8,26`) e
    "Checklists de veículo" (`configuracoes/checklists-veiculo/page.tsx:11,32`); trilha "Veículos › Checklist" (`header.tsx:64`).
  - `components/veiculos/checklist-diario.tsx:101` "Configure em Configurações › Checklists de veículo." e `:104`
    "Ligue em Configurações › Checklists de veículo." — a tela não está em Configurações (`grep checklists-veiculo
    lib/navegacao/configuracoes.ts app/(dashboard)/configuracoes/page.tsx` = nada); está em Frota › Checklists.
  - `components/config/checklist-diario-config.tsx:74` "O histórico fica em Veículos › Checklist › Diário." — caminho que não existe no menu.
- Correção mínima: textos → "Frota › Checklists"; dar nome distinto às telas (ex.: "Modelos de checklist" × "Checklists
  preenchidos") e um link da tela de Checklists para /veiculos/checklist?aba=preenchidos (sem mexer no sidebar).

#### 6. App do técnico só preenche checklist de veículo pelo "porteiro" obrigatório
- Categoria: 1 (rota liberada sem caminho até ela)
- Arquivos: `app/tecnico/page.tsx:56-59`, `components/tecnico/porteiro.tsx:248-256`, `lib/tecnico/modo.ts:47`
- O que está errado: sem "Checklist obrigatório no app" ligado (ou fora dos dias marcados, ou sem veículo padrão), o técnico
  não tem como preencher checklist pelo app. `/veiculos/checklist` está em `LIBERADAS` do modo técnico, mas nada no app leva
  até ela (`grep veiculos/checklist components/tecnico app/tecnico` = nada).
- Correção mínima: atalho "Checklist do veículo" no Meu dia para quem tem `veiculos.checklist`, ou remover a rota de `LIBERADAS`.

#### 7. Permissão "Veículos › Checklist" sozinha não abre a tela de preencher
- Categoria: permissão inconsistente / código inalcançável
- Arquivos: `lib/permissoes.ts:381,425-428` (portão exige `veiculos.visualizar` em /veiculos/*); `components/veiculos/checklist-tela.tsx:23-32,70`
- O que está errado: a tela foi escrita para "quem só preenche" (só `checklist`), mas o middleware manda essa pessoa para
  /sem-permissao. A rota POST aceita só `checklist`. Resultado: o ramo "só formulário" e a mensagem
  "Somente leitura: requer a permissão Veículos › checklist." (linha 70) nunca aparecem.
- Correção mínima: exceção em `moduloDaRota` para `/veiculos/checklist` (a página confere `checklist` ou `visualizar`), ou
  documentar que `checklist` depende de `visualizar` e remover o ramo morto.

### BAIXA

#### 8. Dias de aviso de veículo: rota de configuração sem tela; textos fixos em 30
- Categoria: 7 (rota sem chamador) + 6
- `app/api/configuracoes/veiculos/route.ts` (GET/PUT): nenhum chamador na UI (`grep configuracoes/veiculos` só acha comentários).
  O valor só muda pelo banco; o comentário da rota admite que o campo "é pedido à sessão Configurações".
- `components/forms/veiculo-form.tsx:529` dica "Gera alerta no dashboard 30 dias antes de vencer." — fixo em 30 (a tela já
  recebe `diasAviso`) e o aviso é no sino/pendências.
- Correção: campo em Configurações chamando a rota (ou remover a rota); dica com `${diasAviso}`.

#### 9. Trilha de /configuracoes/checklists-veiculo diz "Configurações ›" (com link) para uma tela do grupo Frota
- `components/layout/header.tsx:66` + `gerarBreadcrumb`: "Configurações › Checklists de veículo"; "Configurações" é link para
  /configuracoes, que não lista esta tela e barra quem só tem Veículos. Botão Voltar da página vai para /veiculos (`page.tsx:32`).
- Correção: tratar o caminho na trilha como "Frota › Checklists" (ou "Veículos › Checklists"), sem link para /configuracoes.

#### 10. Trilha da ficha mostra "Veículos › Detalhes › Editar"
- `app/(dashboard)/veiculos/[id]/editar/page.tsx` não usa `NomeNaTrilha` (usado em cliente, OS, orçamento, contrato); o título é "Veículo ABC1D23".
- Correção: `<NomeNaTrilha id={veiculo.id} nome={veiculo.placa} />`.

#### 11. Termos inconsistentes (strings exatas)
- Checklist preenchido "Excluir" × "Inativos": `checklists-preenchidos.tsx:122` "Excluir este checklist?", `:124` "Excluir",
  `:130` "Checklist excluído. Está na aba Inativos.", `:153` title "Excluir", `:171` "Excluído em", `:202`/`:334` "Excluído em";
  a ação é inativação reversível e o resto da área (veículo, modelo) diz "Inativar". → usar "Inativar"/"Inativado em".
- Nome do módulo de permissão: "Frota › gerenciar" (`checklist-templates-client.tsx:31`, `checklist-diario-config.tsx:167`)
  × "Veículos › gerenciar" (`veiculo-form.tsx:589`) × "Veículos › checklist" (`checklist-tela.tsx:70`); o cadastro de perfis
  chama o módulo "Veículos" (`lib/permissoes.ts:174`). → "Veículos › Gerenciar" em todos.
- Responsável × motorista: `veiculo-form.tsx:395` "Quem dirige. A equipe vem do motorista.", `:397/:517` "Colaborador /
  motorista responsável", `:244` "Equipe do motorista", `:47` "CNH do Motorista" — mas a dica do mesmo campo
  (`lib/veiculos/responsavel-padrao.ts:12-13`) diz que quem usa o veículo no dia é o "veículo padrão" do colaborador, não o responsável.
  → "Quem responde pelo veículo" e "Equipe do responsável".
- `lib/validations.ts:565` "Template é obrigatório" (a tela diz "Modelo de checklist").
- `components/veiculos/crlv-por-foto.tsx:185` "Registrar "CRLV X" na aba Documentos" — em /veiculos/novo não há abas
  (é o bloco "Documentos e revisão", `veiculo-form.tsx:405-419`). → "nos Documentos".

#### 12. Texto em excesso / repetido
- `components/config/checklist-diario-config.tsx:119` (ⓘ) e `:144` (parágrafo): o MESMO texto `DICA_RESPONSAVEL_X_PADRAO` duas vezes na tela.
- `app/(dashboard)/veiculos/checklist/page.tsx:10` "…com detalhe, edição e exclusão conforme a permissão." (texto de sistema, não de usuário).
- `checklist-diario-config.tsx:74` ⓘ de 6 frases. `crlv-por-foto.tsx:217` selo "Recomendado" com ícone Sparkles (tom de propaganda).
- `lib/inativacao-server.ts:216` "ele(s) fica(m) como está(ão)" (texto que nunca aparece, ver item 16).

#### 13. Frota desligada não barra modelos e config do checklist para quem tem Configurações
- `app/api/checklist-templates/route.ts:24`, `[id]/route.ts:71,120`, `app/api/checklist-diario/config/route.ts:22` usam
  `exigirAlgumaPermissao([["configuracoes",…],["veiculos",…]])`; com Frota desligada, a porta "configuracoes" (núcleo) passa.
  O comentário de `config/route.ts:10` diz que "o portão de módulo da rota responde", mas o middleware não aplica
  `moduloDaRotaModular` em API. Só a página é barrada.
- `lib/modulos/catalogo.ts:127` lista `/api/checklist-respostas` (áudio do checklist da OS/equipamento) como rota da Frota e
  não lista `/api/checklist-diario` nem `/api/configuracoes/veiculos`.
- Correção: `exigirModuloNaApi(empresaId, "veiculos")` nessas rotas de escrita; corrigir a lista de rotas do catálogo.

#### 14. Destino do aviso "Checklists pendentes"
- `components/layout/header.tsx:383` e `components/dashboard/blocos.tsx:303` levam a /veiculos/checklist (aba Preencher, sem
  dizer quais veículos estão pendentes). O filtro que mostra exatamente esses veículos existe: `/veiculos?aviso=sem_checklist`.

#### 15. Redundância: duas formas de inativar na mesma ficha
- `veiculos/[id]/editar/page.tsx:88` botão "Inativar" no cabeçalho e `veiculo-form.tsx:485-493` opção "Inativo" no Status
  (com `AvisoInativacaoStatus`). Mesmo efeito, dois fluxos. Correção: tirar "Inativo" do seletor (manter Ativo/Em manutenção).

#### 16. Código morto / sobras (verificado com grep)
- `import { auth }` sem uso: `veiculos/page.tsx:4`, `veiculos/checklist/page.tsx:2`, `veiculos/novo/page.tsx:4`, `veiculos/[id]/editar/page.tsx:4`.
- `veiculo-form.tsx:321-326,449-455` `soEdicao`/`desativada`: o modo abas só roda com `isEditing` (o novo retorna antes, linha 330), então nunca desativa.
- `components/veiculos/selos.tsx:44-46` ramo `status === "nao"` de `ChecklistSelo`: o único uso passa `"COM_ALERTAS"` (`veiculos-lista-client.tsx:218`).
- Status `PENDENTE` de checklist nunca é gravado (POST e app gravam CONCLUIDO/COM_ALERTAS): `lib/inativacao-server.ts:214-216`
  conta sempre 0; `ROTULO_STATUS_CHECKLIST.PENDENTE` (`lib/veiculos/checklist.ts:23`) sem uso real.
- `lib/veiculo-listagem.ts:14` `DIAS_AVISO_VEICULO` é só apelido de `VEICULO_AVISO_DIAS_PADRAO`.
- Tipos de veículo repetidos 3×: `lib/veiculo-listagem.ts:15`, `components/forms/veiculo-form.tsx:38-41`, `components/veiculos/crlv-por-foto.tsx:15` → usar `TIPOS_VEICULO`.
- `anexoUrl` da manutenção: no schema (`lib/validations.ts:517`) e nas rotas (`manutencoes/route.ts:24,32,98`), sem campo na tela e sem validação de conteúdo (diferente dos documentos).
- Rotas sem chamador na UI: `GET /api/veiculos/[id]`, `GET /api/checklist-templates/[id]`, `GET /api/checklist-diario/config`, `GET+PUT /api/configuracoes/veiculos`.
- `components/veiculos/checklist-diario.tsx:150` `onEditar={() => {}} onSalvo={() => {}}` com `podeEditar={false}`: o detalhe aberto pelo Diário não permite corrigir, o mesmo checklist aberto em Preenchidos permite (inconsistência menor).

## No navegador

Telas abertas e clicadas: /ordens, uma OS, /ordens/nova, /ordens/etapas, /atividades, /conversas, /calendario,
/linha-do-tempo, /projetos e uma obra, /ordens/cumprimento, /ordens/conferir-materiais, /ocorrencias, /mapa,
/equipamentos, um equipamento (ficha e edição), /equipamentos/novo, /equipamentos/conferir, /qrcodes, /pmoc e um PMOC,
/arts (com a gaveta), /veiculos, um veículo, /veiculos/novo, /veiculos/checklist e /configuracoes/checklists-veiculo.

- **Nenhum erro de JavaScript na tela** e nenhuma resposta 4xx/5xx ao abrir as telas do menu.
- Os únicos 503 foram "Refazer o resumo" e "Reescrever texto" da OS: a IA não está configurada no ambiente de teste.
  Em produção eles usam a chave da empresa.
- Os cliques "sem efeito" que o robô marcou e foram conferidos um a um: rótulos de campo (só dão foco), a aba que já
  estava aberta, "Copiar" (a área de transferência é bloqueada no robô; a tela mostra "Copiado"), "Abrir calendário"
  e botões de foto ou arquivo (abrem o seletor do sistema, que o robô não vê). Nenhum botão sem ação.
- Os endereços /agenda, /pendencias-tecnicas, /arts/[id] e /veiculos/[id] não existem, e nenhuma tela leva a eles.
  O menu usa /calendario, /ocorrencias, a gaveta /arts?art= e /veiculos/[id]/editar.

## Anotações abertas do Edione (lista de 16/12)

Aqui está a situação de cada anotação da minha parte: itens 1 e 2 de "Hoje" e a seção "Operacional 1". Conferi cada uma na master de 16/12 e, quando a anotação era sobre a tela, também no navegador, com dados de teste locais.

### Hoje (16/12)

| Anotação | Situação |
|---|---|
| 1. /ordens/[id], card "Orçamento a fazer: prazo vencido" desconfigurado | Corrigido no #900. O card fica na coluna da direita da OS, com 384 px. Os botões dividiam a linha com o texto e o espremiam a uma palavra por linha: o card chegava a 1172 px de altura e agora tem 242 px. O texto "Pedido pelo técnico Fernanda Alves no app." também virou "Pedido no app por Fernanda Alves.". |
| 2. Caixa de anotação lenta para abrir | Corrigido no #904. Medi de 35 a 38 s do clique até a caixa; agora são 35 ms. A caixa abre na hora e o print sai em paralelo. O print esperava 30 s por avatares escondidos que nunca carregam; agora espera no máximo 1,5 s. |

### Operacional 1

| Tela | Anotação | Situação |
|---|---|---|
| /ordens | Lista: coluna "Tipo de OS" | Já feito no #488. |
| /ordens | Lista: foto do colaborador ou da equipe no lugar das iniciais | Foto do colaborador: já feito no #488, e aparece quando o colaborador tem foto. Equipe: o cadastro da equipe não tinha foto, só cor. Feito no #959 em 17/12 (ver "Rodada de 17/12"). |
| /ordens | Relatório: foto do técnico ou da equipe | Técnico: já feito no #472, e o bloco "Quem atendeu" mostra a foto de cada um. Equipe: feito no #959 em 17/12. |
| /ordens | Relatório: foto tirada com o celular deitado na orientação certa, na tela e no PDF | Já feito. O app grava a foto já girada (#473, `lib/tecnico/orientacao-foto.ts`). O servidor aplica a orientação do EXIF na foto e na miniatura da tela (`lib/relatorio-os/foto-servir.ts`) e no PDF (#419). Para as fotos antigas, o #546 deixou o plano e o script de correção. Se alguma ainda aparecer deitada, é preciso o número da OS: seria uma foto antiga gravada por outro caminho. |
| /ordens | Sino: a notificação clicada continua como se não tivesse sido clicada (27/11) | Já feito no #510. Clicar marca o aviso como lido e o número cai na hora. O aviso fica apagado na lista até o dia seguinte ou até chegar um novo. |
| /ordens | Tela da OS (OS-4469): profissionalizar, simplificar, clarificar | É o projeto "OS igual ao Field", de outra sessão, com passagem própria em `docs/os-field/passagem.md`. Não mexi. |
| /ordens | Conferir materiais dentro da OS, e não num menu à parte | Feito no #1022 (OP M2, decisão de 18/12): sai o item do menu; a conferência fica na OS. |
| /calendario | A foto do colaborador não aparece em lugar nenhum | Corrigido no #906. Antes a foto aparecia só no balão e na lista do dia; agora aparece também no cartão do mês e da semana. |
| /calendario | Não pode haver OS sem horário | Já feito no #608: agendar pela tela exige horário. Só as visitas geradas pelo PMOC e pela obra continuam "sem horário", e ficam em "A definir horário" no dia. |
| /calendario | Está perdendo muito espaço | Pendente de decisão. Na vista do mês, a grade já ocupa a tela toda em 1366 px. Na semana, os cartões são os mesmos do mês: pequenos e com o nome do cliente cortado, e mais da metade da altura fica vazia. Proposta: na semana, um cartão maior, com o cliente inteiro, o local e a foto. A decisão de 11/12 diz que a Agenda fica como está, então é preciso confirmar com o Edione. |
| /calendario | Conferir se todos os filtros funcionam | Conferido no navegador: Cliente, Tipo de OS, Número da OS, Localização, Técnico, Status e Prioridade filtram e gravam na URL. A opção "Cancelada" saiu do Status no #906, porque a OS cancelada nunca aparece na Agenda. No caminho apareceu um aviso de hidratação no console a cada abertura da Agenda, corrigido no #907. |
| /conversas | Poder arrastar para alargar a coluna, com a fonte um pouco menor | Já feito no #622. Vale no computador, e a largura fica guardada. |
| /conversas | Nome cortado mostra tudo ao passar o mouse | Já feito no #622. |
| /equipamentos | Filtro de parados ou com atenção | Já feito no #612: filtro Situação e os atalhos Parados e Em atenção. |
| /equipamentos | A aba de edição diz "Nenhuma ordem de serviço registrada" com atendimentos | Já feito no #610: a aba passou a contar também as OS das atividades; antes contava só a OS ligada direto ao equipamento. Essa aba repete a ficha (EQ M6, pendente). |
| /equipamentos | QR Code gerado sozinho | Ponto para o Edione (abaixo). Não mexi. |
| /equipamentos | A ART deveria ficar no PMOC e ir automaticamente para os locais | O #849 já faz o PMOC herdar o RT e a ART. O menu aprovado em 16/12 mantém ARTs. Ponto para o Edione (abaixo). |
| /veiculos | Campo "Equipe" só aparece se o motorista tiver equipe, e não é editável | Já feito no #620: o campo "Equipe do motorista" é só leitura e some quando o motorista não tem equipe. |
| /veiculos | Link para o app do responsável pelo veículo inserir as fotos | Já feito no #475: botão "Pedir fotos ao responsável". |
| /veiculos | Seguro em Contas a pagar, com aviso do vencimento | Só desenho, sem construir (proposta abaixo). |

### Pontos para levar ao Edione

1. **Anotações de 07/12 que conflitam com o menu aprovado em 16/12.** Vale o menu de 16/12. Em 17/12 ficou confirmado que ARTs e Conferir materiais ficam como estão:
   - **ARTs**: o Edione quer a ART dentro do PMOC; o #849 já herda o RT e a ART no PMOC;
   - **Conferir cadastro**, em Configurações;
   - **Conferir materiais**, em Relatórios: o Edione acha que a conferência deveria ser feita dentro da OS. Decidido em 18/12: fica dentro da OS, e o item do menu sai (#1022, OP M2).
2. **QR Code gerado sem pedir.** Com o módulo QR Codes ligado, o sistema gera o QR sozinho em três casos:
   - no cadastro em campo pelo técnico, quando ele não leu uma etiqueta (`lib/execucao/cadastro-campo.ts`);
   - no cadastro por foto, cujo botão diz "Salvar e gerar QR Code";
   - na entrega da obra, para cada equipamento cadastrado (`lib/projetos/entrega-server.ts`).

   É a regra escrita em `docs/modulos-da-empresa.md` e `docs/anotacoes-02-12-qrcodes.md`: com o módulo desligado, nenhum dos três gera QR. O formulário de equipamento só gera o QR quando pedido. O QR gerado fica ligado ao equipamento sem etiqueta impressa, e o cadastro não guarda se a etiqueta foi impressa. Por isso o equipamento sai da lista "Sem QR" sem ter etiqueta de verdade. Decidir se os três casos continuam ou se passam a só oferecer o QR.
3. **Foto da equipe**, para a lista de OS e o relatório: feita no #959, com uma coluna nova (SQL no PR).
4. **Agenda:** o #954 faz a grade ocupar a altura da tela sem mudar o cartão. O cartão maior na semana, proposto em 16/12, deixou de ser necessário, a menos que o Edione ainda o queira.
5. **Rodada de 17/12: o que precisa de decisão.** São itens que mudam o que o usuário vê ou a regra, então ficaram sem mudança:
   - **OP M2:** decidido em 18/12, a conferência fica dentro da OS (#1022).
   - **OP M3:** decidido em 18/12, um botão só (#1023). "Abrir relatório" (a versão do cliente) ficou como está.
   - **OP M4 (lápis):** na lista de OS, o lápis "Editar" abre a OS, igual ao clique na linha. Vira "Abrir" ou passa a abrir a gaveta Editar OS? (A linha das Atividades já abre a OS: #973.)
   - **OP M5 (editar):** decidido em 18/12, entra o "Editar" (#1025).
   - **OP M9:** o nome de quem executa nos filtros da Agenda, da Linha do tempo e do Mapa ("Técnico") e na Nova OS / Atividades ("Colaborador"). A regra só diz que "Técnico" fica como função. Qual nome entra em `docs/vocabulario.md`? No mesmo item: o filtro "Técnico responsável" da lista de OS filtra o responsável do escritório (a coluna se chama "Responsável").
   - **OP M12:** decidido em 18/12, fica a Nova OS completa (#1026).
   - **OP M13:** a aba da OS se chama "Comentários" (e "Com o técnico"), o menu chama de "Conversas". Qual nome?
   - **EQ M9 (resto):** "etiqueta" também é a placa do fabricante ("Por foto da etiqueta", "Lido da etiqueta"). A regra reserva Etiqueta para o adesivo do QR. Que nome a placa do fabricante recebe?
   - **EQ M11:** "Apelido" no cadastro e "Nome do equipamento" na edição; "Nº de série" × "Número de série". Qual dos dois?
   - **EQ M12:** "Novo PMOC" na lista × "Novo plano de manutenção" no contrato, que abrem a mesma tela. Qual nome?
   - **FR 4:** decidido em 18/12, a frequência vale (#1029).
   - **FR 6:** com o checklist obrigatório desligado, o colaborador não tem por onde preencher pelo app. Pôr um atalho no app? Em 18/12: fica para depois.
   - **FR 11:** "Quem dirige" no responsável do veículo contradiz a dica do campo (o responsável não é quem dirige no dia; esse é o veículo padrão).
   - **FR 15:** tirar o "Inativo" do seletor de status do veículo, deixando só o botão Inativar? É o mesmo padrão do colaborador e da equipe; se sair, sai dos três.
   - **FR 5 (título):** "Checklist de veículo" (preencher, preenchidos, diário) × "Checklists de veículo" (modelos, em Configurações). Renomear um deles?

### Proposta: seguro do veículo (só desenho, não construído)

**O que já existe (#621).**
- O documento do veículo do tipo Seguro (também IPVA e CRLV) aceita valor e vencimento.
- Com os dois preenchidos, ele gera **uma** conta a pagar.
- O aviso sai em Pendências e no sino, `veiculoAvisoDias` dias antes; o padrão é 30.

**O que falta para cobrir o seguro de verdade:**
- **Parcelas:** hoje um documento gera uma conta só, e o seguro costuma ser pago em parcelas.
- **Dados da apólice:** seguradora, número da apólice, corretor, vigência, valor total e franquia.
- **Aviso da renovação**, ou seja, do fim da vigência, separado do vencimento de cada parcela.

**Desenho**
- **Modelo novo `VeiculoSeguro`**, com SQL aditivo e idempotente. Campos:
  - `empresaId`, `veiculoId`;
  - seguradora (opcional, do cadastro de fornecedores), apólice, corretor;
  - início e fim da vigência;
  - valor total, franquia, número de parcelas e primeiro vencimento;
  - `documentoId`, para a apólice em PDF, que continua no documento do tipo Seguro;
  - `ativo`.
- **Ao salvar:** gera uma conta a pagar por parcela, pela numeração do Financeiro, com:
  - categoria "Seguro de veículo";
  - fornecedor igual à seguradora;
  - o vínculo guardado sem FK, como o `contaPagarId` do documento faz hoje.

  Alternativa: usar a recorrência de contas a pagar que já existe (`ContaPagarRecorrencia`, mensal e com N vezes). Avaliar com a sessão do Financeiro.
- **Editar:** muda só as parcelas em aberto; as pagas ficam como estão. **Inativar o seguro:** cancela as parcelas em aberto, depois de uma confirmação que diz quantas são.
- **Avisos:**
  - cada parcela já aparece em Contas a pagar;
  - a renovação avisa `veiculoAvisoDias` antes do fim da vigência, em Pendências e no sino, pelo mesmo caminho do documento hoje.
- **Tela:** um bloco "Seguro" na ficha do veículo.
  - Mostra a seguradora, a apólice, a vigência, as parcelas pagas sobre o total e o link para as contas.
  - Ações: "Cadastrar seguro", "Editar" e "Renovar". Renovar copia os dados para uma vigência nova.
- **Permissão:** cadastrar e editar com Veículos › Gerenciar. As contas nascem no Financeiro mesmo para quem não vê o Financeiro, como o documento faz hoje.
- **Perguntas para o Edione:**
  - também à vista, ou só parcelado;
  - seguradora como fornecedor do cadastro;
  - onde a franquia aparece, por exemplo num registro de sinistro.

## Rodada de 17/12

Conferi de novo cada anotação aberta do Edione (Hoje e Operacional 1) na master de 17/12 (`60e44f72`). As anotações sobre a tela também foram conferidas no navegador, com dados de teste locais, em 1366 e 1920 px. Os números de PR citados aqui e na tabela de 16/12 foram conferidos um a um. A versão de 16/12 deste doc citava o #770 em vários itens, mas o #770 é "Orçamentos igual ao Field" e não tem relação com eles.

### Hoje

| Anotação | Situação em 17/12 |
|---|---|
| (a) /ordens/[id], card "Orçamento a fazer: prazo vencido" desconfigurado | Já feito no #900. Na master de 17/12, o card tem 384 × 242 px em 1366 e em 1920, com o texto em linhas inteiras e os botões abaixo. A largura máxima do #870 não o afeta. |
| (b) Caixa de nova anotação demora a abrir | Já feito no #904. Medido em 17/12, três vezes: a caixa abre em 36, 57 e 38 ms depois do clique. O print fica pronto em paralelo, de 5,7 a 7,6 s depois, sem segurar a caixa. |

### Operacional 1

| Tela | Anotação | Situação em 17/12 |
|---|---|---|
| /ordens | Lista: coluna "Tipo de OS" | Já feito no #488. |
| /ordens | Lista: foto do colaborador no lugar das iniciais | Já feito no #488. |
| /ordens | Lista: foto da equipe | **Corrigido no #959.** O cadastro da equipe ganhou "Foto da equipe", opcional: enviar arquivo ou tirar foto, reduzida a 512 px. A lista de OS mostra a foto no lugar da bolinha da cor; sem foto, continua a bolinha. A foto é servida por `/api/equipes/[id]/foto`, só para a mesma empresa e só para quem vê Equipes, Ordens ou Agenda. Pede **SQL aditivo**: `prisma/sql/2027-06-10_equipe_foto.sql`, com a coluna `equipes.foto` e `IF NOT EXISTS`, que precisa rodar antes do merge. |
| /ordens | Relatório: foto do técnico ou da equipe | Técnico: já feito no #472, com a foto de cada um no bloco "Quem atendeu". Equipe: **corrigido no #959**. A foto aparece ao lado do nome da equipe, na página pelo link e no PDF, servida pela rota de fotos do link (ref `tm`), só a da equipe da atividade. |
| /ordens | Relatório: foto do celular deitado na orientação certa | Já feito: no app pelo #473, no servidor e no PDF pelo #419. Para as fotos antigas, o #546 deixou o plano e o script de correção. |
| /ordens | Sino: notificação clicada continua como não lida | Já feito no #510. |
| /ordens | Tela da OS (OS-4469) | Outra sessão, no projeto "OS igual ao Field", com passagem em `docs/os-field/passagem.md`. O que falta está lá, em "O que falta, na ordem". Não mexi. |
| /ordens | Conferir materiais dentro da OS | Fica como está: o menu foi aprovado e o Edione confirmou em 17/12. |
| /calendario | Foto do colaborador | Já feito no #906. |
| /calendario | Não pode haver OS sem horário | O #608 exige a hora quando alguém agenda. Ainda nasciam OS sem hora pelos geradores: cronograma do PMOC, obra e plano de visitas. **Corrigido no #964**: elas nascem na hora padrão da agenda da empresa; ao remarcar, guardam a hora que tinham. As OS antigas não mudam e continuam em "A definir horário" até alguém marcar a hora. |
| /calendario | Está perdendo muito espaço | **Corrigido no #954.** Em telas altas, a grade passa a ocupar a altura que sobra e cada dia mostra mais OS antes do "+N mais". Em 1920 × 1080, o mês mostra 5 OS por dia em vez de 3. A semana estica até o pé da tela, e as 9 OS do dia de teste aparecem todas. Em 1366 e no celular, nada muda. O cartão é o mesmo, como a decisão de 11/12 pede. |
| /calendario | Conferir os filtros | Conferido de novo no navegador em 17/12: Cliente, Tipo de OS, Número da OS, Localização, Técnico, Status e Prioridade gravam na URL, mudam o contador ("1 de 10", "2 de 10" etc.) e esmaecem as OS que não batem, sem erro na página. "Cancelada" saiu do Status no #906 e o aviso de hidratação foi corrigido no #907. |
| /conversas | Arrastar para alargar a coluna, fonte menor | Aba Equipe: já feito no #622. Conferido no navegador em 17/12: a lista vai de 352 para 468 px e a largura fica depois de recarregar, também depois da junção em abas de 16/12. Aba Clientes (WhatsApp), que divide a tela desde 16/12 e tinha largura fixa: **corrigido no #966**, com a mesma divisória e a mesma largura guardada. |
| /conversas | Nome cortado mostra tudo ao passar o mouse | Aba Equipe: já feito no #622. Aba Clientes (WhatsApp): **corrigido no #966**, com o nome e a última mensagem inteiros ao passar o mouse. |
| /equipamentos | Filtro de parados ou com atenção | Já feito no #612. Conferido no navegador em 17/12, em 1366 e 1920: com um equipamento parado e outro com restrição na última atividade, os atalhos mostram "1 Parados" e "1 Em atenção". Cada um filtra a lista para o equipamento certo, com o selo "Parado" ou "Atenção" e a etiqueta "Situação" no filtro. |
| /equipamentos | Aba de edição diz "Nenhuma ordem de serviço registrada" | Já feito no #610. Conferido no navegador em 17/12: a aba Atendimentos lista a OS-111, que chega ao equipamento só pela lista da atividade, sem ligação direta. O texto "Nenhuma ordem de serviço registrada" só aparece quando não há OS nenhuma. |
| /equipamentos | QR Code gerado sozinho | Conferido no código da master em 17/12: segue a regra do módulo QR Codes (`docs/modulos-da-empresa.md`). Só gera QR sem um clique a mais com o módulo ligado, em três casos: o cadastro em campo sem etiqueta lida, a entrega da obra e o "Salvar e gerar QR Code" do cadastro por foto. O formulário do equipamento, as ações em massa e a ficha só geram quando a pessoa pede. Com o módulo desligado, nenhum caminho gera. Sem mudança de código. Fica a decisão do item 2 de "Pontos para levar ao Edione": o QR gerado sem etiqueta impressa tira o equipamento da lista "Sem QR". |
| /equipamentos | ART no PMOC, indo automaticamente para os locais | Fica como está: o menu foi aprovado e o Edione confirmou em 17/12. O #849 já herda o RT e a ART no PMOC. |
| /veiculos | Campo "Equipe" só com equipe, e não editável | Já feito no #620. Conferido no navegador em 17/12, em 1366 e 1920: com um motorista da Equipe Centro, a aba Responsável mostra "Equipe do motorista: Equipe Centro", só leitura e com o link "Abrir a equipe". Sem motorista, o campo some. |
| /veiculos | Junto do CRLV, link para o responsável enviar as fotos pelo app | O pedido já existia no #475: vai para o app do responsável, e as fotos voltam para o cadastro. Só que o botão ficava numa faixa solta acima das abas, longe do CRLV. **Corrigido no #967**: "Pedir fotos ao responsável" fica na aba Identificação, logo abaixo de "Atualizar pelo documento (CRLV)", com uma linha que diz para onde vai o pedido. Conferido no navegador: pedir, ver "Fotos pedidas a ... em 17/12" e cancelar. |
| /veiculos | Seguro em Contas a pagar, com aviso do vencimento | Só desenho, sem construir: ver "Proposta: seguro do veículo", acima. Conferida com o código em 17/12. Hoje já existe uma conta e um aviso por documento (#621). Falta decidir: parcelas, dados da apólice e aviso da renovação. |

**PRs desta rodada:** #954 (espaço da Agenda), #959 (foto da equipe, com SQL), #964 (nenhuma OS sem horário), #966 (lista do WhatsApp como a das Conversas) e #967 (pedir fotos do veículo junto do CRLV). Nenhum deles mexe em `components/layout/header.tsx` ou em `components/layout/sidebar.tsx`.

## Rodada de 17/12 (correções)

Só o que é correção e não muda regra. O que é decisão foi para "Pontos para levar ao Edione". São PRs pequenos, todos saindo da master, com prints em 1366 e 1920 (`docs/varredura-16-12/prints/`) e sem SQL.

| PR | O que corrige |
|---|---|
| #972 | **Sino.** Só aparecem os itens com algo a fazer, na mesma ordem. Com tudo zero, mostra "Nada pendente". Só a parte do sino em `components/layout/header.tsx`. |
| #973 | **OP M4 e OP M8.** A linha e o cartão de Atividades abrem a OS. A explicação da lista de OS fica só no ⓘ. |
| #974 | **OP B2, B5, B6 e B7.** <ul><li>Apagados `cabecalho-os.tsx` (os testes passaram para `cabecalho-ficha`) e a rota `ordens/[id]/atividades/[atividadeId]/respostas`, que só um teste com mocks chamava.</li><li>Saem o link "← Início" das Pendências técnicas e a dica "Opcional.".</li></ul> |
| #975 | **EQ M6 e EQ M7.** <ul><li>A edição do equipamento perde a aba Atendimentos repetida. A "Última manutenção" vem de uma consulta só.</li><li>O filtro da lista virou "Falta nº de série, marca ou modelo" e confere só esses três campos.</li></ul> |
| #976 | **Checklist do veículo (FR 2, 5, 11 e 12).** <ul><li>O POST do escritório recusa modelo inativo.</li><li>O caminho errado "Veículos › Checklist › Diário" saiu, e a tela de modelos ganhou o link para "Checklist de veículo".</li><li>Checklist preenchido: Inativar / Inativado em; "Modelo de checklist é obrigatório".</li><li>A explicação responsável × veículo padrão fica uma vez só; sai o selo "Recomendado" do CRLV.</li></ul> |
| #977 | **Frota (FR 8, 11, 13 e 16).** <ul><li>A dica do seguro usa os dias de aviso da empresa.</li><li>O CRLV no cadastro novo não fala mais em "aba Documentos".</li><li>Com a Frota desligada, modelo e configuração do checklist dão 403 na API.</li><li>Saiu o código morto: aba "só na edição", selo "Sem checklist hoje", contagem de checklist PENDENTE, apelido de constante, imports e callback vazio.</li></ul> |
| #978 | **Vocabulário (OP M11, EQ M10 e parte do EQ M9).** "Local" no lugar de Unidade / local de atendimento na OS, na Agenda, em Equipamentos, no PMOC e na impressão de etiquetas. Grafia "QR Code" na ficha. |

**O que ficou como está, e por quê:**
- **Rotas que testes de integração chamam:**
  - do B5: `ocorrencias/reclamacao-tecnico` (`a34-ocorrencias-pg`), `ordens/[id]/comentarios` (`app-campo-leva2-pg`) e `projetos/[id]/recebimento` (`projetos-pg`);
  - da Frota: `/api/configuracoes/veiculos` (`veiculo-despesas-vencimento-pg`), `GET /api/veiculos/[id]` (`leva0-cadastros`, multiempresa), `GET /api/checklist-templates/[id]` (`leva1-historico`) e `GET /api/checklist-diario/config` (`checklist-diario-pg`).
- **Checklist pelo app** (`lib/checklist-diario/servidor.ts`). O alerta já é recalculado no servidor. Não confere item obrigatório nem veículo ou modelo inativo, porque o app grava também o que foi feito sem sinal. Recusar ali descartaria o checklist do colaborador, que já saiu do aparelho. Se for para conferir, o caminho seria gravar e marcar "com pendência", e isso é regra nova.
- **FR 15**, o "Inativo" no seletor de status do veículo. Faz o mesmo que o botão Inativar, com impacto e motivo. É o mesmo padrão do colaborador e da equipe (`mostrarOpcaoInativo`), com teste próprio. Tirar só do veículo deixaria as três telas diferentes. Vai como decisão.
- **FR 16:**
  - o campo `anexoUrl` da manutenção: tirar a coluna não seria SQL aditivo;
  - os três jeitos de listar o tipo de veículo (importação com sinônimos, leitura do CRLV, tela): têm formatos diferentes, e juntar é refatoração.
- **FR 11:**
  - "Frota › gerenciar" × "Veículos › gerenciar": "Veículos › excluir" é o nome da ação no perfil, não muda;
  - "Quem dirige" × responsável: decisão.
- **FR 5:** o título "Checklist de veículo" (preencher, preenchidos e diário) × "Checklists de veículo" (modelos, em Configurações). Renomear é decisão.

**Observado no caminho:** na OS, o card "Dados do cliente" mostra "CPF/CNPJ 0" quando o cliente não tem documento. É o mesmo sintoma do PDF corrigido no #959, agora na tela. Fica para a sessão da OS.

## Rodada de 18/12 (decisões do Edione)

O Edione decidiu OP M2, OP M3, OP M5, OP M12 e FR 4, sempre no padrão do Field Control. Os prints do Field vêm depois; até lá, segui o padrão do Field que já conhecia. FR 6 fica para depois. Foram PRs pequenos, todos saindo da master, com prints em 1366 e 1920 (`docs/varredura-16-12/prints/`, prefixos `op-m2`, `op-m3`, `op-m5`, `op-m12` e `fr4`).

| PR | Item | O que mudou |
|---|---|---|
| #1022 | OP M2 | <ul><li>"Conferir materiais" fica dentro da OS e sai do menu. É a única mudança em `components/layout/sidebar.tsx`: uma linha, como foi feito com Medições.</li><li>O endereço antigo, `/ordens/conferir-materiais` (o pedido citava `/materiais/conferir`, que não existe), leva à lista de OS com o filtro "a conferir".</li></ul> |
| #1023 | OP M3 | Na OS, "Exportar em PDF" e "Imprimir" viraram um botão só. A barra do relatório continua com "Imprimir / PDF". |
| #1025 | OP M5 | A pendência técnica aberta ganhou "Editar" (descrição e equipamento do mesmo cliente). A mudança fica no histórico ("Editada: …"). Sem SQL. |
| #1026 | OP M12 | Uma tela só de Nova OS. O "+ no dia" da Agenda abre `/ordens/nova` com o dia e a hora padrão da agenda em "Agendar para", como a Linha do tempo e o Mapa. O modal curto saiu. |
| #1029 | FR 4 | <ul><li>A frequência do modelo de checklist vale: diário, semanal (segunda a domingo), quinzenal (1 a 15; 16 ao fim) ou mensal.</li><li>"Sem checklist" (Frota) e "Checklists pendentes" (sino) contam o veículo sem checklist válido no período.</li><li>O checklist obrigatório do app cobra até o do período ser feito e mostra até quando vale.</li><li>**SQL aditivo**: `prisma/sql/2027-06-17_checklist_frequencia_quinzenal.sql` (enum + QUINZENAL), a rodar antes do merge.</li></ul> |

### Conferência com os prints do Field (18/12)

Chegaram os prints do Field do sino, do Calendário (mês e semana) e das listas de Atividades, Equipamentos e Veículos. Os prints do Field não entram no repo. Comparei cada item da rodada com eles; só abri PR onde havia diferença.

| Item | O que os prints mostram | Resultado |
|---|---|---|
| OP M2 | O menu Operações do Field não tem "Conferir materiais" | Igual ao #1022. Sem PR |
| OP M3 | Os prints não mostram a tela da OS | Nada a comparar |
| OP M5 | Os prints não mostram a pendência técnica | Nada a comparar |
| OP M12 | O Calendário e as Atividades do Field têm "+ Nova OS" no topo, à direita. A nossa Agenda só criava pelo "+" do dia | **#1041**: "+ Nova OS" no topo da Agenda, depois de Mês/Semana, para quem pode criar OS. Prints `op-m12-topo-*` |
| FR 4, semana | A semana do Calendário do Field vai de domingo a sábado ("13 – 19 de dezembro"). A nossa Agenda também. O checklist semanal ia de segunda a domingo | **#1044**: o semanal vai de domingo a sábado. Sem SQL. Prints `fr4-semana-*` |
| FR 4, quinzena | Os prints não mostram | Segue por calendário (1 a 15; 16 ao fim) |
| FR 4, checklist do escritório | Os prints não mostram | Segue como está: o feito pelo escritório não libera o colaborador no app. Fica para o Edione |

**Diferenças das cinco telas que não são da rodada de 18/12.** Não mexi em nenhuma; mudar qualquer uma muda o desenho ou a regra, então fica para o Edione:
- **Sino:** no Field, é uma caixa de notificações. Tem abas "Todas" e "Favoritas", agrupa por dia ("Ontem", "16/12/2026"), deixa favoritar e marcar como lida, e leva a uma "central de notificações". O nosso é um resumo do que está pendente, com contagem por tipo e "Ver pendências de hoje" (feito na rodada do sino).
- **Agenda:**
  - o Field tem também a visão "Dia" e a opção "Mostrar fins de semana";
  - ao lado, mostra um minicalendário e "Atividades pendentes" (sem data);
  - a legenda do Field tem Cancelada, Impedida, Pendente e Pausada. A nossa tem Aberta/agendada, Em deslocamento, Em andamento, Concluída e Atrasada.
- **Atividades (`/atividades`):** igual no essencial. As colunas são Identificador, Data do agendamento, Cliente, Localização e Editar, e o topo tem "Ver hoje", "Colunas", "Filtros" e "+ Nova OS". No Field, "Exportar", "Otimizador" e "Atualizar" ficam soltos no topo; aqui ficam em "Mais ações".
- **Equipamentos:**
  - no topo, o Field tem "QR Code", "Exportar Excel", "Atualizar" e "Colunas", e filtros em botões: Estado, Status, Tipo de equipamento, Cliente e Etiqueta;
  - nós temos "Filtros", "Mais ações" e os contadores (Ativos, Parados, Em atenção, Sem QR).
- **Veículos:**
  - no topo, o Field tem "Filtrar", "Atualizar" e "Gerar QR Code";
  - as colunas do Field são Nome, Status, Placa, Tipo, Modelo, Marca, Ano, Registro, Origem e Criado em;
  - as nossas juntam placa e modelo em "Veículo", "Combustível e tipo", "Responsável e equipe" e "Avisos" (onde aparece o checklist).

## O que falta

1. Decisões para o Edione: estão em "Pontos para levar ao Edione" (OP M4 lápis, OP M9, OP M13, EQ M9, EQ M11, EQ M12, FR 6, FR 11, FR 15 e o título do FR 5). OP M2, OP M3, OP M5, OP M12 e FR 4 foram decididos em 18/12 (ver "Rodada de 18/12"). O seguro está em "Proposta: seguro do veículo".
2. Equipamentos, código morto da auditoria (seção "Equipamentos › BAIXA"): em 19/12 saiu o que não tinha uso nenhum: B17 (`PmocBaixarDocumento`), B18 (`codigoQr`), B20 (imports), B21 (ramos do formulário que nunca rodam), B23 (comentário repetido) e o comentário velho do B19. Ficaram, porque tirar apaga teste ou muda a API: B15 e B16 (componentes só usados em teste), a moldura do B19 (só em teste) e B22 (GETs só usados em teste).
3. Fora do Operacional 1, para a sessão dessas telas:
   - `components/config/formularios/construtor.tsx` e `components/equipes/montador-equipes.tsx` usam o `DndContext` sem `id`, o mesmo aviso de hidratação que o #907 corrigiu na Agenda;
   - "CPF/CNPJ 0" no card do cliente da OS.
