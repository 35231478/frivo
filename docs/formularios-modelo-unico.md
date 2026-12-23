# Formulários: modelo único (decisão de 22/12)

Pedido do Edione: refazer os formulários e checklists do Frivo no padrão do Field Control. Primeiro igual ao Field; as melhorias nossas vêm depois. A meta é **um jeito só de fazer formulário**, usado pelo app do técnico, pela OS, pelo PMOC, pelo relatório e pelo checklist de veículo.

## Decisões

- Formulários continuam em **Configurações › Formulários** (o menu lateral não muda por enquanto).
- O vínculo **por ambiente** fica para um PR depois, junto com um cadastro simples de ambientes (hoje o ambiente é texto livre em `Equipamento.localizacao`).
- O SQL que só cria tabela ou coluna vai no PR. O SQL que copia ou altera dado vai para aprovação antes de rodar e nunca é rodado por nós em produção.
- Migração aditiva: nenhuma tabela antiga é apagada; nenhuma resposta já preenchida se perde.

## O que existia antes (22/12)

| Estrutura | Tabelas | Onde é usada | Termofrio em produção |
|---|---|---|---|
| Formulário configurável | `formulario_templates`, `formulario_campos`, `form_type_mappings`, `respostas_formulario_equipamento`, `atividade_respostas` | Configurações › Formulários, app, aba Formulários da OS, relatório | 2 formulários (inativos, 8 perguntas cada), 0 vínculos, 0 respostas |
| Checklist por tipo de equipamento | `checklist_tipo_itens`, `checklist_modelos`, `atividade_checklist_modelos`, `checklist_respostas` (+ `fotos_atendimento.item_id`) | App, execução, relatório, PMOC (só o Geral), ocorrências | 60 modelos, 402 itens, 177 escolhas congeladas, 223 respostas, 20 fotos de item |
| Checklist de veículo | `checklist_templates`, `checklist_item_templates`, `checklist_preenchidos`, `checklist_item_preenchidos`, `checklist_correcoes`, `checklist_diario` | Frota na web; porteiro e início do dia no app | 1 modelo (15 itens), 1 preenchido (15 respostas) |
| Estado do card na OS | `os_formulario_estado` | Aba Formulários da OS, relatório | 0 |

Sobreposições: três jeitos de ligar ao tipo de OS, checklist e formulário em paralelo no mesmo equipamento, o "quem respondeu" aponta para `Tecnico`, `Usuario` ou colaborador conforme a estrutura, e o obrigatório por pergunta não é exigido.

## O modelo único

O formulário configurável vira o modelo único; o resto é copiado para ele.

- `formulario_templates` (o formulário): ganha `visibilidade` (PUBLICO sai no relatório do cliente, INTERNO fica só na gestão), `avaliado`, `arquivado_em`, `atualizado_em` e `origem_legado`.
- `formulario_campos` (a pergunta): ganha `descricao`, `config` (unidade, faixa, pedir foto, pedir observação) e `origem_legado`. O enum `TipoCampo` ganha os tipos do Field que faltavam (seleção única, lista, hora, múltiplas imagens, telefone, moeda, e-mail, documento) e os do checklist de equipamento (OK/Atenção/N.A. e medição).
- `formulario_condicoes`: a pergunta só aparece quando outra pergunta é (ou não é) igual a uma resposta.
- `formulario_vinculos`: por tipo de OS (formulário da atividade) ou por tipo de equipamento com o tipo de OS (formulário de cada equipamento), com obrigatório ao concluir e obrigatório ao impedir.
- `formulario_historico`: cada alteração, com antes e depois.
- `formulario_preenchimentos`: um formulário preenchido na atividade, num equipamento da atividade ou num veículo.
- `formulario_respostas`: a resposta de cada pergunta, com o texto da pergunta na hora da resposta.

`origem_legado` guarda de onde a linha veio na cópia (ex.: `checklist_modelo:<id>`, `checklist_resposta:<id>`), o que torna a cópia idempotente e mantém o relatório das OS antigas igual.

## Plano (um PR por passo, sempre da master)

1. Tabelas novas (este passo). SQL só aditivo.
2. Lista e editor no padrão do Field: lista com Nome, Visibilidade, Perguntas, Criado em, Última atualização e filtros; editor em painel lateral com as abas Formulário, Vínculos e Histórico; tipos de pergunta para arrastar; Usar modelo; Duplicar; Arquivar; Exportar e Importar.
3. Vínculos por tipo de OS e por tipo de equipamento.
4. Cópia dos dados atuais para o modelo único (SQL para aprovação antes).
5. App do técnico, execução no escritório, PMOC e checklist de veículo lendo e gravando o modelo novo, um PR por superfície.
6. Tabelas antigas paradas, só para consulta.
7. Depois: cadastro de ambientes e vínculo por ambiente.

## Situação (22/12)

| Passo do plano | Onde | Situação |
|---|---|---|
| 1. Tabelas novas | #1233 (pacote #1241) | SQL aplicado em produção |
| 2. Lista e editor; tipos de pergunta, condição | #1252, #1279 | abertos |
| 2 e 3. Vínculos editáveis, histórico, filtros por data, exportar e importar, Excel | #1314 | aberto |
| 4. Cópia dos dados | `prisma/sql/2027-07-01_formularios_copia/` (1-antes, 2-copia, 3-depois, 4-desfazer), no #1314 | aguarda o OK do Edione; ninguém roda |
| 5. Troca do formulário configurável (app, execução no escritório, PMOC, desempenho, leitura do relatório) | #1314, `lib/formularios/modelo-novo.ts` | feito; vale para a empresa assim que a cópia rodar |
| 5. Troca do checklist de equipamento e do checklist de veículo | #1314, `lib/formularios/checklist-novo.ts`, `veiculo-novo.ts`, `copia-sql.ts` | feito; vale para a empresa assim que a cópia rodar |
| 6. Tabelas antigas só para consulta | depois do passo 5 inteiro | a fazer |
| 7. Ambientes | depois | a fazer |

### Como a troca funciona sem quebrar nada

- **Antes da cópia**: nada muda. Tudo lê e grava nas tabelas de hoje.
- **"Cópia feita" para uma empresa**: existe vínculo dela em `formulario_vinculos`, ou formulário ou preenchimento com
  `origem_legado`. Isso vale por empresa.
- **Leitura**, depois da cópia: o formulário configurável (vínculos e respostas por equipamento) vem do modelo novo.
  Sem a cópia, vem de `form_type_mappings` / `respostas_formulario_equipamento`, como antes. Funções:
  `vinculosDosTipos`, `respostasEquipamentoDaAtividade`, `formulariosLidosDaOs`.
- **Gravação**: continua nas tabelas de hoje, porque o relatório, o PMOC e o desempenho ainda leem delas. Com a cópia
  feita, cada gravação é espelhada no modelo novo na mesma transação, com os mesmos ids que a cópia gera
  (`idLegado`). Gravações espelhadas:
    - resposta do app;
    - mover, apagar ou recuperar equipamento;
    - criar, alterar ou apagar vínculo.
- **Nada do modelo antigo é apagado.** O `4-desfazer.sql` apaga só o que veio da cópia e do espelho, e o código volta
  sozinho às tabelas de hoje.
- **Checklist de equipamento** (mesmo esquema), depois da cópia:
    - lidos do modelo novo: itens e respostas no app (pacote offline e tela de execução) e na execução do escritório
      (`itensDoChecklist`, `itemDoChecklist`, `respostasDoChecklist`, `respostasComAudio`);
    - a escolha do modelo de cada tipo (o do tipo de OS, senão o geral, congelado quando a atividade começa) não muda;
      só se lê o formulário que corresponde ao modelo escolhido;
    - os ids devolvidos são os de hoje (do item e da resposta), tirados de `origem_legado`: o app e a fila offline não
      mudam;
    - espelhados: responder, áudio, "Tudo OK", foto de item (nova e apagada), medições calculadas, mover/apagar/recuperar
      equipamento, itens e modelos do tipo, "Usar o checklist geral" do tipo de OS, tipo de OS novo e nome do tipo de
      equipamento;
    - continuam nas tabelas de hoje: a validação antes de gravar, o relatório, o PMOC, o desempenho e as ocorrências.
- **Checklist de veículo**, depois da cópia:
    - itens do modelo e respostas de cada checklist vêm do modelo novo (lista, detalhe, novo checklist, porteiro e
      correção do dia no app);
    - o cabeçalho (situação, colaborador, observação, quem editou, inativado, correções) continua na linha de hoje;
    - o checklist inativado sai do modelo novo (como na cópia) e é lido da tabela de hoje;
    - espelhados: criar, editar, inativar e reativar checklist; checklist do porteiro e correção; criar, editar e
      inativar modelo.
- **Um SQL só para a cópia e o espelho**: `lib/formularios/copia-sql.ts` gera o `2-copia.sql`
  (`npx tsx scripts/formularios/gerar-copia-sql.ts`) e dá o mesmo SQL restrito a um tipo de equipamento, uma atividade,
  um modelo ou um checklist de veículo, que o código roda depois de cada gravação. Um teste confere que o arquivo é o
  gerado; outro, em banco real, confere que o que os espelhos deixam é igual a desfazer e copiar de novo.
- **Cópia sem perda**: a pergunta guarda o tipo e o formato originais; a resposta guarda status ou número, observação,
  unidade e faixa do momento (colunas novas, `prisma/sql/2027-07-02_formularios_resposta_faixa.sql`), fotos e áudio. No
  veículo, o alerta vira "fora da faixa" e a categoria, o tipo e as opções originais vão em `config`.

## Biblioteca de climatização (23/12)

56 modelos prontos (7 famílias, 8 serviços) em `lib/formularios/biblioteca/`. "Importar" cria um formulário novo da empresa, sem ligação com o modelo. Conteúdo, fontes e faixas em `docs/formularios/biblioteca-climatizacao-plano.md`.

## Como o app e o relatório leem

- **App do técnico**: uma função resolve os formulários da atividade pelos vínculos e congela a versão quando a atividade começa. O pacote offline leva perguntas e condições; o app desenha cada pergunta pelo tipo e avalia as condições no aparelho. Concluir e impedir exigem as obrigatórias de cada caso.
- **Relatório único (1 OS = 1 relatório)**: combinado com a sessão do relatório. Entregamos `formulariosLidosDaOs(osId, empresaId): Promise<FormularioLido[]>` em `lib/formularios/relatorio.ts`, no formato de `lib/relatorio-os/formulario-lido.ts`: campos na ordem, só os respondidos, formulários Internos e cards Privados fora na carga (mesmo critério de `lib/relatorio-os/privados.ts`), toda query filtrando por `empresaId`, `ref = fr:<id da resposta>`. A troca em `lib/relatorio-os/dados.ts`, `foto-link.ts`, `foto-servir.ts`, `lib/relatorio-server.ts` e no PDF é da sessão do relatório; não mexemos nesses arquivos.

## Prova da leitura depois da cópia (22/12)

A cópia foi aplicada em produção às 18h41, com o OK do Edione.

**Produção, só leitura** (`docs/formularios/prova-leitura.sql`): para cada item e cada resposta das tabelas de hoje, a consulta reconstrói o que o leitor do modelo novo devolve, campo a campo, e compara.

| Parte | Clima Total | Termofrio | Faltando / diferente / sobrando |
|---|---|---|---|
| Checklist de equipamento: itens | 195 | 402 | 0 / 0 / 0 |
| Checklist de equipamento: respostas | 0 | 223 | 0 / 0 / 0 |
| Veículo: itens do modelo | 15 | 15 | 0 / 0 / 0 |
| Veículo: respostas copiadas | 0 | 15 | 0 / 0 / 0 |

Não há vínculo nem resposta de formulário configurável nas tabelas de hoje. A consulta foi testada antes no banco local, com uma resposta, um item e um vínculo alterados de propósito: acusou os três.

**Local, telas antes e depois da cópia**, com dados variados:
- **Dados:** OK; Atenção com observação e áudio; medição fora da faixa; item inativo respondido; item renomeado; OS concluída; formulário com foto; dois checklists de veículo, um inativado, com foto e alerta.
- **Comparado:** execução, app do técnico, conteúdo do relatório, lista e detalhe do checklist de veículo e configuração do checklist.
- **Resultado:** tudo igual; muda só o horário da resposta (`geradoEm`).
- **PDF do relatório:** mesmo texto e as duas páginas iguais pixel a pixel.

**Editar o checklist depois:**
- **OS aberta:** a edição aparece na hora (texto novo, item novo, item tirado).
- **OS concluída:** antes desta correção, a execução e o app mostravam o texto novo do item e o item criado depois, sem resposta. Agora (`itensNaConclusao`):
  - o item criado depois da conclusão não entra;
  - o item respondido mantém o texto da resposta;
  - o item respondido que saiu do checklist continua no fim da lista, sem ser exigido, como já era.
- **Fica para depois:**
  - **Reordenar o checklist depois da conclusão:** também reordena a OS concluída. Congelar a ordem exige guardar a lista na conclusão, o que vai junto com congelar o formulário no início da atividade.
  - **Relatório da OS:** tem a mesma questão de ordem. Fica para depois do #1352, que mexe em `lib/relatorio-os/dados.ts`.
  - **Grandeza da medição:** a tela grava a forma normalizada ao salvar (exemplo: "corrente" vira "CORRENTE_COMPRESSOR"). Não aparece na tela.
