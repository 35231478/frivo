# PMOC — o laudo no documento e o número da OS que abre o relatório dela

Um PR pequeno, depois do PR C (#320), que criou o laudo, e do C4.

O documento do plano, o PDF que vai ao cliente e à fiscalização, ganha a seção **"7. Qualidade do ar interior"**, com o **último laudo de cada local**:

- a data da coleta;
- o laboratório;
- a validade;
- o resultado;
- a situação na data de emissão.

Não há SQL (🟢): a tabela `laudos_qualidade_ar` já está no master.

## Que locais e que laudo

- **Os locais:** o do plano vem primeiro, depois os locais dos **equipamentos cobertos**. O equipamento inativo ou que mudou de cliente não conta, pela regra `cobertoPeloPlano` do PR A.
  - Um plano com um equipamento noutra unidade do mesmo cliente mostra os dois locais.
- **O laudo de cada local:** o **atual**, pela mesma regra da tela e do portal (`laudoAtual`): a coleta mais recente, e, no mesmo dia, o último registrado.
  - Só entram os laudos ativos, então o excluído não aparece.
  - O laudo anterior não entra, porque o histórico fica na tela do local.
- **A situação** usa a regra do PR C (`situacaoLaudo`), na data de emissão do documento e com a antecedência da empresa (Configurações do PMOC, ou 30 dias sem ela). Por exemplo:
  - "Vigente — vence em 87 dias";
  - "Vencendo — vence em 10 dias";
  - "Vencido — venceu há 3 dias".
- **A observação** do laudo, quando há, vai embaixo do laboratório.
- **O local sem laudo** aparece como "Nenhum laudo registrado". Ficar fora esconderia exatamente o que a fiscalização procura.

A seção entra no fim, depois das Ocorrências e antes das assinaturas, então a numeração das outras seções não muda.

## Código

- **`lib/pmoc-documento.ts`:**
  - `LaudoDoDocumento`, `laudos` e `diasAvisoLaudo` nos dados;
  - `linhasDosLaudos`, pura;
  - `laudos` no modelo.
- **`lib/pmoc-documento-server.ts`:** lê os laudos ativos dos locais numa consulta só, junto com o resto do documento, escolhe o atual de cada um e lê a antecedência da empresa.
- **`lib/pmoc-documento-pdf.ts`:** a seção, com a tabela Local, Coleta, Laboratório, Validade, Resultado e Situação. Sem a lista de locais, a seção não sai.

## Testes

- `tests/unit/pmoc-laudo-documento.test.ts` (4 testes, puros e PDF):
  - vigente, vencendo, vencido, vence hoje e sem laudo;
  - a antecedência da empresa e a padrão;
  - a seção 7 depois das Ocorrências;
  - sem a lista de locais, sem a seção.
- `tests/unit/pmoc-laudo-documento-pg.test.ts` (3 testes, PostgreSQL real):
  - o local do plano e o do equipamento coberto;
  - o laudo atual escolhido entre o antigo e o excluído;
  - o local de um equipamento inativo fica fora;
  - o local do plano entra mesmo sem equipamento coberto nele, e vem primeiro;
  - a antecedência da empresa e, sem configuração, a padrão.
- **Mutação:** 10 mutantes, 10 mortos. O que sobrou na primeira rodada virou prova: o local do plano sem equipamento.

## Prints

A página do documento antes e depois, com dados fictícios do banco local, está em `docs/prints/pmoc-laudo-documento/`. O laudo atual da Sede Centro é não conforme e está vencendo. O laudo anterior não aparece.

## O número da OS abre o relatório dela (pedido do Zé)

### O que já existia

- **A versão do cliente do relatório da OS:** `/relatorio/os/<token>`, o relatório geral da OS, com fotos de antes e depois, medições, checklist, o que foi feito e a assinatura, **sem valores**. É a mesma que o orçamento e o envio da OS já usam.
- **Na tela do sistema:**
  - **Aba Ocorrências:** "Detectada na OS-…" abre a OS. A ocorrência registrada à mão abre o anexo dela (a foto ou o PDF).
  - **Aba Cronograma:** o número de cada OS do plano abre a OS, para quem tem permissão de ver OS.
  - Nada disso mudou neste PR.

### O que entrou

- **Nos PDFs, no download e no link público:** o número da OS é um **link clicável** para a versão do cliente do relatório daquela OS.
  - **Documento do plano:**
    - a manutenção feita, na célula do planejado × executado (a data fica azul);
    - a coluna OS das pendências;
    - uma coluna **OS** nova nas ocorrências, que só aparece quando alguma ocorrência veio de uma OS.
  - **Relatório mensal:** as colunas OS das manutenções do mês, das ocorrências e das pendências.
  - Uma linha curta embaixo da tabela avisa que o número abre o relatório.
- **A regra, uma só** (`linkRelatorioCliente`): o link só aparece com a OS **concluída** e com o relatório geral dela.
  - A OS aberta, cancelada ou sem relatório aparece sem link.
  - O token precisa estar no formato, e o endereço precisa ser completo, com a origem do pedido.
  - Na tabela do PDF, só endereço http(s) vira link.
- **De onde vem a OS da ocorrência:** a OS onde ela foi encontrada; sem ela, a OS corretiva. Isso já cobre as ocorrências automáticas da outra nuvem.
- **Onde o link sai:** no download pelo sistema, no link público que vai ao cliente, no relatório mensal e no documento baixado pelo **portal**. No portal, a mudança é uma linha na rota do documento, só para passar a origem do endereço.
- **A tabela do PDF** (`lib/pdf/desenho.ts`) ganhou uma opção de link por célula. Sem a opção, ela desenha exatamente como antes, então a ficha de admissão e os modelos de documento não mudam.

### Testes

- `tests/unit/pmoc-links-os.test.ts` (5 testes):
  - a regra;
  - o modelo e os links de fato no PDF, lidos de volta das anotações, no documento e no relatório;
  - endereço que não é http(s) não vira link.
- `tests/unit/pmoc-c4-pg.test.ts`, com 1 teste a mais (PostgreSQL real):
  - só a OS concluída com relatório geral ganha link;
  - a OS corretiva fora do cronograma também ganha;
  - sem origem, nenhum link;
  - o link público usa a origem do pedido.
- **Mutação:** 13 mutantes. Os 2 que sobraram na primeira rodada viraram prova. O vivo é equivalente: a busca dos relatórios sem a origem não muda nada, porque a regra pura já exige a origem.
- **Prints:** em `docs/prints/pmoc-laudo-documento/links/`, a página do planejado × executado e a das manutenções de agosto. Cada link foi aberto e respondeu 200.
