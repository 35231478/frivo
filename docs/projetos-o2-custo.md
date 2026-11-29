# Projetos / obras — O-2, PR B: a planilha de custo e o resultado previsto

O PR A trouxe a planilha do contrato (`docs/projetos-o2-contrato.md`). Este PR traz a parte interna:
- a **planilha de custo**, com o grupo do resultado em cada capítulo;
- os itens do catálogo com o custo atual;
- os **modelos de composição** da empresa;
- a **mão de obra prevista por função**, com o custo por dia pela média do custo real e congelado na obra;
- o **resultado previsto**: custo por grupo, lucro e margem.

Tudo isso fica atrás da permissão nova **Projetos › Ver custo e margem**, na tela e no servidor.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-15_projetos_o2_custo.sql`, por cima do SQL do PR A.
- **Três tabelas novas:** `projeto_composicoes`, `projeto_composicao_itens` e `projeto_capitulos_padrao`.
- **A planilha de custo da obra** usa as tabelas do PR A (`projeto_capitulos`, `projeto_itens` com `planilha = 'CUSTO'`).
- **Nada mais muda:** nenhuma coluna em tabela existente, nenhum enum, nenhum perfil alterado.
- **Conferido:** aplicado duas vezes, dá exatamente o schema do Prisma (`sql-projetos-o2-custo`).

Prints com dados fictícios em `docs/prints/projetos-o2-custo/`, a 390 px e a 1366 px.

## A permissão

**Projetos › Ver custo e margem** (`projetos.verCusto`) é nova.
- **Perfis existentes:** nenhum ganha. Nenhum UPDATE em perfis: o dono liga em Configurações › Perfis de acesso.
- **Administrador:** tem sempre.
- **Papel técnico:** nunca, nem com a permissão no perfil.

| O que | Sem Ver custo e margem |
|---|---|
| Aba Planilha de custo | Não aparece |
| Resultado previsto no Resumo | Não aparece; o servidor nem calcula |
| Rotas da planilha de custo (ler, salvar, importar, exportar, copiar, apoio) | 403 |
| Modelos de composição e capítulos padrão | 403 |
| Trilha da obra | As linhas da planilha de custo não chegam (nem na tela, nem no GET do projeto) |

**Ler e exportar** pedem Projetos › Visualizar. **Gravar, importar, copiar e mexer nos modelos** pedem Projetos › Editar.

## A planilha de custo (aba nova)

A mesma grade rápida da planilha do contrato (teclado, colar, importar, exportar, copiar, versão, erro na célula, trilha),
com o que é de custo:
- **Resultado previsto ao vivo** no topo: muda a cada célula digitada.
- **Grupo do resultado** em cada capítulo: Material, Mão de obra, Terceiros, Despesas indiretas ou Impostos. Sem grupo,
  conta como material.
- **Capítulos padrão:** a planilha vazia oferece "Começar com os capítulos padrão".
  - Os do sistema são Dutos, Rede frigorígena, Elétrica e dreno, Equipamentos, Mão de obra, Terceiros, Despesas indiretas
    e Impostos estimados.
  - **Mais › Salvar capítulos como padrão** grava os da obra como padrão da empresa. As obras que já começaram não mudam.
- **Do catálogo:** o menu do capítulo › Adicionar do catálogo.
  - O item entra com o **custo atual** do produto (o último custo de compra, a regra do Estoque).
  - Sem custo de compra, entra zerado e a tela avisa.
  - A coluna Origem mostra "Catálogo".
- **Linha livre:** qualquer item digitado.
- **No celular:** só leitura, com o grupo de cada capítulo, os subtotais e o total.

## Mão de obra prevista

No capítulo do grupo **Mão de obra**, cada linha é uma **função**:
- as colunas são Função, Pessoas, Dias, Custo por dia e Total;
- **Total = pessoas × dias × custo por dia.**

- **Os dias:**
  - vazios, valem os dias de trabalho do **prazo da obra** (do início ao fim previstos, segunda a sexta, mais sábado e
    domingo se a obra usa);
  - o campo mostra o número em cinza ("10") e a dica "Vazio: 10 dias, o prazo da obra";
  - **se o prazo muda, a linha e o resultado recalculam**;
  - digitados, valem eles;
  - obra sem prazo pede os dias, com erro na célula.
- **O custo por dia sugerido** é a **média do custo real** dos colaboradores ativos da função.
  - Usa o mesmo cálculo do Custo de pessoal: salário, adicional, encargos do modelo aplicado e benefícios, menos descontos.
  - Divide por 22 dias de trabalho no mês. O diarista usa os dias dele.
  - Quem está sem salário e sem dados de folha não entra.
- **Congelado na obra:** escolher a função grava a média do dia na linha ("Média da função").
  - Mudar salários depois não muda a obra.
  - Digitar outro valor vira "Digitado", e "Usar a média" volta.
- **Sem média,** a pessoa digita. Isso acontece quando ninguém da função tem custo ou, para quem não vê o Custo de
  pessoal, quando a função tem uma pessoa só.
- **De onde veio o custo:**
  - só quem tem **Financeiro › Custo de pessoal** vê a média de hoje e quantas pessoas entraram;
  - os demais veem só o valor;
  - **o salário de ninguém sai do servidor:** a rota manda só a média por função;
  - **com uma pessoa só na função,** a média é o custo dela, então quem não tem Custo de pessoal não recebe a média (o
    teste confere).
- **O servidor:**
  - recalcula a quantidade;
  - grava a linha com o nome da função e a unidade "dia";
  - confere que a função e o produto são da empresa.

## Modelos de composição

São os modelos da empresa, como "Ponto de split 12.000": os itens por 1 unidade do modelo.

- **Mais › Modelos de composição:**
  - a lista, com o custo por unidade;
  - **criar** e **editar** com nome, unidade, grupo e itens (descrição, unidade, quantidade por unidade, custo unitário,
    produto do catálogo opcional);
  - **excluir**;
  - **desativar**: some de "Aplicar".
  - O nome é único na empresa.
  - O erro fica no campo e na linha.
- **Aplicar** (menu do capítulo › Aplicar modelo de composição):
  - escolhe o modelo e **quantas unidades** (o multiplicador);
  - a prévia mostra os itens e o custo;
  - os itens entram no capítulo com a quantidade × o multiplicador;
  - o produto do catálogo entra com o **custo atual**; sem custo de compra, com o custo guardado no modelo;
  - não grava sozinho: a pessoa confere e salva.
- **Salvar capítulo como modelo** (menu do capítulo):
  - pede a planilha salva;
  - pergunta o nome, a unidade e quantas unidades o capítulo representa;
  - grava a quantidade por 1 unidade;
  - a mão de obra fica de fora, porque o custo por dia é da obra.
- **Editar ou excluir um modelo não muda as obras** que já o aplicaram.

## Resultado previsto

Aparece no **Resumo** da obra (com o link para a planilha de custo) e no topo da planilha de custo.
- **A receita:**
  - o valor fechado;
  - sem ele, o total da planilha do contrato;
  - sem ela, o total das etapas com valor;
  - a tela diz qual foi usada.
- **O custo por grupo:** Material, Mão de obra, Terceiros, Despesas indiretas e Impostos, e o total.
- **O lucro e a margem:** a margem é o lucro sobre a receita, com 1 casa. Prejuízo aparece em vermelho.
- **Recalcula sozinho** quando os itens, a equipe (pessoas) ou o prazo (os dias da mão de obra) mudam. O Resumo é
  calculado no servidor ao abrir a obra, e salvar a planilha recarrega a tela.

## Exportar, copiar e trilha

- **Exportar** a planilha de custo para `.xlsx`, com a coluna **Grupo**. O arquivo é `OBR-N-planilha-custo.xlsx`.
- **Copiar de outra obra** leva os capítulos com o grupo, os produtos e as funções. As linhas de mão de obra sem dias
  passam a acompanhar o prazo da obra nova.
- **Trilha:** "Alterou a planilha de custo", só do que muda valor, como no contrato. Quem não vê custo não recebe essas
  linhas.

## Testes

- **`projetos-custo-regras`** (puro):
  - capítulos padrão e grupos;
  - custo por dia e média da função (1 pessoa);
  - dias de trabalho do prazo e mão de obra;
  - receita, grupos, lucro, margem e prejuízo;
  - modelos (validação, aplicar, capítulo virando modelo).
- **`projetos-custo-pg`** (PostgreSQL real, rotas reais):
  - a média pelo Custo de pessoal real (CLT com encargos, diarista, inativo e sem dados fora), com e sem Custo de pessoal,
    e **nenhum salário na resposta**;
  - o catálogo e o custo atual;
  - salvar (grupo, pessoas × dias, prazo que muda, custo congelado com salário mudando, produto e função de outra empresa,
    obra sem prazo);
  - resultado previsto;
  - modelos (CRUD, nome único, aplicar, capítulo virando modelo) e capítulos padrão;
  - exportar e copiar;
  - **403 em todas as rotas** sem Ver custo e margem, o técnico nunca, o administrador sempre, os presets sem a
    permissão, a trilha de custo escondida, multiempresa.
- **`projetos-custo-ui`** (DOM real):
  - resultado ao vivo;
  - mão de obra (média, "Usar a média", prazo, origem só com Custo de pessoal, erro na célula);
  - o corpo enviado;
  - começar com os padrão, catálogo, aplicar modelo, salvar como modelo, gerenciar modelos;
  - a aba e o Resumo só com a permissão.
- **`sql-projetos-o2-custo`:** duas vezes por cima da O-1 e do PR A, igual ao Prisma, nome único por empresa,
  CASCADE e SET NULL, nenhum perfil tocado.
- **Testes antigos que mudaram de propósito:**
  - `projetos-regras`: Projetos ganhou a ação Ver custo e margem;
  - `projetos-planilha-pg`: a planilha de custo agora abre com a permissão (antes, 404);
  - `implantacao-5`: o nome da relação nova do produto (modelos de composição).

## Decisões de produto (para o dono confirmar)

1. **Custo por dia = custo do mês ÷ 22 dias de trabalho.** O diarista usa os dias dele. É a mesma conta do Custo de
   pessoal dividida em dias.
2. **Média com uma pessoa só:** só quem tem Financeiro › Custo de pessoal recebe a sugestão, porque seria o custo daquela
   pessoa. Os demais digitam o custo por dia.
3. **Dias da mão de obra vazios acompanham o prazo da obra**, em dias de trabalho, com sábado e domingo conforme a obra.
   Mudar o prazo recalcula. Dias digitados não mudam.
4. **O custo por dia fica congelado na linha** ao escolher a função. "Usar a média" atualiza quando a pessoa quiser.
5. **Receita do resultado:** o valor fechado; sem ele, a planilha do contrato; sem ela, as etapas com valor.
6. **Modelos de composição só com custo:** ver os modelos pede Ver custo e margem, porque eles têm custo; criar, editar e
   excluir pedem também Projetos › Editar.
7. **O item do catálogo entra com o último custo de compra**, a mesma regra do Estoque e do Orçamento. O produto sem
   compra entra zerado, com aviso.
8. **Capítulos padrão da empresa** se gravam pela própria planilha (Mais › Salvar capítulos como padrão), sem tela de
   configuração a mais.
