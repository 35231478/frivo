# Caçada de defeitos: Tabelas de preço, Retornos e Localizações (13ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Telas varridas: Tabelas de preço (lista, detalhe, edição, reajuste e clientes da tabela), o preço da tabela no orçamento, na OS e na medição, Retornos previstos, Confirmar manutenção, Localizações e a pesquisa das notas em aberto, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| T1 | Serviço sem preço no catálogo, com desconto ou regra da tabela, entrava no orçamento, na OS e na medição a R$ 0,00, com o selo "Preço de contrato". Quem não pode mudar preço de tabela ficava preso no zero | Serviço sem valor › tabela com regra de −10% › orçamento para o cliente dela › escolher o serviço | Entra sem preço de tabela, e a pessoa digita o valor. A tabela mostra "Sem preço" no lugar de R$ 0,00 |
| T2 | Duas pessoas na mesma tabela: quem salvava por último desfazia, sem aviso, o preço que a outra tinha mudado | Abrir a edição; em outra janela, mudar a Visita de R$ 180 para R$ 195; mudar só a Limpeza na primeira e salvar. A Visita voltava a R$ 180 | Fica o que cada uma mudou. Se as duas mexeram no mesmo item, a tela recusa e diz qual |
| T3 | O mesmo reajuste enviado duas vezes era aplicado duas vezes: 10% virava 21% | Duplo clique em Aplicar o reajuste, ou reenvio com a internet lenta | O segundo envio igual, da mesma pessoa, em até 15 segundos, é recusado |
| T4 | O cliente com CNPJ gravado com pontuação não era achado pelos números, ao escolher clientes da tabela, no campo de cliente e nas notas em aberto | Pesquisar 11222333000181 | Acha com e sem pontuação |
| T5 | "Desistiu" clicado duas vezes criava dois ciclos novos para o mesmo cliente, e um retorno já fechado voltava a Adiado | Dois cliques em Desistiu, ou duas pessoas na mesma lista | Só age no retorno ainda em aberto; o segundo clique é recusado |
| T6 | Concluir a mesma OS em dois aparelhos podia criar dois retornos | Duas conclusões ao mesmo tempo | Um retorno por OS |
| T7 | Mudar só a observação de um retorno vencido era recusado pela data | Retorno de ontem › Editar › observação › Salvar | Salva; a data só é conferida quando muda |
| T8 | Cliente que passou a ter contrato ativo continuava na previsão de retornos, em quantidade e em valor, embora já não aparecesse para confirmar | Retorno previsto de R$ 1.800 › contrato ativo para o cliente › Retornos previstos | Sai dos números. Em Todos, a linha fica com o selo "Segue o contrato" |
| T9 | Localizações não achava o local pelo CNPJ copiado com pontuação | Pesquisar 11.222.333/0002-62 | Acha com e sem pontuação |
| T10 | A coluna Equipamentos de Localizações contava os inativos; a aba Vínculos do mesmo local, não | Local com um equipamento ativo e um inativo: 2 na lista, 1 na ficha | 1 nos dois |

Teste: `tests/unit/cacada-precos-pg.test.ts` (rotas reais no PostgreSQL).

## O que confere depois de publicar

- Os números de Retornos previstos podem baixar: saem os clientes com contrato ativo.
- Orçamento já salvo com item a R$ 0,00 por causa do T1 não muda sozinho. Abrir o orçamento e digitar o preço.

## Lido e sem defeito

Numeração, garantia, horário comercial, cumprimento de prazos, contratos ligados à tabela, notificações do sino, anexos e histórico do local, e as rotas de Configurações (permissão, módulo desligado e validação).
