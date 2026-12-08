# QA de ponta a ponta — rodadas 1 e 2

Sessão de QA (5ª da varredura). O sistema foi usado como alguém de outra empresa que nunca o viu: cada tela clicada e os fluxos feitos até o fim, conferindo no banco o que chegou.

Os achados das quatro sessões de área (app.md e app-g1 a g4, operacional.md, financeiro-portais-relatorios.md, configuracoes.md) foram lidos antes. O que já estava lá não entra na tabela. Quando o teste mostrou que um desses ainda existe, ele aparece só em "Reconfirmados".

## Ambiente

- **Código:** master f0b2caff, em build de produção (`next build` + `next start`).
- **Depois do teste:** entraram na master os PRs #477, #485, #486 e #487. O diff deles não toca nenhuma tela ou mensagem desta lista.
- **Banco:** PostgreSQL local `frivo_qa`, com schema por `prisma db push` e dados do `scripts/vendas/seed-demo.ts`.
  - Empresa A: Polar Climatização, demonstração.
  - Empresa B: Gelo Sul, criada do zero pela tela /admin/empresas.
  - Nenhum banco de produção e nenhum dado real.
- **Telas:** 1366x768 (desktop) e 390x844 (iPhone 13, com área segura emulada top 47 / bottom 34).
  - O WebKit não está instalado no ambiente, então o mobile rodou em Chromium com a emulação do aparelho.
- **App do técnico:** perfil persistente por usuário, que guarda o progresso do primeiro acesso como um celular real.
  - Câmera falsa do Chromium e geolocalização fixa.
  - "Sem sinal" vem de `context.setOffline(true)`.
- **Varredura automática:**
  - Carga: todas as 150 rotas do escritório e da impressão, nas duas telas. Registra console, erros de página, HTTP ≥ 400, rolagem horizontal, parágrafos longos e emoji.
  - Cliques: até 30 controles por página no desktop. Todo POST/PUT/PATCH/DELETE para /api foi interceptado, então clicar não gravava nada. Mutação sem diálogo antes é marcada como "sem confirmação".
- **Ressalvas:**
  - O ambiente não tem internet. A busca de CEP e o código IBGE (`/api/fiscal/municipio` → 404) falham por isso e não entram como defeito.
  - O gatilho de histórico da assinatura (`prisma/sql/2027-04-12_tecnico_assinatura.sql`) não é criado pelo `db push`. Foi aplicado à mão no banco local; ver QA-02.

**Severidade:**
- **Crítico:** perde dado, vaza dado, trava fluxo ou cobra errado.
- **Alto:** o usuário fica sem saída ou o dado sai errado.
- **Médio:** confunde ou exige contorno.
- **Baixo:** acabamento.

## Resumo

- **Crítico:** nenhum.
  - Isolamento entre empresas e permissões por perfil foram testados por URL direta e pela API (seção "Isolamento e permissões"). Nenhuma rota devolveu nem alterou dado de outra empresa.
  - Por isso esta rodada não tem PR de correção.
- **Alto:** 1 novo (QA-01). Mais 2 Altos de área reconfirmados (g2-01/g2-02 e DOC-32).
- **Médio:** 14 (10 na rodada 1, 4 na rodada 2). **Baixo:** 16 (12 + 4).
- **Fluxos testados até o fim:**
  - (b) orçamento, aprovação por link, OS, agenda, execução no app, conclusão e aceite do cliente;
  - (f) usuários, perfis e isolamento;
  - (g) execução sem internet;
  - (h) até a primeira tela de uma empresa nova;
  - (d) chamado pelo QR e pelo portal até a OS (rodada 2);
  - (e) até a entrada no estoque: nota de compra, produtos, estoque e conta a pagar (rodada 2).
- **Ficam para a rodada 3:**
  - (a) e (c);
  - em (e), separação, uso na OS e devolução: a demonstração não tem OS com material de estoque, então é preciso montar uma pela edição de itens;
  - o fim do (b): relatório, faturamento e recebimento;
  - o fim do (h): a primeira OS concluída da Gelo Sul.

## Defeitos

| Código | Sev. | Tela / rota | Passos | O que acontece | O que deveria | Print | Dono |
|---|---|---|---|---|---|---|---|
| QA-01 | Alto | App › OS › equipamento (/tecnico?ver=os&a=…) | 1) Tipo de OS com fotos antes/depois (Limpeza química, OS-1226 da demo). 2) Abrir um equipamento e tocar "Iniciar limpeza" sem tirar foto de antes. | O botão aceita com 0 fotos de antes. Depois disso a câmera do rodapé só tira "Depois" e não há botão para Antes. O equipamento mostra 20/20 com a barra cheia. O "Concluir atividade" verde leva a "Faltam fotos… Sem permissão para concluir sem as fotos" e "Voltar". A única saída é escondida: tocar numa foto de depois e escolher "Mover para Antes". | "Iniciar limpeza" pede a foto de antes primeiro (ou avisa e deixa pular, se a empresa permitir). Enquanto faltar antes, a câmera oferece Antes, e o equipamento não aparece completo. | qa-01-iniciar-limpeza.jpg, qa-01-limpeza-sem-antes.jpg, qa-01-concluir-sem-antes-depois.jpg, qa-01-concluir-trava.jpg | App |
| QA-02 | Médio | Ambiente / processo (prisma/sql, seed, testes) | Subir um banco por `prisma db push` (CI, ambiente novo, demo) e salvar a assinatura do técnico. | Aparece "Assinatura salva." e `tecnicos.assinaturaUrl` grava, mas `tecnico_assinaturas` fica vazia, porque o histórico vem de um gatilho que só existe no SQL avulso. `temAssinatura` (lib/tecnico/primeiro-acesso-server.ts) lê o histórico, então o primeiro acesso pede a assinatura de novo. Onde o SQL foi aplicado à mão funciona; em banco novo, não. | O histórico é gravado pelo código, como o resto, ou o passo de preparo do banco (seed, CI, criação de ambiente) aplica os SQL de prisma/sql que o código pressupõe. | — | App |
| QA-03 | Médio | Configurações › Usuários › Novo usuário (empresa sem e-mail configurado) | Empresa nova, sem e-mail. Criar um usuário. | O diálogo mostra a etiqueta "Convite enviado" e, logo abaixo, "O e-mail não saiu (E-mail não configurado ou inativo)". | A etiqueta diz o que aconteceu ("Convite criado", "E-mail não enviado"), e o caminho que funciona (copiar link / WhatsApp) vem em primeiro. | qa-03-convite-enviado-sem-email.jpg | Configurações |
| QA-04 | Médio | OS de contrato com valor 0 (/ordens/[id]) | OS-1226 (contrato CT-41, R$ 0,00), concluída e confirmada pelo cliente. Abrir o Resumo e tocar "Gerar medição". | "O QUE FALTA" diz "Gerar a medição para faturar a OS". O botão responde 400 "Nada a faturar: a OS não tem itens executados nem serviços adicionais marcados 'Cobrar' com preço." A pendência não tem como ser resolvida, e a OS fica fora de "Faturada" para sempre. Ainda oferece "Emitir NFS-e" para uma OS de R$ 0. | Sem nada a cobrar, a OS não lista medição como pendência, ou oferece "Encerrar sem faturar". | qa-04-medicao-nada-a-faturar.jpg | Operacional (pendência) / Financeiro (medição) |
| QA-05 | Médio | Primeiro login do administrador de empresa nova | Criar a empresa em /admin/empresas, entrar com o administrador. | Depois de definir a senha, cai no Calendário vazio. A Implantação, que é o passo a passo, só aparece num destaque do Dashboard e em Configurações › Conta, fora do menu principal. | Empresa com implantação aberta entra na Implantação, ou o menu tem a entrada enquanto ela não termina. | qa-fluxo-h-primeiro-acesso.jpg, qa-05-empresa-nova-calendario.jpg | Configurações |
| QA-06 | Médio | /leads-site (perfil Vendas, qualquer empresa) | Entrar como Vendas da Gelo Sul e abrir o menu Comercial. | "Leads do site — leads da calculadora de BTU do site" aparece para todas as empresas, mas os leads da calculadora só vão para a empresa TERMOFRIO_EMPRESA_ID (já anotado em configuracoes.md:964 como origem). Para as outras é uma tela sempre vazia. | A tela só existe para a empresa que tem a calculadora (por configuração), ou cada empresa recebe os seus leads. | qa-06-leads-site.jpg | Configurações |
| QA-07 | Médio | App › OS › Cheguei | Empresa sem e-mail configurado. Técnico toca "Cheguei". | O técnico vê o aviso "Horário registrado. O e-mail de aviso não pôde ser enviado." Offline vem "Sem sinal, o aviso só sai se ele voltar logo." A configuração de e-mail é do escritório, não do técnico. | O técnico vê só "Horário registrado". A falha do aviso ao cliente vai para o escritório (OS / pendências). | — | App |
| QA-08 | Médio | /atendimento (módulo WhatsApp desligado) | Empresa sem WhatsApp. Abrir Atendimento e clicar nos filtros. | A tela inteira aparece (filtros Não lidas, Minhas, Sem dono, Encerradas), cada clique gera 403 em /api/atendimento/conversas, e surge um texto vermelho. | Com o módulo desligado, um estado vazio que leva à configuração (ou a rota fora do menu). | — | Operacional |
| QA-09 | Médio | /orcamentos e /prazos (desktop) | Abrir a página na primeira carga, depois do login. | Uma vez em cada, erro de hidratação React #418, seguido de vários "Cannot read properties of null (reading 'parentNode')". Não repetiu em 12 recargas: intermitente. Parecido com DOC-01 (links públicos), mas em telas do escritório. | Sem erro de hidratação (datas/horas formatadas iguais no servidor e no navegador). | — | Operacional |
| QA-10 | Médio | Desempenho › Configuração › Modo TV | Com o link da TV gerado, tocar "Trocar link". | Gera o link novo na hora, sem perguntar. O anterior para de funcionar e não há desfazer (a TV da empresa sai do ar). | Confirmar antes ("A TV que usa o link atual vai parar"). | — | Configurações |
| QA-11 | Médio | Orçamento aprovado → Gerar OS | ORC-2418 aprovado pelo link → "Gerar OS". | A OS nasce com o tipo genérico "Atendimento". O diálogo não deixa escolher o tipo, e o tipo decide checklist, fotos e materiais no app. | O diálogo pergunta o tipo (sugerindo pelo serviço do orçamento). | qa-fluxo-b-orcamento-aprovado.jpg | Operacional |
| QA-12 | Baixo | Configurações › Implantação | Empresa nova, abrir a Implantação. | O cabeçalho diz "0 de 7 etapas", mas a lista vai até 8 (a etapa opcional 4 também é numerada). "Opcional" aparece 3 vezes. | Número e lista iguais; o opcional sem número ou marcado uma vez. | qa-12-implantacao-etapas.jpg | Configurações |
| QA-13 | Baixo | /admin/empresas › Nova empresa | Salvar com campos inválidos. | Só o primeiro erro aparece, e só depois da ida ao servidor (400). | Validação no campo, todos os erros de uma vez. | — | Configurações |
| QA-14 | Baixo | App › primeiro acesso | Técnico novo entra pela primeira vez, em aparelhos diferentes. | O contador muda entre as telas ("1 de 7", depois "1 de 6", "1 de 5") conforme as permissões e o que já foi feito. | O total é calculado uma vez e não muda no meio. | — | App |
| QA-15 | Baixo | App › OS concluída | OS-1226 depois de concluída. | A aba diz "Fotos 0", e o resumo da conclusão "12 fotos". As fotos dos equipamentos não contam na aba. | O mesmo número nos dois lugares, ou a aba diz que conta só as gerais. | — | App |
| QA-16 | Baixo | App › Materiais / lista da OS | Lançar material na OS-1226. | A opção de equipamento repete o local ("Biblioteca · Biblioteca"). Na lista da OS o local aparece 3 vezes (grupo, local, nome). | O local uma vez. | — | App |
| QA-17 | Baixo | Relatório da OS (escritório e link) | Abrir o relatório da OS-1226. | "OS OS-1226" (prefixo dobrado). "0 resposta(s)" ao lado de "Formulário respondido". | "OS-1226"; a contagem certa ou nenhuma. | — | Financeiro |
| QA-18 | Baixo | Orçamento › detalhe | ORC-2418 depois de "Copiar link". | Mostra "Reenviar por e-mail" sem nunca ter enviado por e-mail. "A faturar \| A faturar" repetido. "Colégio Novo Horizonte — Colégio Novo Horizonte" quando o fantasia é igual à razão social. | "Enviar por e-mail"; o rótulo uma vez; o nome uma vez. | — | Operacional |
| QA-19 | Baixo | POST /api/publico/orcamento/[token]/aprovar | Aprovar com campo faltando. | A resposta traz o detalhe interno do zod (`detalhes.formErrors` / `fieldErrors`). A tela não usa isso. A aprovação dupla é bloqueada, como deve. | Só a mensagem em português. | — | Financeiro |
| QA-20 | Baixo | Seletor de cliente (orçamento, OS) e /clientes/novo | Navegar por teclado / leitor de tela. Abrir /clientes/novo com perfil sem "criar". | O seletor não tem papel combobox/option, e a busca não tem rótulo. /clientes/novo volta calado para a lista. | Papéis ARIA e rótulo. "Sem permissão" como nas outras telas. | — | Configurações (componente busca-select) |
| QA-21 | Baixo | App › Câmera rápida offline → Conferir fotos → Geral da OS | Sem sinal, tirar foto pela câmera rápida e classificar como "Geral da OS". | A foto chega ao escritório com a legenda "Câmera rápida — antes", embora não seja de antes de equipamento nenhum. | Legenda vazia ou "Geral da OS". | qa-fluxo-g-concluida-offline.jpg | App |
| QA-22 | Baixo | App › Concluir atividade | Concluir a OS-1271 sem resumo e sem tocar em "Confirmar o previsto / Não usei material". | Conclui sem perguntar nada dos materiais previstos (1 item). O tipo de OS diz que o material é opcional, mas o previsto fica sem resposta. | Com material previsto, pedir confirmação de uma das duas opções. | qa-fluxo-g-concluida-offline.jpg | App |
| QA-23 | Baixo | Relatório › envio ao cliente | OS-1226 concluída, cliente sem contato marcado para relatório. | O envio é bloqueado com a orientação "Marcar na aba Comunicação", sem levar lá. | Botão que abre o contato do cliente nessa aba. | — | Financeiro |

## Defeitos — rodada 2

| Código | Sev. | Tela / rota | Passos | O que acontece | O que deveria | Print | Dono |
|---|---|---|---|---|---|---|---|
| QA-24 | Médio | OS aberta por chamado (/ordens/[id]) | Abrir chamado pelo QR (/qr/[token]) e outro pelo portal do cliente. Abrir as OS no escritório. | As duas OS mostram "Aberta por Marina Duarte", e o histórico diz "Marina Duarte — Chamado aberto via QR Code". `criado_por_id` é o primeiro gestor da empresa (app/api/qr/[token]/chamado/route.ts:103-145), mesmo quando o chamado do portal traz o `contato_origem_id`. O registro de quem abriu fica errado. | "Aberta por Ana (QR Code)" / "Aberta por Júlia (portal)". O gestor só como dono técnico do registro, sem aparecer como autor. | qa-24-chamado-aberta-por.jpg | Operacional |
| QA-25 | Médio | Página pública do QR › Abrir chamado | Preencher só nome e descrição e enviar. | Aceita sem e-mail e sem telefone. A confirmação diz "A equipe recebe a solicitação e entra em contato pelos dados informados", mas nenhum dado de contato foi informado. | Pedir ao menos um contato (e-mail ou telefone), ou trocar a frase quando não houver. | qa-25-qr-protocolo.jpg | Financeiro (portais e páginas públicas) |
| QA-26 | Médio | /clientes/[id] (consulta) › abas Portal e Comunicação | Cliente sem contato (Clínica Vitta). Abrir a aba Portal ou Comunicação. | O estado vazio "Nenhum contato cadastrado… Cadastrar contatos" tem o botão desativado, porque está dentro do `fieldset disabled` da consulta (components/forms/cliente-form.tsx:737 e :758). Nada diz que é preciso ir em Editar. O mesmo beco aparece no envio do relatório (QA-23, "Marcar na aba Comunicação"). | O botão leva à edição do cliente já na parte de contatos. | — | Operacional |
| QA-27 | Médio | /clientes/[id]/editar › Contatos | Adicionar o contato "Júlia", com e-mail julia.vitta@…, e salvar. Repetir com os mesmos dados. | Grava dois contatos iguais (mesmo nome e mesmo e-mail) no mesmo cliente, sem aviso. A aba Portal passa a oferecer "Dar acesso ao portal" para os dois, com o mesmo e-mail de login. | Avisar ou recusar o contato repetido (mesmo e-mail no mesmo cliente). | — | Operacional |
| QA-28 | Baixo | /clientes/[id]/editar › Portal | Liberar o acesso de um contato. | O contato fica "Aguardando 1º acesso" e o login no portal funciona, mas o cabeçalho continua "Desligado, nenhum contato deste cliente acessa o portal" até recarregar a página. | O cabeçalho atualiza junto. | qa-28-portal-desligado-apos-liberar.jpg | Operacional |
| QA-29 | Baixo | Cadastro de contato | Salvar o nome "Júlia Compras QA". | Grava "Júlia Compras Qa": a capitalização automática desfaz siglas. | Manter maiúsculas que o usuário digitou (ou só capitalizar o que veio todo em minúsculas). | — | Operacional |
| QA-30 | Baixo | Página pública do QR (/qr/[token]) e portal › Abrir chamado | Abrir o QR de um equipamento; abrir o seletor de equipamento do portal. | O QR mostra "Matriz · Recepção · Recepção" e duas linhas com a mesma data ("Próxima prevista 10/12/2026" e "Próxima manutenção 10/12/2026"). O portal lista "Split laboratório (Laboratório · Laboratório)". Mesmo padrão de QA-16. | O local uma vez; a próxima manutenção uma vez. | qa-fluxo-d-portal-chamado.jpg | Financeiro (portais e páginas públicas) |
| QA-31 | Baixo | Cabeçalho da OS | Chamado aberto pelo QR. | A etiqueta diz "Chamado do portal" (o QR grava origem PORTAL_CLIENTE; não existe origem QR). O histórico diz "via QR Code". | A etiqueta segue o histórico ("Chamado pelo QR"). | qa-24-chamado-aberta-por.jpg | Operacional |

## Reconfirmados (já estavam nos documentos de área e continuam na master testada)

| Item | Onde estava | O que foi visto agora |
|---|---|---|
| g2-01 / g2-02 (Alta) | app-g2.md | OS-1226 com os 3 equipamentos feitos (20/20 cada): a aba mostra "Equipamentos 0 de 3" e os chips "Em andamento". |
| DOC-32 / DOC-41 (Alta/Média) | financeiro-portais-relatorios.md | Relatório da OS-1226: período "04/12/2026 → 04/12/2026" e atividade "04/12/2026 às 09:00". A execução foi em 07/12 das 21:14 às 21:30. |
| OS-35 (três "Gerar medição") | operacional.md | Continua. Na OS de R$ 0 piora com QA-04. |
| g1-42 / POR-10 ("by Termofrio") | app-g1.md, financeiro-portais-relatorios.md | Também no rodapé do menu do escritório da Gelo Sul ("frivo by Termofrio"). |

## Fluxos de ponta a ponta

| Fluxo | Resultado | Conferido no banco |
|---|---|---|
| (b) Orçamento → aprovação por link → OS → agenda → execução no app → conclusão → aceite | Passa, com QA-01, QA-11 e QA-15 a QA-18 no caminho. | **ORC-2418** (R$ 952,40, PIX) ficou ENVIADO ao copiar o link e APROVADO pelo link público no celular (nome, CPF, assinatura). A segunda aprovação foi bloqueada. **OS-1271** foi gerada e agendada para a Equipe Preventiva. **OS-1226:** atividade e OS CONCLUIDA; 12 fotos (3 antes, 3 depois, 6 de itens); material "Produto para limpeza química" 2,000; aceite CONFIRMADO por "João Síndico" com assinatura. Prints qa-fluxo-b-*.jpg. |
| (b) fim: relatório → faturamento → recebimento | Rodada 2. O envio do relatório parou em QA-23, e a medição da OS de contrato R$ 0 em QA-04. | — |
| (f) Usuários, perfis, isolamento | Passa (ver abaixo). Teve QA-03 e QA-06. | — |
| (g) Sem internet: chegar, foto, concluir, fechar o app, reabrir sem sinal, sincronizar | Passa: nada perdido, nada duplicado. | **Sem sinal:** a fila ficou com 4 gravações ("1 gravação…" e depois "4"), e o app reaberto sem sinal mostrou "Atividade concluída no aparelho (a enviar)". **Ao voltar o sinal:** 4 POST /api/tecnico/sync com 200; a recarga não reenviou nada. **sync_operacoes:** 4 linhas (avisoCliente, iniciar, fotoOs, concluir). **os_anexos:** 1 foto, 1 client_id. **Atividade e OS-1271:** CONCLUIDA. Prints qa-fluxo-g-*.jpg. |
| (h) Empresa nova do zero | Criada pela tela, administrador entra, usuários criados. A primeira OS concluída fica para a rodada 3. | Teve QA-03, QA-05, QA-12 e QA-13. |
| (d) Chamado pelo QR → OS | Passa, com QA-24, QA-25, QA-30 e QA-31. | O protocolo **CHM-1** virou a **OS-1272** (AGUARDANDO_ATENDIMENTO), com 1 ocorrência (o equipamento é do PMOC). Aparece em "Solicitações pendentes" no Dashboard e na lista de chamados do portal do cliente. Prints qa-25-qr-protocolo.jpg e qa-fluxo-d-portal-lista.jpg. |
| (d) Portal do cliente → chamado → OS | Passa, com QA-24 e QA-26 a QA-28 no caminho do acesso. | **Contato:** criado pela tela e com o portal liberado; senha provisória e troca obrigatória no 1º acesso. **Chamado:** o vazio é recusado ("Descreva o problema com mais detalhes"); **CHM-2** virou a **OS-1273**, com `contato_origem_id` do contato e a linha do tempo no portal (aberto → aceito → agendado → …). Print qa-fluxo-d-portal-chamado.jpg. |
| (e) Nota de compra → produtos → estoque → conta a pagar | Passa até a entrada no estoque. | **Validação:** a NF emitida para outro CNPJ é recusada com mensagem clara. **NF 4800:** importada, os 2 produtos foram criados pela nota, e o status foi para LANCADA. **Estoque:** 2 ENTRADA (1 UN R404A, 6 PC válvula). **Conta a pagar:** CP-637 de R$ 1.453,00 (igual ao total da NF). Separação, uso e devolução ficam para a rodada 3: /estoque/separacao e /estoque/devolucao estão vazias na demonstração. Print qa-fluxo-e-nota-importada.jpg. |

## Isolamento e permissões (sem achado Crítico)

**Duas empresas no mesmo banco** (Polar = A, Gelo Sul = B). Logado como administrador da B:
- **Leitura:** GET em todas as rotas de API com `[id]` usando IDs da A, num total de 102 rotas.
  - 96 responderam 403/404.
  - As 6 que deram 200 filtram por empresaId na consulta (código conferido); nenhuma devolveu dado da A.
- **Mutação:** POST/PUT/PATCH/DELETE com corpo vazio nas mesmas rotas, num total de 182.
  - Nenhum 2xx: 116 deram 404 e 66 deram 400.
  - Os 400 validam o corpo antes de olhar o dono, por isso foram repetidos com corpo válido nas rotas que gravam: OS, atividade, orçamento, cliente, local, equipamento, contrato, fatura, conta a receber, usuário e perfil. Todos deram 404, e o banco da A não mudou.
- **Revisão de código** das rotas sem `exigirPermissao` / `escopoBarra` / `contextoExecucao` / `rotasItem` / `validarRefEmpresa`: nenhuma rota sem empresaId.

**Perfis** (Administrador, Gestor, Financeiro, Vendas, Técnico). Cada perfil abriu por URL direta as 150 rotas do escritório:
- O técnico é mandado para /tecnico em todas.
- Os outros perfis veem "Sem permissão" ou voltam para a lista. O único caso calado é /clientes/novo (QA-20).
- A ART segue "clientes.criar", o que é coerente.
- **API com o perfil errado:** 403 nas rotas de outro módulo, por exemplo Vendas em contas a pagar/receber, perfis e fiscal; Financeiro criando OS ou cliente; Gestor criando perfil; qualquer um fora do dono em /api/admin/empresas.
  - As listas de apoio respondem 200 a quem cria OS ou orçamento, mas só com id e nome, de propósito (GET /api/usuarios e /api/clientes).

**Público:**
- O link de orçamento não aprova duas vezes.

## Excesso na tela (parte 3)

A regra do produto: o desenho explica, não o parágrafo; sem emoji; sem tom de assistente. Lista para os donos decidirem; nada aqui é defeito de funcionamento.

**App do técnico (dono App):**
- OS agendada: "Toque em 'Cheguei' para começar o atendimento." O botão grande já é a instrução.
- Aceite do cliente: "Assine com o dedo, dentro do quadro." e "Ficam registrados o nome, a assinatura…" vêm em duas frases soltas. A segunda cabe no (i).
- Cheguei sem sinal: "Sem sinal, o aviso só sai se ele voltar logo." O técnico não precisa saber do aviso (ver QA-07).

**Escritório (dono Operacional):**
- Gerar OS: "A [ícone] marca o responsável; todos podem executar e concluir a atividade." e "Puxado automaticamente ao escolher quem executa." Os dois cabem no (i).
- Comentários da OS: "Nenhuma mensagem ainda. A conversa é interna: o cliente não vê." aparece duas vezes na mesma tela.
- Orçamento: "Dentro de cada serviço, os materiais dele, sem valor."
- Detalhe da OS: "Status automático (Concluída) — ajustar à mão" fica logo abaixo dos cards, sempre visível.

**Páginas mais carregadas de texto, pelos parágrafos de mais de 90 caracteres na varredura de carga:**
- /financeiro/custo-pessoal e /financeiro/fiscal (Financeiro);
- /ordens/cumprimento (Operacional);
- /desempenho/configuracao (Configurações; o Modo TV tem hint solto, já em configuracoes.md:833);
- /equipamentos/novo e /veiculos/novo (Operacional).

## Varredura automática: o que mais saiu

- **Mobile 390:** nenhuma das 150 rotas tem rolagem horizontal. O único HTTP de erro é o 403 do Atendimento (QA-08).
- **Desktop, cliques:** 111 rotas até aqui; o restante na rodada 2.
  - "Sem confirmação": "Trocar link" do Modo TV (QA-10). Os outros foram salvar/enviar foto, que é o esperado.
  - Controles que não mudaram nada na tela ("Novo contato" em /clientes/novo, "Manual / digitar" no pedido de compra, "Responsável técnico e documentos" no contrato novo): ainda vou conferir à mão na rodada 2 antes de virarem defeito.

## Multiempresa

1. **Vale para qualquer empresa?** Sim. Todos os testes foram repetidos numa segunda empresa criada do zero pela tela.
2. **Algo fixo da Termofrio?** QA-06 (Leads do site só servem à TERMOFRIO_EMPRESA_ID). O "by Termofrio" aparece no menu de outra empresa (reconfirmado).
3. **Isolamento por empresaId?** Testado por URL, API de leitura e API de gravação, com IDs da outra empresa. Nenhum vazamento.
4. **Empresa nova sem configurar?** QA-03, QA-05, QA-07, QA-08, QA-12 e QA-13 só aparecem nela (sem e-mail, sem WhatsApp, implantação aberta).
5. **Dados existentes?** Este PR é só documento e prints. Não muda código nem banco.
