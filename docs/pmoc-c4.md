# PMOC C4 — relatório mensal do plano para o cliente

Item C4 da proposta aprovada (lacuna **b**). O cliente passa a receber, mês a mês, o que foi feito no plano dele:

- as manutenções do mês, equipamento por equipamento;
- quem atendeu e quando;
- a observação do técnico;
- as ocorrências;
- o que ficou pendente.

O relatório é gerado na hora e enviado pelo mesmo **"Enviar ao cliente"**. Não há tela nova nem SQL (🟢).

O C4 não mexe no portal nem no QR, que são o C1 e o C2, feitos em paralelo noutra nuvem, e não cria tabela de laudo (C3).

## O relatório (`lib/pmoc-relatorio-mensal.ts`, PDF em `lib/pmoc-relatorio-mensal-pdf.ts`)

- **Folha de rosto:**
  - a empresa, com a logo quando há;
  - "Relatório mensal do PMOC" e o mês;
  - cliente, unidade, endereço, plano, vigência, Responsável Técnico com o registro, e ART;
  - quatro números: previstas, realizadas, atrasadas e cumprido;
  - a frase do mês, por exemplo "Em novembro de 2026, 2 manutenções no cronograma: 2 atrasadas (0% das que já venceram)";
  - o acumulado desde o início do plano.
  - Plano expirado: o aviso "Vigência encerrada em …" aparece no topo, em vermelho.
- **1. Manutenções do mês** (folha deitada): data, equipamento, serviço, OS, situação e "Atendimento e observação".
  - O atendimento aparece como "Atendido em 25/02/2027 por Rita…", seguido da observação do técnico sobre aquele equipamento.
  - O que não foi feito mostra só a observação, se houver, por exemplo "sala trancada".
- **2. Ocorrências:** as registradas no mês, e, separadas, as de antes que ainda não foram resolvidas.
- **3. Pendências de meses anteriores:** as manutenções atrasadas ou não realizadas, com a OS e o motivo.

A situação de cada manutenção segue a mesma regra do planejado × executado do B-2 (`lib/pmoc-cumprimento`).

- O cancelado antes da data não conta como previsto.
- O mês corrente mostra o que já venceu e o que ainda vem.
- Como o relatório é gerado na hora, ele mostra o que está registrado quando o cliente abre o link. Se o técnico atendeu depois, o relatório já mostra.

## Onde ele está

- **Rota interna:** `GET /api/pmocs/[id]/relatorio-mensal?mes=AAAA-MM`, para quem vê o PMOC; `&inline=1` abre no navegador.
- **Link público:** `/relatorio/pmoc/<token>/<AAAA-MM>`, ao lado do link do documento. Usa o mesmo token e segue as mesmas regras:
  - abre sem login;
  - só com o plano publicado e ativo;
  - só para um mês da vigência que já começou;
  - fora disso, responde "Relatório indisponível".
- **Meses disponíveis:** do mês de início do plano até o mês atual, ou até o mês da expiração se o plano já acabou. O mês que ainda não começou não tem relatório.

## O envio, um jeito só

No **"Enviar ao cliente"** entrou o campo **"O que enviar"**, com "Documento do plano" (o padrão) ou "Relatório de Novembro de 2026", "Relatório de Outubro de 2026" e assim por diante.

- **Os canais** são os mesmos: WhatsApp, e-mail e copiar link.
- **"Ver o PDF"** abre o que está escolhido antes de mandar.
- **A mensagem do WhatsApp:** "Segue o relatório de novembro de 2026 do PMOC X: as manutenções do mês, as ocorrências e as pendências."
- **O e-mail** usa o modelo novo **"Relatório mensal do PMOC"** (`PMOC_RELATORIO_MENSAL`). Como os outros modelos, a empresa pode personalizar.
- **No histórico do plano:** "Relatório de novembro de 2026 enviado por WhatsApp" ou "por e-mail", ou "Link do relatório de novembro de 2026 copiado".
- **Sem mês escolhido**, o pedido e tudo o mais é exatamente como antes do C4.

## Testes

- `tests/unit/pmoc-c4.test.ts` (11 testes, puros):
  - os meses, o mês válido, os rótulos e o fim do mês, incluindo ano bissexto;
  - o modelo: atendimento no dia do Brasil, observação, acumulado, pendências de antes, ocorrências do mês e abertas, cancelado antes da data, vigência encerrada;
  - o PDF;
  - a mensagem, o histórico e o caminho público.
- `tests/unit/pmoc-c4-pg.test.ts` (3 testes, PostgreSQL real):
  - a rota interna, com o mês fora da vigência e o pedido de outra empresa;
  - o envio por WhatsApp e o link público, inclusive com mês inválido, token errado, plano inativo e rascunho;
  - o envio por e-mail com o modelo e o mês, e o mês inválido no campo.
- `tests/unit/pmoc-c4-ui.test.ts` (4 testes, tela):
  - os meses no "O que enviar";
  - "Ver o PDF";
  - o mês no pedido, e sem mês o pedido de sempre;
  - o plano que ainda não começou.
- **Mutação:** 33 mutantes; 4 sobraram e viraram prova, e os 3 vivos são equivalentes:
  - **As provas:**
    - "Atendido" só aparece com a manutenção realizada;
    - o acumulado não conta os meses seguintes;
    - a atividade cancelada não entra;
    - a marcação desfeita não vira atendimento.
  - **Os equivalentes:**
    - a checagem do formato do mês já está garantida pela lista de meses, então saiu do código;
    - o filtro das OS do mês na leitura só poupa banco;
    - a checagem do formato do token no link público é uma defesa barata: o token errado já não encontra plano.

## Prints

Os prints usam dados fictícios do banco local: o mesmo plano recuado do B-2, com uma observação do técnico e uma ocorrência em novembro.

- **Onde estão:** `docs/prints/pmoc-c4/antes` e `docs/prints/pmoc-c4/depois`.
- **O que mostram:**
  - o "Enviar ao cliente" em 1366, 390 e 360 px;
  - o "O que enviar" com um mês escolhido;
  - as páginas do relatório de setembro (um equipamento atendido, com quem, quando e a observação; o outro atrasado) e de novembro (os dois atrasados, a observação do técnico, a ocorrência do mês e as pendências de setembro e outubro).
