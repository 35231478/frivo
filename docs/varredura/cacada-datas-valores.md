# Caçada de defeitos: data que não existe, ano incompleto e valor gigante (32ª volta)

Base de QA, com fornecedor e conta fictícios, apagados no fim. As gravações com lixo foram numa cópia descartável da base.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| V1 | Data que não existe: a tela dizia "atualizada" e gravava a data de antes | Contas a pagar › Editar › digitar 31/02/2027 por cima do vencimento › Salvar: "Conta atualizada", com o vencimento antigo | O campo obrigatório esvazia, com "31/02/2027 não é uma data.", e nada é gravado. No campo opcional volta a última data certa, com o aviso, e aquele clique em Salvar não vale. Vale para os 100 arquivos que usam o campo de data |
| V2 | Ano digitado errado era gravado | O mesmo, com 20/01/0206: a conta passava a vencer no ano 206, sumia do mês e virava vencida | O campo recusa ano fora de 1900 a 2199. O servidor também recusa em contas, baixas, transferências, contratos e orçamentos |
| V3 | Início e término do contrato, 1º vencimento, data da venda e parcelas não conferiam se o dia existe | Enviar 31/02/2026 no término do contrato: virava 03/03 | "Data de término inválida. Confira o dia, o mês e o ano." |
| V4 | Valor que não cabe no banco dava erro sem explicação | Colar a linha do boleto no campo Valor da conta a receber, da conta a pagar, do contrato ou do item do orçamento: erro 500 | "Valor alto demais. Confira os números digitados.", no campo |
| V5 | Filtro que não existe derrubava quatro consultas da API | `/api/orcamentos`, `/api/ordens`, `/api/pedidos-compra` e `/api/tecnicos` com situação ou tipo inventado: erro 500 | A consulta ignora o filtro, como as telas |
| V6 | Nome do usuário e da empresa sem limite | Meu perfil ou Empresa com 5.000 letras no nome: gravava, e quebrava o topo e os PDFs | Até 120 letras no usuário e 200 na empresa |

## Testado ao vivo, sem defeito

- 1.381 consultas e 3.814 gravações da API com corpo vazio, tipos trocados, registro que não existe, texto de 5.000 letras e data inválida. Fora o V5, tudo respondeu com recusa clara. Nenhuma disse que gravou num registro que não existe.
- Uma data antiga já gravada com ano errado não some de quem só passa pelo campo.

## Registrado, sem mexer

- Oito rotas respondem erro 500 quando o corpo chega como `null`. Nenhuma tela envia isso.
- Contrato com mensalidade alta e muitos anos pode passar de R$ 99.999.999,99 no total da vigência, que é o limite da coluna.
