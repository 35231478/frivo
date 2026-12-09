# Contas a receber: perguntas e respostas do Edione

Respondidas em 09/12/2026. A proposta já está ajustada a elas.

| # | Pergunta | Resposta | Onde entra |
|---|---|---|---|
| 1 | Repetição sem data para terminar | **Não existe na receita.** A repetição tem sempre fim e sempre mostra "N de M" | Proposta 1.2 e 1.4. Limite de 120 vezes |
| 2 | Previsão de recebimento | **Entra**: lista, Editar e lote | Parte 2 e Parte 3 (PR 6) |
| 3 | Intervalo entre parcelas | **"Mensal, mesmo dia" como padrão, "A cada N dias" como opção** | Proposta 1.2 (PR 1) |
| 4 | Repetir × contrato | **Como sugerido**: o que tem OS, PMOC, medição ou nota é contrato; a repetição é para a cobrança simples | Dica da chave Repetir (PR 4) |
| 5 | Categoria de receita | **Plano separado** em categorias de receita e de despesa (abas), com grupos numerados e categorias dentro; Cadastrar escolhe o tipo; a receita só oferece as de receita; categorias padrão | Proposta 1.5, com a migração sem UPDATE sem OK (PR 2) |
| 6 | Rateio | **Entra**: chave "Habilitar rateio" abre as linhas de categoria, valor, %, centro de custo e rateio de centro, com "+ Adicionar categoria"; a lista mostra "2 categorias" | Proposta 1.6 (PR 3) |
| 7 | "1 de 12" no e-mail de cobrança e no boleto | **Sim.** Na lista, o número vem no começo da linha, antes da descrição | Proposta 1.3 (PR 1) |
| 8 | Inadimplentes | **Fica para depois**: o Edione vai pensar se é útil | Saiu desta rodada |

## Para o Edione decidir no caminho

- **Plano sugerido de categorias** (1.5): o modelo vai no PR 2 para aprovar antes de valer para as empresas.
- **Categorias usadas nos dois lados** (1.5, passo 4): o script de uso mostra quais são. Para cada uma, ficar
  de um lado ou dividir. Dividir reescreve contas e só roda com o OK dele.

A pendência do número da parcela e da venda recorrente não estava escrita no repositório. A proposta parte do
que o pedido diz e das respostas 1 e 7: cada conta gerada, parcela ou repetição, mostra o número dela no
conjunto ("1 de 12").
