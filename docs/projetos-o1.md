# Projetos / obras — O-1, PR A: o cadastro, as etapas e os documentos

O módulo novo **Projetos** organiza a obra. Ele usa o que o Frivo já tem: OS, calendário, app do técnico e arquivos, sem
criar um sistema paralelo. A O-1 sai em dois PRs:

- **PR A (este):** o cadastro da obra, as etapas, os modelos de etapas, os documentos e a trilha.
- **PR B:** gerar as OS das etapas, o calendário, o avanço pelas OS, o Resumo com as OS e a linha no Painel de Pendências.

As fases O-2 a O-6 não fazem parte da O-1: planilha de custos, materiais, medições e recebimento, relatório geral,
diário, portal, aditivos e painel.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-12_projetos_o1.sql`.
- **Seis tabelas novas.** Nenhuma coluna em tabela existente.
- **Nenhum enum.** Situação, forma de recebimento, tipo de documento e frequência são texto, validados em
  `lib/projetos/regras.ts`.
- **Nenhum perfil alterado.** Nenhum `UPDATE` e nenhuma linha muda.
- **Conferido:** aplicado duas vezes, o resultado é exatamente o schema do Prisma (`sql-projetos-o1.test.ts`).

Prints com dados fictícios (a empresa de demonstração "Polar") em `docs/prints/projetos-o1/`, no celular (390 px) e no
desktop (1366 px): lista, lista vazia, novo projeto, Resumo, Etapas, erro no campo da etapa, pausar com motivo,
Documentos e Histórico.

## Banco

| Tabela | O que guarda |
|---|---|
| `projetos` | A obra: número `OBR-N`, título, descrição, cliente, local (unidade), responsável, início e fim previstos, início real, entrega, valor fechado, forma de recebimento e observação, situação com o motivo e a data, sábado e domingo nas OS, ajuste manual do avanço, orçamento de origem e ativo. |
| `projeto_etapas` | A estrutura: ordem, nome, peso %, datas previstas, técnico ou equipe, tipo de OS, quantidade prevista e unidade, frequência das OS (`DIARIA`, `SEMANAL`, `UNICA`) e ajuste manual do avanço. |
| `projeto_documentos` | Contrato, projeto, ART, aditivo e outros. O arquivo fica fora do banco (`lib/arquivos`, tipo `projeto-doc`), com o nome de quem enviou. Substituir guarda o anterior (`substituido_por_id`). |
| `projeto_historico` | A trilha: quem fez o quê e quando. O nome de quem fez fica gravado. |
| `projeto_modelos`, `projeto_modelo_etapas` | Os modelos de etapas da empresa, com o início e a duração em dias contados a partir do início da obra. |

**Espaço para as fases seguintes, sem criar nada agora:**
- **PR B:** `projeto_os`, que liga a OS à obra e à etapa. A chave de geração única deixa gerar de novo sem duplicar. Guarda
  também a quantidade executada.
- **O-2 — duas planilhas por obra** (decisão do dono, b): `projeto_planilhas` (tipo `CONTRATO` ou `CUSTO`) e
  `projeto_planilha_itens` (capítulo, item do catálogo ou livre, unidade, quantidade, preço unitário; ligação opcional à
  etapa).
  - **A planilha do contrato** é o que foi vendido. Na obra pública, é a do edital, importada do Excel e seguida à risca.
  - **Na obra privada simples,** a planilha do contrato pode ser só as etapas com valor: o item aponta para a etapa.
  - **A planilha de custo** é interna. O lucro sai de `projetos.valor_fechado` menos o custo previsto.
- **O-2 — mão de obra** (decisão a):
  - **Previsto:** dias × função, com o custo por dia da função calculado sozinho. É a média do custo real dos colaboradores
    daquela função (salário, encargos e benefícios que já estão em `colaborador_folha` e no modelo de encargos).
  - **Realizado:** o custo real de quem trabalhou nas atividades das OS da obra (`atividades_os` + técnicos).
  - Tudo só para quem tem **Financeiro › Custo de pessoal**. A tela nunca expõe salário individual a quem não tem: a média
    é calculada no servidor.
- **O-3:** os materiais da obra. O custo real reusa os materiais das OS (`projeto_os` leva à OS).
- **O-4 — medições** (decisões c e d):
  - `medicoes.projeto_id` e os itens medidos contra a **planilha do contrato**: quantidade ou % executado × preço do
    contrato.
  - O boletim próprio leva anexo o diário ou o relatório do período, com os links das OS da obra.
  - Aprovação por link com assinatura, opcional; o documento do cliente pode ir anexo como comprovante.
  - A medição aprovada gera a conta a receber.
  - **Retenção ou caução** por obra, desligada por padrão e com percentual livre. Serão colunas novas em `projetos`,
    aditivas.
  - O plano de recebimento parte de `projetos.forma_recebimento`.
- **O-5:** o diário e o termo de entrega (`TERMO_ENTREGA` em `projeto_documentos.tipo`).
- **O-6 — aditivos** (decisão b):
  - material ou serviço fora da planilha do contrato entra como aditivo: itens novos, valor e prazo, com trilha;
  - o aditivo soma à planilha do contrato e pode estender `projetos.data_fim`;
  - o documento do aditivo já existe (`ADITIVO` em `projeto_documentos.tipo`).
- **O-6:** pendências de obra e o painel.

## Acesso

| Camada | O que vale |
|---|---|
| Módulo da empresa | `projetos` no catálogo (`lib/modulos/catalogo.ts`) com `gateAtivo`. O gate vale no menu, na página e na API. Aparece em **Configurações › Módulos**. Sem linha na tabela, o módulo fica ligado, como em todo módulo. |
| Permissão (RBAC) | **Projetos / obras** em Operação, com Visualizar, Criar, Editar e Excluir. A rota `/projetos` exige Visualizar no middleware. Cada rota de API confere a sua ação. |
| Perfis | O administrador tem sempre. Nenhum perfil existente muda e nenhum preset ganha a permissão. O dono liga nos perfis. |

| Ação | Permissão |
|---|---|
| Ver a lista, a obra, os documentos e a trilha | `projetos.visualizar` |
| Criar projeto | `projetos.criar` |
| Editar o cadastro | `projetos.editar` |
| Mudar a situação e ajustar o avanço | `projetos.editar` |
| Etapas, modelos e documentos | `projetos.editar` |
| Reativar | `projetos.editar` |
| Inativar | `projetos.excluir` |

Quem cria ou edita obra lê a lista básica de clientes e locais (`/api/clientes` e `/api/unidades`), como no PMOC.

## Telas

**Projetos** (menu Operações): a lista no padrão das outras.
- Busca por número, título, cliente ou local.
- Filtros: situação (inclui "Em andamento"), responsável, período (de e até), só atrasadas e mostrar inativos.
- Colunas:
  - visíveis: Número, Título, Cliente, Situação, Avanço (barra) e Prazo;
  - em "Colunas": Responsável e Período.
- **Novo projeto** abre a gaveta e, ao salvar, leva à obra. É a **obra mínima em dois minutos**: Título, Cliente, Local,
  Responsável, Início e Fim previstos e Valor fechado. A descrição aparece só ao editar.
  - A forma de recebimento fica na aba **Financeiro**, depois de criada a obra.
  - Os dias de trabalho (sábado e domingo) são escolhidos ao programar as OS (PR B). A última escolha fica lembrada na
    obra, nas colunas `inclui_sabado` e `inclui_domingo`.
- No celular, um cartão por obra.

**A obra** (`/projetos/[id]`) fica numa tela só.
- **Cabeçalho:** número, título, situação, cliente e local. Tem uma ação principal pela situação e o resto no menu
  **Mais**: editar, ajustar o avanço, as outras transições e inativar.
- **Resumo:**
  - avanço físico, com a marca do esperado pelo tempo decorrido;
  - prazo: dias decorridos de dias previstos, ou dias de atraso;
  - pendências da obra: período incompleto, sem responsável, sem etapas, soma dos pesos diferente de 100%, etapa sem
    período, etapa sem quem execute;
  - os dados do cadastro.
- **Etapas:**
  - criar, editar, subir e descer, excluir;
  - peso, datas, quem executa (técnico ou equipe, num campo só), tipo de OS, quantidade prevista, frequência das OS;
  - ajuste manual do avanço com motivo;
  - **Modelos › Aplicar modelo** (escolher e excluir modelos) e **Salvar como modelo**.
- **Documentos:** enviar (tipo, descrição e arquivo), baixar, substituir, versões anteriores e excluir.
- **Financeiro:**
  - o valor fechado, editado no cadastro;
  - a forma de recebimento com a observação, que a O-1 só guarda, com trilha;
  - o plano de recebimento e o orçado × realizado × faturado × recebido entram nesta aba nas fases seguintes.
- **Histórico:** a trilha.

| Ação principal | Situação |
|---|---|
| Aprovar | Em orçamento |
| Iniciar execução | Aprovado |
| Marcar como entregue | Em execução |
| Retomar execução | Pausado |
| Encerrar | Entregue |
| Nenhuma (está no Mais) | Encerrado e Cancelado |

## Regras

### Situação

| De | Para |
|---|---|
| Em orçamento | Aprovado, Cancelado |
| Aprovado | Em execução, Em orçamento, Cancelado |
| Em execução | Pausado, Entregue, Cancelado |
| Pausado | Em execução, Cancelado |
| Entregue | Encerrado, Em execução (reabrir) |
| Encerrado | Entregue (reabrir) |
| Cancelado | Em orçamento (reabrir) |

- **Pausar e cancelar** pedem o motivo, no campo. O motivo fica na obra e na trilha.
- **Iniciar a execução** grava o início real, se ainda não houver. **Entregar** grava a entrega. Reabrir a execução de
  uma obra entregue limpa a entrega.

### Avanço físico

- **A etapa:**
  - o ajuste manual vale sobre tudo;
  - com quantidade prevista, conta a executada sobre a prevista;
  - sem quantidade, contam as OS concluídas sobre as OS da etapa.
- **A obra:** a média ponderada pelo peso das etapas. Se nenhuma etapa tem peso, vale a média simples. O ajuste manual
  da obra vale sobre o cálculo. O ajuste pede motivo e fica na trilha. Vazio volta ao calculado.
- **Neste PR:** as etapas ainda não geram OS. O avanço vem do ajuste manual. A parte das OS e da quantidade executada
  já está na regra e o PR B a alimenta (`execucaoDasEtapas`).

### Prazo

- Conta de **dias decorridos** contra **dias previstos**, contando o início e o fim.
- **Atrasa** a obra aprovada, em execução ou pausada com o fim previsto antes de hoje.
- **Entregue ou encerrada:** compara a entrega com o fim previsto.
- **Cancelada:** sem prazo.
- **O mesmo critério** vale no filtro "Só atrasadas" e vale para a linha do Painel de Pendências do PR B.

### Etapas e modelos

- **Excluir** renumera as etapas que ficam. A trava "já tem OS" está no servidor (`osDaEtapa`) e o PR B conta as OS.
- **Reordenar** recebe a lista inteira. Lista que mudou entretanto é recusada.
- **Aplicar modelo:** as etapas entram depois das que a obra já tem, com as datas a partir do início da obra. Se a obra
  não tem início, as etapas entram sem datas.
- **Salvar como modelo:** um nome repetido (sem diferenciar maiúsculas) pergunta se substitui o modelo.
- **Empresa nova:** nasce com o modelo **"Climatização: fornecimento e instalação"**. São 8 etapas em cerca de 120 dias,
  com os pesos somando 100% e os tipos de OS padrão. As empresas que já existem não ganham nada.

### Documentos

- **Arquivos aceitos:** PDF, DOC, XLS ou imagem, até 4 MB, que é o limite do corpo da função. O tipo é decidido pelo
  conteúdo.
- **Armazenamento:** sem o armazenamento ligado, o arquivo fica no banco e marcado para migrar, como nos anexos da OS.
- **Substituir** cria o documento novo com o mesmo tipo e a mesma descrição. O anterior continua baixável em "Versões
  anteriores" e a trilha registra.
- **Excluir** pede confirmação e tira o documento da lista. A linha continua guardada.

### Inativar

- Mostra o impacto antes de confirmar. Se a obra está em andamento, sugere mudar a situação em vez de inativar.
- O motivo é opcional e vai para a trilha.
- Uma obra inativa não aceita alteração até ser reativada.

## Testes

- **`projetos-regras`:**
  - o módulo, a permissão, a rota e a numeração;
  - as transições e o motivo;
  - as validações no campo;
  - o avanço (a etapa e a obra) e o prazo;
  - os filtros e o estado vazio;
  - a trilha;
  - o modelo nos dois sentidos (obra para modelo e modelo para obra) e o modelo padrão.
- **`projetos-pg`** (PostgreSQL real, rotas reais):
  - o número `OBR-N`, as recusas no campo e a trilha do que mudou;
  - multiempresa;
  - o caminho da situação inteiro, o avanço manual e inativar com impacto;
  - etapas: criar, editar, reordenar e excluir;
  - modelos: salvar, substituir, aplicar e excluir; o modelo padrão só na empresa nova;
  - documentos: enviar, baixar, substituir com a versão anterior e excluir;
  - cada permissão e o módulo desligado.
- **`projetos-ui`** (DOM real):
  - o cabeçalho por situação e por permissão;
  - pausar com o motivo no campo;
  - o Resumo e as pendências;
  - as etapas: lista, ordem, gaveta com erro no campo e avanço manual;
  - a gaveta do projeto;
  - os documentos.
- **`sql-projetos-o1`:** o SQL aplicado duas vezes é igual ao Prisma, aditivo e sem tocar em perfis.
- **Testes antigos que mudaram de propósito:**
  - `modulos-catalogo`, `modulos-pg` e `modulos-equip-pg`: a lista de módulos com gate ganhou Projetos;
  - `numeracao`: os tipos de número ganharam `projeto` (OBR).

## Decisões de produto (para o dono confirmar)

1. **Módulo ligado por padrão.** O sistema trata a falta de linha como "ligado". Em toda empresa o administrador vê
   Projetos no menu, e os outros perfis só depois de ganharem a permissão. Quem não quer desliga em Configurações ›
   Módulos.
2. **Nenhum perfil padrão ganha Projetos**, nem nas empresas novas. Seria simples dar a Visualizar e a Editar ao Gestor
   das empresas novas, se o dono preferir.
3. **Custo e margem** ficam para a O-2. A permissão "Ver custo e margem" de Projetos entra junto com a planilha de
   custos. O valor fechado aparece para quem vê a obra.
4. **Feriados:** o sistema não tem cadastro de feriados. "Pular feriado" fica para quando houver. As opções de sábado e
   domingo já ficam por obra.
5. **Arquivos de projeto em DWG** não são aceitos: o tipo é decidido pelo conteúdo e o DWG não está entre os tipos da
   casa. Envie o PDF do projeto.
6. **Etapas, modelos e documentos pedem Editar**, e não Excluir: são a estrutura da obra. Excluir em Projetos é inativar
   a obra.
