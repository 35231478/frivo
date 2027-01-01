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

## Telas

- **Configurações › Impressão da OS:** cartão "Modelos de relatório" e, por tipo de OS, modelo, formato e fotos.
- **Ficha do cliente › Informações adicionais:** campo "Modelo de relatório".

## Banco

`prisma/sql/2027-07-26_relatorio_modelos.sql`, só de acréscimo. As colunas `exige_rt` e `rt_*` entram no mesmo arquivo e
servem à revisão do responsável técnico, em PR próprio.
