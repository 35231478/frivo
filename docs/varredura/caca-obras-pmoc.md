# Obras e PMOC grande pelo escritório (22/12)

Continuação de `docs/varredura/caca-carga-agenda.md` (PR #1379). Base: banco local de QA (empresa "Polar"), build de
produção, 1440 e 390. Em cada fluxo: fazer, desfazer, repetir, dois pedidos ao mesmo tempo e conferir Agenda, Linha do
tempo, app do técnico, financeiro e portal.

## Obra de 6 meses

OBR-5 "OBR carga 6 meses", Clínica Vitta Matriz, 04/01 a 30/06/2027, R$ 600.000. Etapas: Infraestrutura (Equipe Grandes
Sistemas), Máquinas (Equipe Corretiva), Elétrica (Equipe Preventiva), Partida (técnico) e Mobilização (para ter campo hoje).

| Fluxo | Resultado |
|-------|-----------|
| Gerar OS | 23 OS; gerar duas vezes ao mesmo tempo não duplica. A OS leva o líder da equipe e o outro membro. |
| Agenda | Janeiro/2027 mostra as 4 OS da obra no mês, igual ao banco. |
| Medições (retenção 5%, vencimento 15 dias) | Aprovar gera a conta a receber; aprovar duas vezes: um 200 e um 409. Cancelar a medição faturada cancela a conta. Refeita: medido R$ 180.000, retido R$ 9.000, faturado R$ 171.000; contas a receber e portal com os mesmos valores. |
| Aditivo de prazo | Aprovar leva o fim para 30/07/2027; cancelar volta para 30/06; refazer volta para 30/07. Aprovar duas vezes: um 200 e um 409. |
| Material | Pedir compra dos faltantes duas vezes: PCI-1 e "nada" na segunda. Separar e devolver: estoque 120 → 20 → 120; devolver duas vezes: um 200 e um 400 "Devolução já feita". |
| Diário com fotos | 2 fotos e a anotação no diário e no link público do relatório com a opção Diário. |
| Entrega e garantia | Pendência aberta trava a entrega (409); entregar duas vezes: um 200 e um 409. Reabrir limpa a entrega; entregar de novo grava a garantia de 18 meses. |
| Cancelar OS futuras | Cancelar as futuras da etapa e gerar de novo recria as 5 OS. |
| 390 | Só a barra de abas passa da largura, e ela rola de lado. Sem erro de console. |

Não exercitado: o recebimento da compra por nota (PCI-1 até a nota lançada). A execução em campo foi simulada no banco.

## PMOC de 200 equipamentos em 12 locais

"PMOC 2027 — Clínica Vitta (12 locais)", 01/01 a 31/12/2027, 12 locais e 200 equipamentos, item mensal no dia 10.

| Fluxo | Resultado |
|-------|-----------|
| Publicar (gerar o ano) | 144 OS (12 por mês) e 2400 execuções em cerca de 1,8 s. |
| Abrir as telas | Lista 0,44 s; plano 0,26 s; abas cerca de 1,5 s; Agenda 0,30 s; Linha do tempo 0,19 s; Mapa 0,18 s; app 0,35 s; portal de 0,2 a 0,75 s. |
| Dia cheio (10/02) | Agenda: 3 cartões e "+10 mais" (13); Linha do tempo "13 atividades"; Mapa "Atividades do dia · 13"; app do técnico 13. |
| Trocar técnico | Executor do plano e do item trocados e "Reagendar": as 144 OS continuam com o técnico antigo. Vira a D-19. |
| Pular maio | Cancelar as 12 OS de maio: 0 de 12, mesmo depois de "Reagendar" e de salvar. Reabrir volta a 12 OS e 2400 execuções. Feito duas vezes. |
| Equipamento novo | Entrou nas 12 OS do local: 2412 execuções. Inativar avisa "Sai de 12 OS futuras" e volta a 2400. Reativar recoloca pelo PR #1379. |
| Relatórios | Documento anual: 27 páginas, 201 equipamentos, 0,8 s. Link público: PDF em 0,2 s. O mensal pela tela só aceita até o mês atual. |
| Portal | Equipamentos: "PMOC em dia 208 de 208", 209 com o novo. Documentos: PMOC com responsável técnico e ART. |
| Financeiro | O plano não tem contrato nem cobrança: nada a conferir. |

## Achados

| Nº | Tela | Defeito | Situação |
|----|------|---------|----------|
| VO-46 | Obra › Diário | Duas pessoas salvando a anotação do mesmo dia: a segunda apagava o texto da primeira sem aviso | Corrigido |
| VO-60 | PMOC › Histórico | Dois "Publicar" ao mesmo tempo registravam "Plano publicado" duas vezes | Corrigido |
| VO-61 | Documento do PMOC | A capa diz "Local: Unidade 01" num plano de 12 locais | Em PR aberto (#1365); não mexido |

### VO-46: anotação do diário apagada por outra pessoa

- **Como reproduzir (master):** A e B abrem "Editar anotação" de 22/12 na mesma obra. B salva. A salva e vê "Diário
  anotado."; o texto de B some sem aviso.
- **Causa:** `anotarDia` gravava sem conferir a versão que a tela abriu.
- **Correção:** a tela manda a versão da anotação que abriu; o servidor trava a obra e o dia e responde 409 "Outra pessoa
  alterou a anotação deste dia. Feche e abra de novo para ver a versão atual." quando ela mudou.
- **Prints:** `vo46-diario-dois-usuarios-{antes,depois}-{1440,390}.png`.

### VO-60: "Plano publicado" duas vezes no histórico

- **Como reproduzir (master):** plano em rascunho; dois "Publicar" ao mesmo tempo (duplo clique ou duas abas). As OS não
  duplicam, mas o histórico registra "Plano publicado" duas vezes.
- **Causa:** os dois pedidos liam "Rascunho" antes de gravar, e o histórico dependia dessa leitura.
- **Correção:** a troca de situação só vale para quem a encontrou na situação antiga; só esse registra o histórico e o
  aviso de outro plano no mesmo local.
- **Prints:** `vo60-pmoc-historico-{antes,depois}-{1440,390}.png`.

### VO-61: capa do documento com um local só

- **Correção sugerida** (em `lib/pmoc-documento.ts`, no #1365): com equipamentos ativos em mais de um local, mostrar
  "Locais: Unidade 01 — Setor Bueno e mais 11 (ver Equipamentos cobertos)".

## Decisões para o Edione

| Nº | Assunto | Recomendação |
|----|---------|--------------|
| D-19 | Trocar o técnico do PMOC não muda as OS já geradas | Perguntar, com a caixa marcada, "Levar para as N OS futuras não iniciadas a partir de [mês]". Só mudam as OS que estão com o técnico anterior do plano. |
| D-20 | O ano põe as 12 visitas do mesmo técnico no mesmo dia às 08:00, empilhadas | Enfileirar as visitas do mesmo técnico no dia pela duração, ou dividir os locais entre dias do mês. |
| D-21 | Usuário de um local no portal vê "PMOC em dia" mas não vê o documento | Mostrar o documento do plano que cobre equipamentos do local dele. |
| D-22 | Obra entregue ou cancelada com OS futuras abertas, que seguem na Agenda, no app e no portal | Ao entregar ou cancelar, perguntar, com a caixa marcada, "Cancelar as N OS futuras não iniciadas". |
| D-23 | Trocar a equipe ou o técnico da etapa só vale para OS novas | Perguntar "Aplicar às N OS futuras não iniciadas", como na D-18. A tela está no PR #1274. |
| D-24 | Medição de período que ainda não começou é aprovada e faturada | Recusar, ou avisar, quando o período da medição começa depois de hoje, como o diário faz com dia futuro. |

## Observações

- Linha do tempo do PMOC: as 12 barras dizem só "Clínica Vitta", sem o local. O rótulo está em `linha-do-tempo.tsx`,
  que muda no #1379.
- Relatório mensal: maio pulado aparece "Não realizada: OS cancelada" sem o motivo digitado (arquivo no #1365).

## Testes

`tests/unit/varredura-obra-6-meses.test.ts`, `tests/unit/varredura-pmoc-200.test.ts`, `projetos-diario*` e `pmoc-b1-pg`,
`pmoc-etapa1-pg` no PostgreSQL local. Prints em `docs/varredura/prints/cobertura-operacional/`, só da base de QA.

Prints das telas (1440 e 390): `obra6m-{etapas,medicoes,diario,entrega,os,financeiro}-*.png`, `obra6m-portal-1440.png`,
`pmoc200-{lista,agenda,linha,mapa}-*.png` e `pmoc200-cronograma-1440.png`.
