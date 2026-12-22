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
| 5. Troca do checklist de equipamento e do checklist de veículo | PR seguinte | a fazer |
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
- **Checklist de equipamento e de veículo**: são copiados, mas continuam lidos e gravados pelo caminho de hoje.
  Ficam fora da lista de Formulários e da leitura do relatório até a troca deles. Na troca, as respostas gravadas
  depois da cópia entram rodando o `2-copia.sql` de novo (ele só insere o que falta). Antes disso, a troca tem de
  espelhar as respostas alteradas, como já é feito no formulário configurável.

## Como o app e o relatório leem

- **App do técnico**: uma função resolve os formulários da atividade pelos vínculos e congela a versão quando a atividade começa. O pacote offline leva perguntas e condições; o app desenha cada pergunta pelo tipo e avalia as condições no aparelho. Concluir e impedir exigem as obrigatórias de cada caso.
- **Relatório único (1 OS = 1 relatório)**: combinado com a sessão do relatório. Entregamos `formulariosLidosDaOs(osId, empresaId): Promise<FormularioLido[]>` em `lib/formularios/relatorio.ts`, no formato de `lib/relatorio-os/formulario-lido.ts`: campos na ordem, só os respondidos, formulários Internos e cards Privados fora na carga (mesmo critério de `lib/relatorio-os/privados.ts`), toda query filtrando por `empresaId`, `ref = fr:<id da resposta>`. A troca em `lib/relatorio-os/dados.ts`, `foto-link.ts`, `foto-servir.ts`, `lib/relatorio-server.ts` e no PDF é da sessão do relatório; não mexemos nesses arquivos.
