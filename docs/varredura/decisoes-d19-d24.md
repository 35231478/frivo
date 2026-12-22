# Decisões D-19 a D-24 (22/12)

Respostas do Edione às decisões abertas na caça de obras e PMOC grande (PR #1393). Testado na base de QA e em PostgreSQL de teste.

| Nº | Decisão | Como ficou |
|----|---------|------------|
| D-19 | Trocar o técnico do PMOC: perguntar com a caixa marcada e o número de OS não iniciadas | No plano e no item do cronograma, logo abaixo de "Quem executa": "Levar para as N OS futuras não iniciadas", já marcada. Só mudam as OS que estão com o executor anterior ou sem ninguém; a escolhida à mão e a iniciada ficam. Histórico na OS e no plano. |
| D-20 | Enfileirar pela duração, respeitando a jornada e passando para o próximo dia útil | Ao gerar, as visitas do mesmo técnico no mesmo dia vão uma depois da outra, a partir da hora padrão, pela duração (sem duração, 60 min), dentro do horário comercial da empresa. O que não cabe vai para o próximo dia com expediente, com o motivo no histórico da OS. Conta o que o técnico já tem marcado. |
| D-21 | Portal: o usuário de um local vê o documento do plano que cobre equipamentos do local dele, e só isso | Em Documentos, cartão do plano com o nome do local dele e o botão "Documento do plano". Sem OS, sem ART e sem o Início. |
| D-22 | Obra entregue ou cancelada: perguntar com a caixa marcada e o número de OS | "Cancelar as N OS futuras não iniciadas", já marcada, na janela de cancelar e na de entregar (sem termo e anexando o termo). |
| D-23 | Trocar a equipe ou o técnico da etapa: perguntar com a caixa marcada | Na gaveta da etapa, abaixo de "Quem executa": "Aplicar às N OS futuras não iniciadas". Pede também OS › Editar. |
| D-24 | Medição de período futuro: avisar e deixar seguir | Aviso "O período começa em dd/mm/aaaa, depois de hoje. Confira se o contrato prevê faturar antes." ao criar, no detalhe e ao aprovar; ao faturar, pede confirmação. Nada é recusado. |

## Como conferir

| Nº | Passos | Resultado |
|----|--------|-----------|
| D-19 | PMOC publicado com Rita; uma OS passada à mão para Beto; trocar para Lia | A caixa diz 7 de 8. Salvo, 7 OS com Lia, a do Beto fica. Voltar para Rita devolve as 7. Sem a caixa, nada muda. |
| D-19 | Item do cronograma: trocar para a equipe Norte | As OS do item com Lia (líder) e Beto. Voltar para o padrão do plano tira a equipe das visitas. |
| D-20 | 4 locais do mesmo técnico no dia 25 | 08:00, 09:00, 10:00 e 11:00, na ordem dos locais. |
| D-20 | O técnico com o dia 25 tomado das 08:00 às 16:00 | 16:00 e 17:00 no dia 25; as outras duas no dia 26, às 08:00 e às 09:00. "Reagendar" não as puxa de volta. |
| D-21 | Plano gravado na Unidade 01 com equipamento na Unidade 03; usuário só da Unidade 03 | O documento abre. A ART e as OS do plano não aparecem. Usuário da Unidade 04 (sem equipamento no plano): nada. |
| D-22 | Obra com 6 OS, uma iniciada; cancelar | A caixa diz 5. Confirmado, 5 canceladas com o motivo da obra; a iniciada fica. |
| D-23 | Etapa da equipe Norte; uma OS iniciada e uma passada à mão; trocar para a Sul | A caixa diz 4. Salvo, 4 OS com Rita e Caio. Sem OS › Editar, a caixa não aparece e nada muda. |
| D-24 | Nova medição de março em fevereiro | Aviso amarelo. Criar, aprovar e faturar seguem. |

## Observações

- D-20: a OS que passou para o dia seguinte guarda, na execução do plano, o dia do cronograma. O "Reagendar" a trata como
  OS em outro dia e não a puxa de volta; a prévia diz "OS em outro dia (à mão ou pela jornada) fica como está".
- D-20: o tipo de OS não tem duração cadastrada; a fila usa a da visita, e 60 min quando ela não tem.
- D-22: em "Enviar o termo para assinatura" a obra só fica entregue quando o cliente assina. A caixa não aparece nesse
  caminho; as OS futuras saem pela aba OS (Cancelar OS futuras).
- D-21: a regra vale só para o documento. O arquivo da ART e as OS seguem pelo local do plano; o cartão mostra o número
  da ART na linha do responsável técnico, como no próprio documento.

## Testes

`tests/unit/decisoes-d19-d24.test.ts` (regras e telas), `tests/unit/decisoes-pmoc-d19-d21-pg.test.ts` e
`tests/unit/decisoes-obra-d22-d23-pg.test.ts` (rotas reais em PostgreSQL).

## Prints

Em `docs/varredura/prints/cobertura-operacional/`, 1440 e 390, base de QA:

- D-19: `d19-pmoc-caixa`, `d19-pmoc-item-caixa`. O plano de 12 locais com o Thiago: 144 OS.
- D-20: `d20-agenda-fila`, `d20-pmoc-cronograma`. Plano novo de 12 locais para o Thiago no dia 25/01/2027: 10 visitas das 08:00 às
  17:00 e 2 no dia 26.
- D-21: `d21-portal-documento`. Usuário só da Unidade 03; o documento abre em PDF.
- D-22: `d22-obra-entregar`, `d22-obra-cancelar`. OBR-5: 24 OS.
- D-23: `d23-etapa-caixa`. Instalação das máquinas para a Equipe Preventiva: 9 OS.
- D-24: `d24-medicao-aviso`, `d24-medicao-nova`.
