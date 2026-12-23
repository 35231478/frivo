# PMOC do zero: do orçamento ao plano assinado (23/12)

Venda simulada como o vendedor faz, na base de QA: cliente novo, sem nenhum equipamento cadastrado, até o plano publicado
e assinado pelo cliente. Três tamanhos: 1 equipamento, 20 em um local e 200 em 12 locais.

## Resultado

| | 1 equipamento | 20, um local | 200, 12 locais |
|---|---|---|---|
| Equipamentos na proposta e nos planos | 1 e 1 | 20 e 20 | 200 e 200 |
| Planos publicados | 1 de 1 | 1 de 1 | 12 de 12 |
| OS geradas (mensal, 1 ano) | 12 | 12 | 144 |
| Vezes que a ART é digitada | 1 | 1 | 1 (antes, 12) |
| Links de assinatura para o cliente | 1 | 1 | 1 |
| Contratos criados com clique duplo em Converter | 1 | 1 | 1 (antes, erro 500 no segundo) |

Nenhum erro de API e nenhuma sobra lateral em 1440 nem em 390.

## O caminho

1. **Proposta** (Orçamentos › Novo › Venda recorrente): local, responsável técnico, ART (opcional) e equipamentos no mesmo
   formulário. "Adicionar equipamentos" cadastra o levantamento por lote e já deixa marcado.
2. **Cliente aceita** pelo link da proposta, como antes.
3. **Converter em contrato** e **Criar os planos em rascunho**: um por local, com os equipamentos da proposta.
4. **Publicar os planos**: todos de uma vez. Se faltar a ART ou o responsável técnico, a tela pede uma vez só.
5. **Assinatura do cliente**: um link por contrato. O cliente abre cada documento, assina uma vez e a assinatura sai no PDF.

O mesmo bloco de publicar e assinar fica na aba "Planos de manutenção" do contrato.

## Defeitos corrigidos

| Nº | Como reproduzir | Antes | Agora |
|----|-----------------|-------|-------|
| 1 | Clique duplo em Converter em contrato, ou duas pessoas ao mesmo tempo | Um contrato e um erro 500 | Um contrato; o segundo pedido recebe o mesmo |
| 2 | Venda recorrente sem equipamento marcado | O formulário escondia o local, e o contrato nascia sem local e sem plano | Campo Local na proposta; o contrato cobre esse local |
| 3 | ART emitida depois do aceite, 12 locais | Abrir e publicar os planos um por um, digitando a ART 12 vezes | ART informada uma vez, "Publicar os 12 planos". O que não passa fica em rascunho, com o motivo |
| 4 | Proposta para cliente com 200 equipamentos | 200 caixas quase iguais, sem busca nem local | Agrupados por local, com busca, "Marcar todos", caixa por local e contagem |
| 5 | Proposta para cliente sem equipamento | Sair da proposta e cadastrar um por um | "Adicionar equipamentos", até 200 por lote, numerados (Sala 01, Sala 02) |
| 6 | Valor mensal | Digitado de novo, com o total dos itens logo acima | "Usar o total dos itens: R$ x" |
| 7 | Assinatura do cliente no plano | Só a linha em branco do PDF | Link para conferir e assinar todos os planos do contrato |

## Assinatura do cliente

- Opcional. O texto diz que não substitui a assinatura no documento impresso.
- Guarda nome, CPF, desenho, data e hora, IP e navegador. No PDF o CPF sai mascarado.
- Vale para o que a pessoa viu: se um plano muda com a página aberta, a tela pede para recarregar.
- Plano alterado depois (equipamento, ART, responsável técnico, vigência ou cronograma) aparece como "Alterado depois da
  assinatura de dd/mm/aaaa" na tela e no PDF, sem o desenho, até o cliente assinar de novo.
- Contrato cancelado ou encerrado fecha o link. O link vence como os outros links públicos.
- O link é do contrato, não do plano: quem recebe o link de um plano só não vê os outros locais (D-21).

## Decisões para o Edione

| Nº | Pergunta | Como está | Recomendação |
|----|----------|-----------|--------------|
| D-30 | O equipamento cadastrado na proposta fica no cadastro do cliente se a proposta for recusada? | Fica, e a janela avisa | Manter: o levantamento serve para a próxima proposta |
| D-31 | O responsável técnico também assina o plano no sistema, como o cliente? | Não. O PDF traz a linha dele para assinar | Esperar a resposta da pergunta J2 (assinatura aceita pelo CREA) |

## Pergunta para o responsável técnico

| Nº | Pergunta | Por que importa |
|----|----------|-----------------|
| J10 | A assinatura do cliente no plano, feita pelo link (nome, CPF, desenho, data e IP), é aceita na fiscalização, ou o plano precisa da via assinada no papel? | O sistema oferece as duas e não diz que uma substitui a outra |

## Achado fora deste PR

Com várias abas abrindo ao mesmo tempo, o React registra às vezes o erro 418 (a página do servidor difere da primeira
montagem no navegador). Apareceu em 5 de 204 aberturas, também em Ordens e na lista de Contratos, que este PR não toca.
A tela se refaz sozinha. A causa ainda não foi encontrada.

## SQL

`prisma/sql/2027-07-05_pmoc_assinatura_cliente.sql`, antes do merge. Aditivo e idempotente: cria `pmoc_assinaturas` e
`pmoc_assinatura_planos`. Nenhuma tabela que já existe muda.

## Prints

Em `docs/varredura/prints/cobertura-operacional/`, 1440 e 390: `zero-proposta-antes` e `zero-proposta-depois`,
`zero-planos-antes` (1440) e `zero-planos-depois`, `zero-levantamento`, `zero-publicados`, `zero-assinar`, `zero-assinado`; e
`zero-pdf-assinatura`.
