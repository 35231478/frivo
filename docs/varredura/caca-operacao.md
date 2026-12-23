# Caça aos defeitos do operacional: o PR que acumula (a partir de 22/12)

Continuação de `docs/varredura/cobertura-operacional.md`. Os achados VO-31 a VO-35 estão nos PRs #1274, #1283 e #1293 e no mapa daquele arquivo. A partir de agora, os achados entram neste PR único e ficam anotados aqui. Quando o #1274 entrar na master, esta lista passa para o mapa e este arquivo sai.

Só a base de QA local foi usada, com o build de produção (`next start`) e as pessoas `marina@` (administrador) e `rafael@` (técnico). Os prints do Field serviram só de referência e não entram no repositório.

## Achados

| # | Gravidade | Onde | Defeito | Como reproduzir | Correção |
|---|---|---|---|---|---|
| VO-36 | Alta | Escritório sem sinal | A tela que ainda não estava guardada no aparelho, e também `/`, davam o erro do navegador em vez da página "Sem conexão". O `handlerDidError` que o next-pwa põe nas regras chega ao `sw.js` chamando `_async_to_generator` e `_ts_generator`, que não existem lá (ReferenceError). A regra `start-url` tinha o mesmo defeito | Build de produção com o service worker ativo: tirar a internet e abrir `/estoque` ou `/` | Plugin próprio, sem `async`, em toda regra com opções; `cacheStartUrl` e `dynamicStartUrl` desligados. Teste: `varredura-sem-internet.test.ts` |
| VO-37 | Média | Atividades (busca "Número") e Agenda (filtro "Número") | A OS aberta por chamado (portal, QR, WhatsApp) tem o número do chamado; a lista de OS acha por ele, Atividades e Agenda não. Atividades mostra justamente esse número na coluna, mas a busca por ele dava zero | Base de QA: a OS-1256 com o chamado CH-900. Atividades `?numero=CH-900` mostrava 0; Agenda de dezembro com Número = CH-900 mostrava "0 de 47" | Os dois procuram no número da OS e no do chamado. Em Atividades, num `AND`, para não trocar o `OR` do escopo "Ver só os próprios". Teste: `varredura-numero-chamado.test.ts` |

## O que foi varrido sem defeito (22/12)

| Área | O que foi conferido |
|---|---|
| Atividades | O total da tela bate com o banco em todas as situações (98, 42, 55, 1 e 0). "Ver hoje", período e "Atrasadas" batem no horário de Brasília (1, 1, 2, 2 e 17). A planilha leva os filtros. O Editar abre a OS por cima e o X volta com o filtro e a ordem |
| Equipes (gaveta em Colaboradores) | 3 equipes e 1 pessoa sem equipe, o mesmo do banco. "Nova equipe" com duplo clique em "Salvar composição" cria uma só. Ao reabrir, a composição continua lá. Inativar pede confirmação e grava. Em 390, sem rolagem lateral |
| Agenda | O total do mês bate com o banco (47 OS; concluídas, 18). Os filtros por situação e por técnico batem. O arrastar mantém o horário de Brasília e o servidor recusa OS concluída ou cancelada |
| Chamados (solicitações) | O aceite é condicional no servidor: o segundo clique recebe 409 e não duplica a OS |
| Avaliação | A média de satisfação na ficha e na lista de clientes bate com os aceites confirmados (4,6 em 10, 4,5 em 8, 4,4 em 5 e 4,8 em 5) |
| Histórico da OS | Os filtros (Tudo, Atendimento, Valores e Sistema) e "Ver todos os registros (10)" estão certos. A hora sai em Brasília. Em 390, sem rolagem lateral |
| Equipamentos | Editar, salvar e reabrir: nenhum campo de texto se perde. O botão fica travado enquanto salva |
| Contratos | Editar, salvar e reabrir: nenhum campo se perde (data, número e dinheiro recusam letras, como devem) |
| Mapa | Anterior, Próximo e Hoje trocam o dia mesmo com `loading.tsx`, também com cliques rápidos. A hora do "visto há" vem do servidor, então não há diferença de hidratação |
| App do colaborador sem sinal | Com o app já aberto uma vez sob o service worker, a OS de hoje abre sem sinal a partir do aparelho, com o aviso "Sem sinal. O que for gravado fica no aparelho". Sem erro e sem botão morto. Na primeiríssima abertura (o worker ainda não controlava a página), a OS sem sinal cai em "Sem conexão": é o esperado, porque nada foi guardado ainda |
| Frota | A ordenação pelos cabeçalhos funciona no build de produção, mesmo com `loading.tsx` (o VO-07 não aparece aqui). O checklist fica travado enquanto envia |

## Observações que não viraram correção

- O vencimento da ART do contrato fica igual ao fim da vigência quando não é informado. É regra escrita no formulário (`contrato-form.tsx`), não defeito.
- "Ano de fabricação" do equipamento é texto livre: a ficha tira o ano por expressão regular. Aceita "2022 (aprox.)", que é útil.
- É possível arrastar na Agenda uma visita já concluída de uma OS ainda aberta. A API de atividades também deixa mudar a data dela, então é a regra atual, não um furo da Agenda.

- Uma vez, na primeira abertura logo depois de subir o servidor, apareceram React #418 (hidratação) e "Cannot read properties of null (reading 'parentNode')". Em 4 rodadas seguidas (abrir, recarregar, cliques lentos e rápidos no Mapa, login) não voltaram. Fica anotado; sem como reproduzir, não há correção.

## Próximas áreas

App do colaborador: responder um equipamento e Concluir sem sinal, e depois conferir a fila ao voltar o sinal (até aqui foi só abrir a OS sem sinal). Ideia a avaliar: aquecer o `/tecnico` no cache logo que o worker ativa, para a primeira abertura também funcionar sem sinal. Ocorrências e conversas: uma rodada nova. Equipamentos: QR e a ficha do técnico. Mapa: os filtros contra o banco.
