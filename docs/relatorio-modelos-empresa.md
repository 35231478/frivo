# Modelos de relatório da empresa

A empresa cria modelos com nome livre e escolhe o que aparece no relatório da OS. O relatório continua um só por OS,
igual para o cliente e para a empresa.

## Regras

| Assunto | Regra | Onde |
|---|---|---|
| Itens do modelo | Fotos, checklist, leituras do equipamento, materiais e assinatura | `lib/relatorio-os/modelo-empresa.ts › ITENS_MODELO` |
| Qual modelo vale | Do cliente; sem ele, do tipo de OS; sem ele, o padrão da empresa | `modeloDaOs` |
| Padrão da empresa | As seções ligadas em Configurações › Impressão da OS | `configComModelo` |
| Relatório emitido | Guarda o modelo e a configuração do dia em `relatorios_os.modelo_aplicado` e não muda | `lib/relatorio-os/modelo-server.ts` |
| Relatório de antes | Segue a configuração até a empresa salvar outra; nesse momento guarda a que valia | `congelarEmitidos` |
| Cliente da OS trocado | O relatório passa ao modelo do novo cliente | `refazerModeloDaOs` |
| Modelo excluído | O cliente e o tipo de OS voltam ao padrão; o relatório emitido não muda | FK `ON DELETE SET NULL` |
| Formulário Privado | Não entra, em modelo nenhum | regra de sempre |

O modelo só retira do relatório. O dado continua na OS, e a situação do equipamento e as recomendações aparecem mesmo
sem o checklist.

## O que o app pede

O modelo só acrescenta ao tipo de OS, nunca dispensa (`tipoConformeModelo`). O retrato e a fila seguem a mesma regra.

| Item do modelo | No app |
|---|---|
| Checklist e leituras | Já obrigatórios para concluir |
| Materiais | O passo passa a obrigatório; "Não usei material" continua valendo |
| Fotos | Com os dois mínimos do tipo de OS em 0, uma foto de depois por equipamento |
| Assinatura | Depois de concluir, o cartão do cliente avisa que ela aparece no relatório; sem ela, o motivo |

Ficam como estão: o tipo de OS que não usa material, a vistoria (sem antes e depois) e a atividade sem tipo de OS.

## Telas

- **Configurações › Impressão da OS:** cartão "Modelos de relatório" e, por tipo de OS, modelo, formato e fotos.
- **Ficha do cliente › Informações adicionais:** campo "Modelo de relatório".

## Responsável técnico

O modelo com "Exige responsável técnico" só sai para o cliente revisado e assinado por ele.

| Assunto | Regra | Onde |
|---|---|---|
| Quem assina | O responsável técnico do plano PMOC da OS; sem ele, o do contrato; sem ele, o principal da empresa | `lib/relatorio-os/revisao-rt-server.ts › responsavelDaOs` |
| Onde assina | Relatório da OS, botão "Assinar relatório", com o usuário dele e a OS concluída | `components/relatorio/revisao-rt.tsx` |
| Responsável inativo ou sem usuário | A OS avisa e pede para conferir o cadastro do colaborador | `textoDaPendencia` |
| Assinatura usada | A do cadastro do colaborador, guardada no relatório com o nome, o registro e a hora | colunas `rt_*` |
| Antes da assinatura | Link, PDF, impressão, aceite, portal e envio mostram "Relatório em revisão" ou recusam | `aguardaRt` |
| Envio automático | Espera a assinatura e sai depois dela, no horário de mensagens | `api/ordens/[id]/relatorio-rt` |
| Aviso | O responsável técnico recebe um aviso quando a OS é concluída | `notificarRelatorioParaAssinar` |
| O serviço mudou depois | A OS reaberta ou o conteúdo alterado pedem nova assinatura | `marcaDoConteudo` |
| O cadastro mudou depois | Nome do cliente, do equipamento ou do responsável não derruba o assinado | `marcaDoConteudo` |

## Banco

`prisma/sql/2027-07-26_relatorio_modelos.sql`, só de acréscimo.
