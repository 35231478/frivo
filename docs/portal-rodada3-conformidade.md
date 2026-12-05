# Portal do cliente, rodada 3, PR 3: PMOC em dia e relatório mensal do contrato

Itens 5 e 6 da rodada (aprovada pelo Edione em 04/12/2026), com o padrão visual (item 7) nas telas tocadas.

## O que muda

### Equipamentos e Início: a língua da conformidade

- Topo de Equipamentos e bloco Equipamentos do Início: **PMOC em dia: 6 de 8** e **Próxima preventiva 12/12/2026**.
- Situação de cada equipamento do PMOC:
  - **Em dia**: nenhuma preventiva pendente fora do prazo.
  - **Preventiva de novembro, reagendada para 12/12**: fora do prazo, com nova data.
  - **A agendar**, com a linha de apoio "Preventiva de novembro": fora do prazo, sem data que ainda vem.
  - Linha de apoio com o motivo quando a gestão marcou o atraso como causa do cliente:
    - "Aguardando liberação do local" (acesso negado);
    - "Aguardando responsável no local" (cliente ausente);
    - "Aguardando peça do cliente";
    - "Aguardando o cliente" (outros).
- Atraso nunca escondido e nunca o vermelho "Atrasada": âmbar para Reagendada e A agendar, verde para Em dia.
- Chips de filtro: A agendar, Reagendada, Com ocorrência aberta, Em dia. No celular, quebram em mais de uma linha (rolando para o lado, o terceiro ficava cortado).
- Próxima prevista no detalhe do equipamento: sem vermelho; "A agendar" no equipamento do PMOC sem data.
- Início, no celular: a situação embaixo do nome (à direita, espremia o nome).
- Lista de Equipamentos (revisão de 05/12):
  - sem a frase de subtítulo, só o título;
  - no cartão do celular, o local e o tipo sem "·", com o tipo em cinza mais claro;
  - sem data, a linha "Última manutenção" não aparece (nada de "Última manutenção —");
  - setor e ambiente com "›" (o separador de hierarquia do escritório), no lugar do "·";
  - agrupado por local: "Sede 2", sem "·".

### Regra da preventiva (lib/portal/conformidade.ts, pura)

| Situação | Critério |
|---|---|
| Prazo | último dia do mês de competência (`PmocExecucao.periodo`) mais a tolerância da empresa |
| Feita | equipamento marcado como feito na OS da execução, ou OS concluída com o equipamento |
| Feita fora do mês | feita depois do prazo (só no relatório) |
| Prevista | ainda no prazo, não feita |
| Reagendada | fora do prazo, OS aberta com data de hoje em diante |
| A agendar | fora do prazo, sem OS, OS cancelada ou data já passada |
| Cancelada | OS cancelada ainda no prazo (não pesa) |

- Equipamento: vale a preventiva fora do prazo mais antiga.
- Preventiva atrasada coberta por uma preventiva posterior feita no mesmo equipamento: deixa de pesar.
- Denominador do "PMOC em dia": equipamentos com execução em plano publicado do cliente (na demo, 8 dos 16).
- Visita fora do PMOC com data passada e ainda aberta: "A agendar".

### Tolerância por empresa

- Configurações › Portal do cliente › **Tolerância da preventiva do PMOC (dias)**, de 0 a 31.
- Padrão 0: preventiva feita dentro do mês de competência conta como em dia.
- Coluna nova `configuracoes.preventiva_tolerancia_dias` (SQL abaixo).

### Relatório mensal do contrato em PDF

- Portal › Documentos › **Relatório mensal do contrato**: um contrato por linha, mês e **Baixar PDF**.
  - Meses: do início do contrato até hoje (ou o fim da vigência), o mais novo primeiro, no máximo 24.
  - Mês já escolhido: o último mês fechado.
  - Só com o módulo Contratos e a permissão "Ver documentos".
- Rota `GET /api/portal/contratos/[id]/relatorio-mensal?mes=AAAA-MM`: 401 sem sessão, 403 sem permissão, 404 contrato de outro cliente ou empresa, 400 mês fora da vigência.
- Gerador: `lib/pdf/desenho` (o mesmo dos PDFs do PMOC e do orçamento).
- Conteúdo:
  - Identificação: cliente, contrato, vigência, plano, responsável técnico e ART (quando há), mês de referência, situação em (data de emissão).
  - Responsável técnico e ART, do cadastro único de ARTs:
    - vale a linha aberta da ART no contrato (`ArtItem` com o contrato, não encerrada); sem ela, a ART de um plano ligado ao contrato;
    - só ART não encerrada, da empresa e do cliente;
    - "Responsável técnico": nome e registro (o registro da ART; sem ele, o CREA do técnico, com o prefixo de `registroRt`);
    - "ART": número e "Validade 06/02/2027" (na múltipla, a validade da linha, como o espelho do contrato);
    - sem ART ligada, os dois campos não aparecem.
  - Números: PMOC em dia, Preventivas do mês feitas, Chamados no prazo, Próxima preventiva. Sem dado: rótulo, nunca traço.
    - Chamados no prazo: "Sem chamados" sem chamado no mês; "Sem prazo definido" com chamado e nenhum prazo medido ("Sem medição" lembrava a medição financeira).
  - 1. Preventivas do mês: equipamento e TAG, local, serviço, OS, situação.
  - 2. Preventivas de meses anteriores fora do prazo (só quando há).
  - Chamados do mês: OS do contrato fora do PMOC abertas, criadas ou concluídas no mês, com o cumprimento de prazo de `relatorioCumprimento`.
  - Como ler este relatório: a legenda, com a data do prazo do mês.
- Planos do relatório: só os ligados ao contrato por `Pmoc.contratoId` (a mesma ligação do Relatório de manutenções, decisão C.2).

## O que já existia e foi reaproveitado

- `atrasoPorCausaDoCliente` (lib/os/prazo-execucao), pela porta única em lib/prazos/cumprimento (`motivoDaCausaDoCliente`).
- `relatorioCumprimento` (lib/prazos/cumprimento) para "Chamados no prazo".
- `guardaPortalDocumentos` (lib/pmoc-portal-rotas), agora com o módulo da rota ("pmoc" por padrão, "contratos" no relatório).
- `respostaPdfArquivo`, `Desenho`, `PontoEstado`, `PortalSecao`, `PortalLinha`.

## SQL de produção (aditivo, idempotente; já aplicado em produção)

Arquivo `prisma/sql/2027-04-09_preventiva_tolerancia.sql`.

```sql
BEGIN;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "preventiva_tolerancia_dias" INTEGER NOT NULL DEFAULT 0;
COMMIT;
```

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-09_preventiva_tolerancia.sql
```

Teste `tests/unit/sql-preventiva-tolerancia.test.ts`: roda duas vezes num PostgreSQL descartável, a configuração existente fica com 0, `prisma migrate diff` vazio.

## Pontas soltas

1. **Plano sem contrato**: o relatório mensal só lê planos com `contrato_id`. Na Termofrio, 2 de 57 planos estão sem contrato (tratado pelo Edione). Na demo o plano da Clínica Vitta não tinha; ligado só no banco local para os prints.
2. **Fiscal do contrato**: o contrato não tem campo de fiscal; o PDF sai sem destinatário (o responsável técnico e a ART já aparecem).
3. **Escritório sem download**: o relatório mensal só sai pelo portal. Botão no contrato do escritório fica para outro PR.
4. **Rodapé do PDF**: "Documento eletrônico — Frivo" com travessão, do `Desenho` compartilhado com os outros PDFs. Não mexido aqui: vai para a leva de pontas soltas do escritório.
5. **Preventiva do mês corrente com dia sugerido já passado** (OS-1263, 28/11, competência dezembro): o equipamento segue Em dia até o fim do mês, e a Próxima preventiva pula para a seguinte. Em Próximas visitas a mesma OS aparece como "A reagendar" (regra do PR 1).
6. **Dois relatórios mensais por contrato**: o HTML da medição (`lib/relatorio-mensal-contrato.ts`, D1) e este PDF. Vale decidir se o D1 passa a usar este.
7. **Relatório mensal do PMOC por plano** (C4) continua no escritório; este é por contrato.
8. **Nome do equipamento com travessão** vindo do cadastro ("Split Hi-Wall (parede) Frescor — 18.000"): o PDF tira o travessão; a lista do portal mostra o nome como cadastrado.
9. **Ordenação de Visitas programadas** (do PR 2) continua aberta.
10. **Tabela de Equipamentos no desktop**: a linha de apoio do nome ainda junta "Modelo · TAG · Etiqueta" com "·", e as células vazias mostram "—". Não mexido (fora do pedido da revisão).
11. **ARTs na seção ARTs de Documentos** do portal: lê o espelho do contrato (`contratos.art_numero`), não o cadastro único. O PDF já lê o cadastro único.

## Prints

`docs/prints/portal-rodada3-conformidade/`, antes e depois, desktop 1366 e iPhone 390. Banco local de demonstração, hoje 04/12/2026 (Brasília).

| Arquivo | Tela |
|---|---|
| 30-inicio | Início |
| 31-equipamentos | Equipamentos |
| 32-equipamento-reagendado | Split consultório 1: preventiva de novembro reagendada para 12/12 |
| 33-equipamento-aguardando-cliente | Split consultório 2: a agendar, aguardando liberação do local |
| 34-documentos | Documentos com o relatório mensal |
| 35-config-tolerancia | Configurações › Portal do cliente |
| depois-36-relatorio-mensal-pdf-1 e -2 | O PDF de novembro de 2026 do contrato CT-38 |

Dados da demo (só no banco local):
- plano ligado ao CT-38;
- novembro de dois equipamentos tirado da OS-1262 e posto na OS-1276 (12/12) e na OS-1277 (24/11, atraso do cliente, acesso negado);
- ART-1020039 no cadastro único, ligada ao CT-38, RT Eng. Paula Rezende, validade 06/02/2027.
