# Orçamento de ponta a ponta: cliques no Conta Azul e no Frivo

Quatro casos do ramo, com dados fictícios, do orçamento novo até a conta a receber:

1. Instalação de VRF com infraestrutura, 40 itens em dois pavimentos.
2. Contrato de manutenção mensal com PMOC.
3. Corretiva com peça, a partir de uma vistoria.
4. Venda só de equipamento.

## Como foi contado

A regra é a de `docs/financeiro/cliques-conta-azul.md`: clique é cada toque em botão, menu ou linha; campo é cada campo
preenchido; tela é cada endereço novo ou janela por cima. Os números aparecem como **cliques / campos / telas**.

- **Frivo:** medido no navegador, em servidor local, em 1440 e em 390. O resultado foi conferido no banco.
- **Conta Azul:** contado pelos passos escritos na Central de Ajuda (fontes no fim), lidos em 30/12/2026. Ninguém mediu no
  Conta Azul aberto. "≥" marca o mínimo que o texto descreve. "Sem registro" quer dizer que a ajuda não descreve o passo.
- Partida: Visão geral para criar, orçamento aberto para o resto.

## Os passos comuns aos quatro casos

| Passo | Conta Azul | Frivo 1440 | Frivo 390 | Resultado |
|---|---|---|---|---|
| Duplicar e salvar | 3 / 0 / 2 | 3 / 0 / 1 ou 2 | 3 / 0 / 2 | Empata |
| Revisar um preço e dar desconto em % | ≥ 2 / 2 / 1 | 3 / 2 / 1 | 3 / 2 / 1 | Um clique a mais: a troca de R$ para %. A ajuda do Conta Azul não descreve essa troca |
| Enviar o link | 2 / 0 / 1 (e-mail) | 2 / 0 / 1 (WhatsApp) | 2 / 0 / 1 | Empata |
| Aprovar | 2 / 1 / 1, pela empresa, depois da resposta do cliente | 0 na empresa | 0 na empresa | Ganha. O cliente aprova no celular em 2 / 3 / 0, com nome, CPF e assinatura |
| Recusar | 2 / 1 / 1, pela empresa; motivo sem registro | 0 na empresa | 0 na empresa | Ganha. O cliente recusa em 2 / 2 / 0, com nome e motivo |
| Vencer | Sem registro | 0 | 0 | O link avisa "Orçamento vencido" e tira os botões. Reabrir: 2 / 0 / 1 |

## Criar, por caso

| Caso | Conta Azul | Frivo 1440 | Frivo 390 | Observação |
|---|---|---|---|---|
| 1. VRF, 40 itens | ≥ 3 / 81 / 2 | 8 / 11 / 3 | Não medido (foi duplicado) | No Conta Azul, cliente mais item e quantidade em 40 linhas. No Frivo, a lista entra por Colar de planilha |
| 2. Mensal com PMOC | Sem proposta de contrato: orçamento comum, ≥ 3 / 3 / 2 | 9 / 13 / 4 | 9 / 13 / 4 | O Frivo já pergunta início, vigência e vencimento, que o Conta Azul pede ao virar contrato |
| 3. Corretiva da vistoria | ≥ 3 / 4 / 2 (Criar orçamento na OS; itens e valores digitados) | 3 / 0 / 2 | 3 / 0 / 2 | Ganha: serviço e peça vêm do pedido do técnico |
| 4. Só equipamento | ≥ 3 / 4 / 2 | 2 / 5 / 2 | 3 / 5 / 2 | Um campo a mais: o nome do orçamento, opcional |

Os números do Frivo incluem o Salvar (1 / 0 / 1).

## Depois da aprovação

| Passo | Conta Azul | Frivo 1440 | Frivo 390 | O que vai sem digitar |
|---|---|---|---|---|
| OS | Sem registro do orçamento para a OS | 0 | 0 | Itens, descrição, local, contato, prazo, observações internas e, da vistoria, os aparelhos |
| Contas a receber | 2 / ≥ 0 / 1 (Criar venda e Salvar) | 0 | 0 | Fatura e parcelas nascem na aprovação |
| Obra (caso 1) | Sem registro de obra | 2 / 0 / 2 | 2 / 0 / 2 | Cliente, valor e origem |
| Contrato (caso 2) | ≥ 3 / 3 / 1 (Criar venda, Venda recorrente, dados do contrato, Salvar) | 2 / 0 / 1 | 2 / 0 / 1 | Itens com o serviço da nota, desconto, vigência, vencimento, nome, descrição e observações |
| Plano de PMOC (caso 2) | Sem registro de PMOC | 1 / 0 / 0 | 1 / 0 / 0 | Aparelhos, periodicidade e cliente |

## O PDF

O de 40 itens sai em 3 páginas, com o cabeçalho do orçamento em todas, sem linha cortada nem título solto no fim da página.
Os outros três saem em 1 página.

## Fontes do Conta Azul

Central de Ajuda, `https://ajuda.contaazul.com/hc/pt-br/articles/` mais o número:

- Criar orçamento: 45985696716813
- Clonar: 7656679164557
- Alterar: 12576538057229
- Alterar a situação: 45344686117389
- Enviar por e-mail: 45345736640781
- Transformar em venda ou contrato: 45345551311885
- Orçamento a partir da OS: 39432206843917
- Assinatura eletrônica no orçamento (não existe): 44620585975181

## Decisões em aberto

Só anotado. Nada disto foi construído.

1. "Garantia dos serviços" sai no documento da venda só de equipamento.
2. A venda só de equipamento gera OS e entra na categoria Receitas de Serviços.
3. A obra criada de um orçamento aprovado nasce Em orçamento e não lista a OS do mesmo orçamento.
4. "Mandar antes como proposta" ficava dentro de Opções avançadas, recolhido. Resolvido: fica ao lado do tipo da venda.
5. Orçamento sem forma de pagamento não imprime "À vista".
6. As visitas por período da proposta não vão para o contrato, porque o campo saiu do contrato.
