# PMOC — o laudo da qualidade do ar no documento do plano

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
