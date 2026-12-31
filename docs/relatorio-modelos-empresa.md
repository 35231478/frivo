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

## Banco

`prisma/sql/2027-07-26_relatorio_modelos.sql`, só de acréscimo. As colunas `exige_rt` e `rt_*` entram no mesmo arquivo e
servem à revisão do responsável técnico, em PR próprio.
