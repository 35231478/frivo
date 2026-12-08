# Varredura de profissionalização: operacional do escritório

Área: painel, agenda, ordens de serviço, clientes, unidades, equipamentos e parque instalado, QR Codes, contratos, PMOC, orçamentos, ocorrências, estoque, veículos, mapa, projetos, equipes e colaboradores.
Fora daqui: app do técnico, Financeiro, Portais, Relatórios e PDFs, Configurações, e os componentes compartilhados (`components/ui`, `components/layout`, navegação, lib comum). O que pede mudança nesses lugares está na seção 6, como pedido à sessão Configurações+Velocidade.

## 0. Como foi feita

- Base: master `213f472` (depois do #467).
- Dados: banco fictício `frivo_varredura`, com uma empresa "Clima Fictício Refrigeração", 25 clientes, 36 locais, 135 equipamentos com QR, 68 OS, 82 atividades, 4 contratos, 2 PMOC, 12 orçamentos, 6 ocorrências, 25 produtos, 3 veículos, 8 colaboradores e 2 equipes. Nenhum dado real.
- Prints: as 58 rotas da área, em 1366x768 e 390x844, primeira dobra, servidor de produção (`next start`). Pasta `docs/varredura/prints/operacional/`, um JPEG por rota e largura.
- Código: leitura tela a tela, com cada achado conferido no arquivo e na linha citados.
- Classes:
  - **CORRIGIR**: não muda o jeito de trabalhar. Entra nos PRs por grupo de telas (seção 4).
  - **PROPOSTA**: remove, junta ou muda de lugar uma opção, muda um padrão ou o fluxo. Fica só aqui, para aprovação (seção 5).
  - **COMPARTILHADO**: a correção mexe em componente compartilhado. Vira pedido (seção 6).
- Gravidade:
  - **Alta**: atrapalha o uso ou a venda, ou é erro.
  - **Média**: incomoda ou faz perder tempo.
  - **Baixa**: polimento.

## 1. Resumo

Cerca de 270 achados.

**Os mais graves:**
1. **Dados sensíveis no navegador (COL-01, Alta):** a ficha do colaborador manda banco, agência, conta, PIX, titular, PIS, CTPS, filiação e posição GPS para o navegador de quem abre a ficha, mesmo sem a permissão de dados de pagamento. Corrigido no PR 1.
2. **Cadastro apagado ao salvar (CLI-01, Alta):** o contato de compras do cliente não carrega na edição e some ao salvar.
3. **Pílula de vigência errada (CT-01, Alta):** contrato encerrado ou cancelado aparece em vermelho, "Vencido há N dias".
4. **Velocidade das telas de detalhe:**
   - OS (OS-1 a OS-3): cerca de 17 consultas em fila no servidor e mais 10 buscas do navegador ao abrir.
   - Orçamento (OR-01), nota de compra (NF-1) e projeto (PRJ-02): de 9 a 10 consultas em fila.
   - Hoje as telas abrem em 30 a 110 ms no banco fictício, porque ele é pequeno. Com o volume de uma empresa de verdade, o tempo cresce com cada consulta em fila.
5. **Listas sem limite:**
   - QR Codes (VEL-02): a página fica com 17.837 px de altura no celular, com só 135 equipamentos.
   - Ocorrências (OC-1): corta em 500 e esconde as mais recentes.
   - Checklists de veículo (VE-2): corta em 200 e filtra só o que veio.
   - Seletores de cliente: trazem todos os clientes, sem busca no servidor (OS-6, CT-22, OR-02, VEL-04).
6. **Vocabulário:**
   - O mesmo lugar tem 4 nomes: Endereço, Local, Unidade, Local de atendimento.
   - Projeto e Obra.
   - Agenda e Calendário.
   - App do colaborador, app do técnico e app de campo.
   - Excluir, Inativar, Tirar, Desvincular e Remover para coisas parecidas.
7. **Indicadores do Painel com destino errado:**
   - "Vencendo em 60 dias" abre o relatório de manutenções.
   - "Vencendo hoje" abre todas as etapas ativas.
   - O bloco "OS do dia por técnico" escreve "Equipe Equipe Sul".
8. **Duplicações:**
   - Três "Gerar medição" com duas regras (OS-35).
   - Quatro pontos de QR na ficha do equipamento (EQP-01).
   - Duas conferências de material com o mesmo nome (OS-36).
9. **Caixas de explicação fixas:** em quase todas as fichas. Inativo, permissão, privacidade e regra da tela viram selo ou (i).
10. **Consistência visual:**
    - Pelo menos 5 cabeçalhos de tela.
    - 7 selos de status.
    - 3 estilos de aba.
    - Botão primário ora verde, ora azul.
    - Erro de rede escrito de 4 jeitos.

**Termofrio no código (critério 9):** não há nome, CNPJ, e-mail nem cidade da Termofrio nas telas da área. Há quatro coisas fixas:
- O rodapé do menu diz "frivo by Termofrio" (`components/layout/frivo-logo.tsx:36`). É pedido à sessão de layout, na seção 6.
- A dica do estoque cita o sistema anterior da Termofrio: "(ex.: Field Control)", em `estoque/page.tsx:25`.
- A dica do boleto do contrato cita "Banco Inter", em `contrato-form.tsx:708`.
- Os prazos de aviso estão fixos no código (30 e 60 dias), enquanto o PMOC já tem o seu configurável.

## 2. Inventário: telas, estados e tempos

**Como ler os tempos:**
- **Servidor:** do pedido ao primeiro byte do HTML.
- **Carga:** até o evento `load`.
- **Alturas:** a página inteira, em px.

Medido no banco fictício, que é pequeno. Por isso os números são um piso, e a velocidade real está nos achados de código (critério 6).

O sino e a conversa mantêm uma consulta longa aberta (`/api/conversas/novidades`, 3 s): a rede nunca fica parada. É o normal dessas duas peças, não é lentidão.

| Rota | HTTP | Servidor (ms) | Carga (ms) | Altura 1366 | Altura 390 |
|---|---|---|---|---|---|
| `/dashboard` | 200 | 107 | 237 | 2268 | 4108 |
| `/calendario` | 200 | 34 | 168 | 976 | 844 |
| `/pendencias` | 200 | 127 | 197 | 768 | 844 |
| `/prazos` (vai para `/ordens`) | 200 | 57 | 278 | 859 | 2105 |
| `/mapa` | 200 | 47 | 111 | 898 | 952 |
| `/projetos` | 200 | 51 | 135 | 768 | 844 |
| `/projetos/[id]` (sem obra no banco fictício) | 404 | 44 | 150 | 768 | 844 |
| `/ordens` | 200 | 48 | 197 | 859 | 2105 |
| `/ordens/nova` | 200 | 44 | 117 | 1369 | 1595 |
| `/ordens/[id]` agendada | 200 | 38 | 282 | 2892 | 3626 |
| `/ordens/[id]` em andamento | 200 | 58 | 241 | 2808 | 3630 |
| `/ordens/[id]` concluída | 200 | 40 | 194 | 2871 | 3746 |
| `/ordens/[id]/atividades/[id]/executar` | 200 | 59 | 158 | 770 | 878 |
| `/ordens/etapas` | 200 | 54 | 140 | 768 | 844 |
| `/ordens/conferir-materiais` | 200 | 42 | 107 | 768 | 844 |
| `/clientes` | 200 | 41 | 191 | 1319 | 3372 |
| `/clientes/novo` | 200 | 50 | 164 | 1863 | 2421 |
| `/clientes/[id]` | 200 | 46 | 141 | 1020 | 1218 |
| `/clientes/[id]/editar` | 200 | 54 | 179 | 2061 | 2671 |
| `/equipamentos` | 200 | 35 | 229 | 2367 | 6689 |
| `/equipamentos/novo` | 200 | 106 | 219 | 1877 | 2724 |
| `/equipamentos/novo/foto` | 200 | 38 | 113 | 768 | 1145 |
| `/equipamentos/[id]` | 200 | 34 | 188 | 1611 | 2132 |
| `/equipamentos/[id]/editar` (sem h1) | 200 | 30 | 122 | 1244 | 1343 |
| `/equipamentos/conferir` | 200 | 35 | 99 | 768 | 844 |
| `/qrcodes` | 200 | 96 | 250 | 5775 | 17837 |
| `/contratos` | 200 | 35 | 139 | 768 | 1280 |
| `/contratos/novo` | 200 | 55 | 151 | 1866 | 2748 |
| `/contratos/[id]` | 200 | 32 | 131 | 1033 | 1349 |
| `/contratos/[id]/editar` | 200 | 40 | 128 | 1960 | 3019 |
| `/contratos/reajustes` | 200 | 36 | 107 | 768 | 844 |
| `/pmoc` | 200 | 56 | 171 | 768 | 922 |
| `/pmoc/novo` | 200 | 45 | 161 | 1604 | 2060 |
| `/pmoc/[id]` | 200 | 43 | 109 | 1829 | 2360 |
| `/orcamentos` | 200 | 52 | 151 | 1010 | 1802 |
| `/orcamentos/novo` | 200 | 36 | 164 | 2603 | 3303 |
| `/orcamentos/[id]` | 200 | 60 | 202 | 2465 | 3339 |
| `/orcamentos/[id]/editar` (aprovado: volta ao detalhe) | 200 | 111 | 101 | 2465 | 3339 |
| `/ocorrencias` | 200 | 43 | 104 | 768 | 857 |
| `/estoque` | 200 | 40 | 186 | 1440 | 2939 |
| `/estoque/[produto]` | 200 | 36 | 127 | 1128 | 1864 |
| `/estoque/notas` | 200 | 46 | 189 | 768 | 855 |
| `/estoque/separacao` | 200 | 51 | 154 | 768 | 844 |
| `/estoque/devolucao` | 200 | 37 | 98 | 768 | 844 |
| `/estoque/contagens` | 200 | 50 | 109 | 768 | 844 |
| `/veiculos` | 200 | 48 | 181 | 768 | 844 |
| `/veiculos/novo` | 200 | 50 | 145 | 1875 | 3362 |
| `/veiculos/[id]/editar` | 200 | 80 | 199 | 1558 | 2563 |
| `/veiculos/checklist` | 200 | 56 | 177 | 768 | 844 |
| `/colaboradores` | 200 | 69 | 147 | 789 | 1151 |
| `/colaboradores/novo` | 200 | 40 | 132 | 1237 | 1936 |
| `/colaboradores/[id]/editar` | 200 | 56 | 150 | 1871 | 2933 |
| `/tecnicos` (vai para `/colaboradores`) | 200 | 61 | 202 | 789 | 1151 |
| `/equipes` (vai para a gaveta) | 200 | 47 | 139 | 789 | 1151 |
| `/equipes/novo` | 200 | 39 | 88 | 1283 | 1611 |
| `/equipes/montador` (vai para a gaveta) | 200 | 74 | 212 | 789 | 1151 |
| `/equipes/app-colaborador` | 200 | 45 | 148 | 3884 | 4496 |
| `/equipes/app-colaborador/metricas` | 200 | 36 | 90 | 768 | 1684 |

**Nas 116 telas:**
- nenhum erro de console;
- nenhuma API com falha;
- nenhuma rolagem lateral no celular.

**Prints:** `prints/operacional/<rota>-<largura>.jpg`. Exemplos: `ordens_os-1366.jpg`, `equipamentos_equipamento-390.jpg`, `qrcodes-390.jpg`.

**Estados vistos no código, por grupo:**

- **Painel:**
  - carregando;
  - todos os blocos ocultos para perfil sem módulo;
  - erro por bloco;
  - bloco que some por permissão ou módulo;
  - faixa de implantação.
- **Calendário:**
  - carregando e dia vazio;
  - filtros que esmaecem os cartões;
  - sem permissão de criar ou arrastar;
  - gaveta da OS só leitura (sem permissão, inativada ou travada);
  - solicitações carregando, com erro ou vazias.
- **Pendências:**
  - vazio, com "Nenhuma pendência hoje";
  - escopo por permissão;
  - sem tela de carregamento.
- **Mapa:**
  - módulo desligado;
  - rastreamento desligado;
  - sem posições;
  - sem conexão.
- **Projetos:**
  - módulo desligado;
  - vazio com e sem filtro;
  - inativos;
  - só leitura;
  - abas condicionais;
  - sem tela de carregamento.
- **Ordens:**
  - lista vazia com e sem busca;
  - esqueleto de tabela, que também aparece no detalhe;
  - sem permissão (Nova OS oculto, 404 fora do escopo);
  - módulos financeiro, fiscal, estoque, equipamentos, QR, contratos, orçamentos, PMOC e projetos;
  - registro fechado (assinada, faturada, com nota);
  - execução só leitura.
- **Clientes e equipamentos:**
  - vazios de listas, endereços, contatos, anexos, histórico, atendimento, formulários, conferir e QR;
  - `ErroAoCarregar` no Atendimento;
  - redirecionamento sem permissão;
  - módulos Equipamentos, QR, Portal, Financeiro e PMOC.
- **Contratos, PMOC e orçamentos:**
  - vazios das três listas e das abas;
  - PMOC sem tela de carregamento;
  - `noEscopo` dá 404;
  - PMOC só leitura;
  - NFS-e desligada trava a automação.
- **Ocorrências, estoque e veículos:**
  - vazios de todas as listas e filas;
  - offline no Contar;
  - sem permissão com três destinos diferentes (ES-16);
  - módulos estoque e veículos;
  - ocorrências desligadas.
- **Colaboradores e equipes:**
  - lista com e sem filtro;
  - gaveta carregando e com erro;
  - só leitura no montador;
  - módulos Folha, Admissão, Documentos, Frota, App e Mapa;
  - inativo.

## 3. Achados por área (com classe e gravidade)

**Formato:** **ID** · critério · gravidade · classe. Depois vêm o problema e a correção.

Os critérios são estes:
1. Opções sem uso.
2. Linguagem.
3. Caixa de texto que devia ir para o (i).
4. Poluição.
5. Texto prolixo.
6. Velocidade.
7. Ação manual que o sistema faria sozinho.
8. Ponta solta.
9. Termofrio no código.
10. Consistência visual.

### 3.1 Painel, agenda, pendências, mapa e projetos

**Velocidade**
- **V-01** · 6 · Alta · CORRIGIR
  - **Problema:** `alertasDasObras` roda `materiaisDaObra` uma obra por vez, com cerca de 8 SELECTs cada (`lib/projetos/alertas-server.ts:38,48-52`), em toda carga de Projetos e do bloco Obras.
  - **Correção:** consulta agregada.
- **V-02** · 6 · Média · CORRIGIR
  - **Problema:** o bloco "Etapas com prazo" grava (`marcarPrazosVencidos`) e conta 6 coisas para usar 3 (`lib/dashboard/dados.ts:275-282`).
  - **Correção:** função só de leitura.
- **V-03** · 6 · Média · CORRIGIR
  - **Problema:** `projeto.count`, blocos e implantação rodam em fila (`dashboard/page.tsx:67,72,76`).
  - **Correção:** um `Promise.all`.
- **V-04** · 6 · Baixa · CORRIGIR
  - **Problema:** o bloco Agenda lê até 2000 linhas só para contar por dia. O PMOC lê a configuração duas vezes.
  - **Correção:** contar no banco.
- **CAL-01** · 6 · Alta · CORRIGIR
  - **Problema:** cada filtro do calendário, até digitar o número da OS, faz `router.replace` e recarrega a tela inteira no servidor. O filtro é aplicado no navegador (`calendario-painel.tsx:50-58`).
  - **Correção:** gravar o endereço sem ida ao servidor.
- **CAL-02** · 6 · Média · CORRIGIR
  - **Problema:** todos os clientes e locais vão para o navegador só para os filtros. Três consultas ficam fora do `Promise.all` (`calendario/page.tsx:81-126`).
- **CAL-03** · 6 · Baixa · CORRIGIR
  - **Problema:** "Nova OS" e "Aceitar" buscam `/api/tipos-os`, que a página já tem.
- **PEN-01** · 6 · Média · COMPARTILHADO
  - **Problema:** `contarSino` faz 7 contagens em fila (`lib/alertas/sino-server.ts:202-276`).
- **PRJ-01** · 6 · Média · CORRIGIR
  - **Problema:** a lista de projetos roda em série, e as pendências de medição rodam duas vezes com o filtro (`projetos/page.tsx:42-64`).
- **PRJ-02** · 6 · Alta · CORRIGIR
  - **Problema:** o detalhe do projeto tem 9 cargas independentes em fila. `notasSemObra` traz a lista inteira para contar. Não há `loading.tsx` (`projetos/[id]/page.tsx:27-46`).
- **PRJ-03** · 6 · Baixa · CORRIGIR
  - **Problema:** a aba OS do projeto não tem limite (`lib/projetos/os-server.ts:303`).
- **MAP-01** · 6 · Baixa · CORRIGIR
  - **Problema:** o mapa faz 5 consultas em fila a cada minuto e confere o módulo duas vezes (`lib/tecnico/posicao-server.ts:106-119`).

**Painel**
- **DSH-01** · 8 · Alta · CORRIGIR
  - **Problema:** o indicador "Vencendo em 60 dias" abre `/contratos/relatorio`, que é o relatório de manutenções. A lista de contratos usa 30 dias (`blocos.tsx:173-174`; `dados.ts:159`).
  - **Correção:** a mesma janela da lista e link para `/contratos` com o filtro.
- **DSH-02** · 8 · Média · CORRIGIR
  - **Problema:** "Vencendo hoje" abre todas as etapas ativas. "Fora do esperado" conta equipamentos e abre só a 1ª OS (`blocos.tsx:311,241`).
- **DSH-03** · 4 · Média · CORRIGIR
  - **Problema:** "hoje" aparece com três números diferentes: OS agendadas hoje, atividades do dia e a faixa da Agenda.
  - **Correção:** rótulos que digam a diferença.
- **DSH-09** · 2/8 · Média · CORRIGIR
  - **Problema:** "OS do dia por técnico" escreve "Equipe Equipe Sul", porque soma "Equipe " ao nome que já começa por Equipe. Há também um ponto solto depois de "0 concluídas" (`blocos.tsx:64`; print `dashboard-1366.jpg`).
- **DSH-04** · 1/2 · Média · PROPOSTA
  - **Problema:** o bloco "Etapas com prazo" mistura compras pendentes e usa "etapa", o mesmo nome das etapas da obra.
- **DSH-05** · 4 · Média · PROPOSTA
  - **Problema:** Painel e Pendências mostram as mesmas contagens.
  - **Correção:** dar um papel a cada uma.
- **DSH-06** · 7 · Baixa · PROPOSTA
  - **Problema:** "Personalizar" fica num cookie do navegador.
  - **Correção:** guardar por usuário.
- **DSH-07** · 3 · Baixa · CORRIGIR
  - **Problema:** parágrafos fixos no modal Personalizar e no convite de notificações.
  - **Correção:** levar ao (i).
- **DSH-08** · 10 · Média · COMPARTILHADO
  - **Problema:** o painel tem um `Kpi` próprio, diferente do `components/ui/kpi.tsx`. O bloco Comercial não tem link.

**Calendário**
- **CAL-04** · 2 · Média · CORRIGIR
  - **Problema:** "OS OS-1295" e "OS #OS-1295" (`calendario-grid.tsx:639,229,306`; `gaveta-os.tsx:80`).
  - **Correção:** só o número.
- **CAL-05** · 10 · Média · CORRIGIR
  - **Problema:** os modais do dia e de Nova OS são feitos à mão, sem Modal, FormField, Esc nem `role="dialog"`.
- **CAL-06** · 8 · Média · CORRIGIR
  - **Problema:** clicar fora da Nova OS perde o que foi digitado, sem perguntar.
- **CAL-07** · 1/10 · Baixa · CORRIGIR
  - **Problema:** `PRIORIDADES` e `MultiSelect` duplicados.
- **CAL-08** · 2 · Baixa · CORRIGIR
  - **Problema:** três textos para criar OS: "Criar OS neste dia", "Nova OS neste dia" e "Criar OS".
- **CAL-09** · 10 · Média · PROPOSTA
  - **Problema:** a hora é opcional na Nova OS e obrigatória no Aceitar.
- **CAL-10** · 10 · Baixa · CORRIGIR
  - **Problema:** o amarelo também quer dizer "responsável" na lista da equipe.
- **CAL-11** · 1/4 · Baixa · PROPOSTA
  - **Problema:** três jeitos de ver o dia cheio.
- **CAL-12** · 5 · Baixa · CORRIGIR
  - **Problema:** textos longos de só leitura e de OS inativada (`gaveta-os.tsx:28-29`).
- **CAL-13** · 2 · Baixa · CORRIGIR
  - **Problema:** "Sem dono: ninguém respondeu ainda" e "Em atendimento: é sua".
  - **Correção:** "Sem atendente" e "Com você".

**Pendências, mapa e projetos**
- **PEN-02** · 5 · Baixa · CORRIGIR
  - **Problema:** o (i) de Pendências tem 4 frases.
- **MAP-02** · 2/5 · Baixa · CORRIGIR
  - **Problema:** técnico e colaborador misturados. O aviso de LGPD aparece para quem não configura. Há uma nota fixa no rodapé.
- **PRJ-04** · 8 · Média · CORRIGIR
  - **Problema:** com filtro sem resultado, a tela diz "Cadastre o primeiro projeto". O vazio não tem botão.
- **PRJ-05** · 4 · Média · CORRIGIR
  - **Problema:** 8 filtros na barra, "Em andamento" ao lado de "Em execução", e o total aparece duas vezes.
- **PRJ-06** · 4 · Média · PROPOSTA
  - **Problema:** 13 abas no detalhe do projeto, com custos antes de avanço e prazo.
- **PRJ-07** · 2 · Média · CORRIGIR
  - **Problema:** "Pendências" quer dizer cadastro incompleto no Resumo e a lista da obra na Entrega.
- **PRJ-08** · 7 · Média · CORRIGIR
  - **Problema:** "Ligar OS avulsa" pede o número da OS digitado.
  - **Correção:** busca entre as OS do cliente.
- **PRJ-09** · 7 · Média · PROPOSTA
  - **Problema:** não dá para gerar a obra a partir do orçamento aprovado.
- **PRJ-10** · 1 · Baixa · PROPOSTA
  - **Problema:** medições antigas e novas convivem.
- **PRJ-11** · 2/5 · Baixa · CORRIGIR
  - **Problema:** "Voltar" e "Cancelar" nos modais, "(s)" nos plurais, "Ligar/Desligar" OS.
- **PRJ-12** · 10 · Baixa · CORRIGIR
  - **Problema:** o vermelho de "atrasado" também é usado para Cancelado.

**Gerais da área**
- **GER-01** · 2 · Alta · CORRIGIR e COMPARTILHADO (menu)
  - **Problema:** Projeto e Obra para a mesma coisa: menu e título dizem Projetos; painel, calendário, pendências e toasts dizem Obra.
- **GER-02** · 2 · Média · COMPARTILHADO
  - **Problema:** "Agenda" no menu do celular e "Calendário" no menu lateral. "Dashboard" está em inglês.
- **GER-03** · 10 · Média · COMPARTILHADO
  - **Problema:** cinco cabeçalhos de tela diferentes. O `PageHeader` exige "voltar" e não serve para tela de primeiro nível.
- **GER-04** · 6/10 · Baixa · CORRIGIR
  - **Problema:** sem `loading.tsx` em Pendências, Mapa, Projetos e Projeto.
- **GER-05** · 9 · Baixa · CORRIGIR, e PROPOSTA para tornar configurável
  - **Problema:** prazos de aviso fixos: contratos 60, frota 30, garantia 30, fora da faixa 30, garantia da obra 30.

### 3.2 Ordens de serviço

**Velocidade**
- **OS-1** · 6 · Alta · CORRIGIR
  - **Problema:** o detalhe da OS faz cerca de 17 `await` em fila (`ordens/[id]/page.tsx:37-175`).
  - **Correção:** um ou dois `Promise.all`.
- **OS-2** · 6 · Alta · CORRIGIR
  - **Problema:** o `findFirst` tem cerca de 20 includes. O histórico não tem `take`. `atividades.respostas` vai inteiro ao navegador sem uso.
- **OS-3** · 6 · Alta · CORRIGIR
  - **Problema:** o navegador faz cerca de 10 buscas ao abrir a OS: seletor de execução, tipos, aceite, pendência de orçamento, visitas, etapas e conversas.
- **OS-4** · 6 · Média · CORRIGIR
  - **Problema:** a lista faz até 5 idas ao banco em fila depois das ondas paralelas (`lib/os/lista-server.ts:117-192`).
- **OS-5** · 6 · Média · CORRIGIR
  - **Problema:** opções de filtro sem limite (todos os clientes e contratos, inclusive encerrados) e 4 contagens extras a cada página.
- **OS-6** · 6 · Média · CORRIGIR
  - **Problema:** a Nova OS busca todos os clientes ativos para o select.
- **OS-7** · 6 · Média · CORRIGIR
  - **Problema:** Etapas grava ao abrir (`marcarPrazosVencidos`), lê até 2000 linhas e ordena em memória.
- **OS-8** · 6 · Média · CORRIGIR
  - **Problema:** Conferir materiais monta até 1000 OS para mostrar 50. `contarPendentesConferencia` não tem uso.

**Lista**
- **OS-9** · 10 · Alta · PROPOSTA
  - **Problema:** o filtro de status usa os 8 status gravados, e a coluna mostra o estágio. Não dá para filtrar por "Faturada".
- **OS-10** · 2 · Alta · CORRIGIR
  - **Problema:** a coluna e o filtro "Técnico" mostram o responsável do escritório.
  - **Correção:** renomear para "Responsável".
- **OS-11** · 4 · Média · CORRIGIR
  - **Problema:** o total aparece três vezes: pílula, barra e paginação.
- **OS-12** · 8 · Média · CORRIGIR
  - **Problema:** o vazio diz "com os filtros aplicados" mesmo sem filtro e não oferece Nova OS. Com o período vazio, falta "Limpar filtros".
- **OS-13** · 5 · Baixa · CORRIGIR
  - **Problema:** o (i) da lista tem cerca de 90 palavras.
- **OS-14** · 2 · Baixa · CORRIGIR
  - **Problema:** "Pedido recebido — conferir", e inativar e cancelar usados como a mesma coisa.
- **OS-15** · 9 · Baixa · CORRIGIR
  - **Problema:** o exemplo fixo "OS-2026-..." ignora a numeração configurada.
- **OS-49** · 4 · Média · PROPOSTA
  - **Problema:** no celular (print `ordens-390.jpg`), período, busca, filtros e prazo ocupam a primeira dobra. O primeiro cartão começa na metade da tela.

**Nova OS**
- **OS-16** · 3 · Média · CORRIGIR
  - **Problema:**
    - faixa da solicitação;
    - frase do "Chamado do cliente";
    - campo travado "Chamado aberto em";
    - aviso de selecionar o cliente.
  - **Correção:** levar tudo ao (i) e tirar o campo travado.
- **OS-17** · 4 · Média · PROPOSTA
  - **Problema:** tipo e prazo estão em "Quem executa", e a descrição obrigatória ficou no fim.
- **OS-18** · 2 · Média · CORRIGIR
  - **Problema:** três nomes para quem executa, para o local e para o prazo.
- **OS-19** · 5 · Baixa · CORRIGIR
  - **Problema:** a validação da descrição muda conforme o fluxo, e o erro não segue o padrão "Não foi possível…".

**Detalhe**
- **OS-20** · 4 · Alta · PROPOSTA
  - **Problema:** antes das abas há cabeçalho, estágios, 4 números, aceite, adicionais e orçamento. O "O que falta" repete aceite, adicional e orçamento.
- **OS-21** · 4 · Média · CORRIGIR
  - **Problema:** cliente, local, responsável e prazo estão no cabeçalho e de novo no Resumo. O prazo aparece três vezes.
- **OS-22** · 1 · Média · PROPOSTA
  - **Problema:** duas conversas de altura fixa no Resumo.
- **OS-23** · 4 · Média · CORRIGIR
  - **Problema:** o status manual aparece três vezes: pílula, faixa e link.
- **OS-24** · 1 · Média · PROPOSTA
  - **Problema:** o ajuste manual oferece status que a barra de estágios não tem.
- **OS-25** · 5 · Média · CORRIGIR
  - **Problema:** toasts e faixas longos ("É o que os fatos dizem: a OS segue no automático.").
- **OS-26** · 1 · Média · CORRIGIR
  - **Problema:** com o Financeiro desligado, o cabeçalho ainda mostra Valor e Pagamento.
- **OS-27** · 4 · Baixa · CORRIGIR
  - **Problema:** o cartão "Etapas com prazo" aparece vazio. A comissão aparece como pendência.
- **OS-28** · 10 · Baixa · CORRIGIR
  - **Problema:** o número das abas tem um sentido em cada aba.
- **OS-29** · 8 · Alta · CORRIGIR
  - **Problema:** o select de status da atividade grava "Cancelada" na hora, sem confirmar.
- **OS-30** · 8 · Média · CORRIGIR
  - **Problema:** com 20 atividades, "Nova atividade" some sem motivo.
- **OS-31** · 2 · Média · CORRIGIR
  - **Problema:** "Sem executor", "Sem técnico" e "não tem quem execute". "Tipo de OS" e "Tipo de serviço".
- **OS-32** · 5 · Baixa · CORRIGIR
  - **Problema:** confirmações e convites longos nas atividades.
- **OS-33** · 8 · Média · CORRIGIR
  - **Problema:** a gaveta Editar OS não muda local nem contrato, embora a API aceite.
- **OS-34** · 2 · Baixa · CORRIGIR
  - **Problema:** "Data prevista" saiu da gaveta e continua no Resumo.
- **OS-35** · 1 · Alta · PROPOSTA
  - **Problema:** "Gerar medição" em três lugares e com dois fluxos. Um deles não confere status nem permissão.
- **OS-36** · 1 · Alta · PROPOSTA
  - **Problema:** duas conferências de material com o mesmo nome, em quatro lugares.
- **OS-37** · 4 · Média · CORRIGIR
  - **Problema:** orçado, executado e medido repetidos no cabeçalho, no Comercial e no Financeiro.
- **OS-38** · 4 · Média · CORRIGIR
  - **Problema:** orçamentos em duas listas, acima das abas e na aba Comercial.
- **OS-39** · 3 · Média · CORRIGIR
  - **Problema:** avisos fixos no Financeiro, em Relatórios e na pendência de orçamento.
- **OS-40** · 2 · Média · CORRIGIR
  - **Problema:** um verbo diferente para cada ação de tirar algo, e lixeira para coisas que não são excluir.
- **OS-41** · 2 · Baixa · CORRIGIR
  - **Problema:** "(s)", "Material prestado contas" e Title Case.
- **OS-42** · 2 · Baixa · COMPARTILHADO
  - **Problema:** três versões do erro de conexão.
- **OS-43** · 8 · Baixa · CORRIGIR
  - **Problema:** "Avançar etapa" não tem volta e abre o WhatsApp.

**Etapas, conferência e execução**
- **OS-44** · 8 · Média · COMPARTILHADO
  - **Problema:** "Etapas vencendo hoje" no sino lista todas as etapas ativas. A tela não está no menu.
- **OS-45** · 10 · Média · CORRIGIR
  - **Problema:** Conferir materiais usa abas, busca e paginação próprias e a razão social.
- **OS-46** · 8 · Baixa · CORRIGIR
  - **Problema:** "Aprovar" não tem como desfazer, e o texto do vazio explica demais.
- **OS-47** · 10 · Média · CORRIGIR
  - **Problema:** a execução no escritório copia o layout do celular.
- **OS-48** · 10 · Média · CORRIGIR
  - **Problema:** prioridade, prazo e status em formatos diferentes. Usar `StatusPill` com o mesmo tom.
- **OS-50** · 10 · Baixa · CORRIGIR
  - **Problema:** campos e botões feitos à mão, primário verde, e o esqueleto da lista no detalhe.

### 3.3 Clientes, locais, equipamentos e QR Codes

- **EQP-01** · 1/4 · Alta · CORRIGIR (já decidido na anotação: "deve ficar um só")
  - **Problema:** a ficha tem 4 pontos de QR (`equipamento-perfil.tsx:204-227,342-354`):
    - "Etiqueta QR" imprime;
    - "QR Code" leva à aba de edição, que só baixa;
    - o cartão da Ficha técnica repete;
    - o selo do código.
  - **Correção:** um botão só, "QR Code", com Imprimir etiqueta, Baixar e Vincular.
  - **Proposta à parte (5.3):** tirar a aba QR da edição.
- **CLI-01** · 8 · Alta · CORRIGIR
  - **Problema:** o contato de compras não carrega na edição e é apagado ao salvar (`cliente-form.tsx:201-221,650-656`).
- **CLI-02** · 8 · Alta · PROPOSTA
  - **Problema:** as 6 chaves de e-mail do cliente bloqueiam envios e não têm tela.
- **CLI-03** · 1/4 · Média · PROPOSTA
  - **Problema:** telefone e e-mail do cadastro do cliente são editados na OS, mas não aparecem na ficha.
- **CLI-04** · 1 · Média · PROPOSTA
  - **Problema:** filtro e coluna "Segmento" sem o campo no formulário.
- **CLI-05** · 1/8 · Média · PROPOSTA
  - **Problema:** o canal WhatsApp é oferecido e não envia ("em breve").
- **CLI-06** · 10/8 · Média · PROPOSTA
  - **Problema:** o modo de salvar muda de aba para aba.
- **CLI-07** · 1 · Baixa · PROPOSTA
  - **Problema:** o interruptor "Portal ativo" é redundante.
- **CLI-08** · 7/8 · Média · PROPOSTA
  - **Problema:** o parque instalado não aparece no cliente, nem por local, nem no "Novo ▾".
- **CLI-09** · 8 · Baixa · CORRIGIR
  - **Problema:** a coluna "Endereços" conta locais inativos.
- **CLI-10** · 8 · Baixa · CORRIGIR
  - **Problema:** Clientes e Equipamentos vazios não têm botão de criar.
- **CLI-11** · 8 · Baixa · CORRIGIR
  - **Problema:** "Cadastro completo" do local abre a aba Dados.
- **CLI-12** · 10 · Baixa · CORRIGIR
  - **Problema:** o telefone do local não tem máscara.
- **CLI-13** · 10 · Baixa · CORRIGIR
  - **Problema:** o formulário de local está duplicado, e o cliente novo fica sem "Exige pedido".
- **EQP-02** · 8 · Média · CORRIGIR
  - **Problema:** o filtro "Tipo" não oferece os tipos personalizados.
- **EQP-03** · 10 · Baixa · CORRIGIR
  - **Problema:** a lista de equipamentos não tem "Baixar planilha".
- **EQP-04** · 1/4 · Média · PROPOSTA
  - **Problema:** a edição repete Atendimentos e "Última manutenção".
- **EQP-05** · 1 · Baixa · PROPOSTA
  - **Problema:** a ligação com a unidade externa é editada em dois lugares.
- **EQP-06** · 1 · Baixa · CORRIGIR
  - **Problema:** o gás "Outro" grava a palavra "Outro", sem campo livre.
- **QR-01** · 7/10 · Média · CORRIGIR
  - **Problema:** a etiqueta impressa ignora o apelido e o ambiente, então 30 splits do mesmo local saem iguais.
- **QR-02** · 7 · Média · CORRIGIR
  - **Problema:** o tamanho e o layout da etiqueta voltam ao padrão a cada impressão.
- **VEL-01** · 6 · Alta · CORRIGIR
  - **Problema:** o formulário de equipamento traz o cadastro inteiro, com fotos, de todos os equipamentos do local, só para sugestões.
- **VEL-02** · 6 · Alta · CORRIGIR
  - **Problema:** /qrcodes carrega tudo sem limite e filtra no navegador. São 17.837 px no celular com 135 equipamentos.
- **VEL-03** · 6 · Alta · CORRIGIR
  - **Problema:** a ficha do equipamento faz 6 consultas em fila, respostas sem `take` e a Visão geral relê o equipamento.
- **VEL-04** · 6 · Média · CORRIGIR
  - **Problema:** o seletor de cliente do equipamento baixa todos. O cadastro por foto já usa busca no servidor.
- **VEL-05** · 6 · Média · CORRIGIR
  - **Problema:** a lista de equipamentos tem opções sem limite, 5 etapas em série e um `in` gigante na ordem por atendimento.
- **VEL-06** · 6 · Média · CORRIGIR
  - **Problema:** Conferir cadastro lê todos os equipamentos a cada visita.
- **VEL-07** · 6 · Média · CORRIGIR
  - **Problema:** a lista de clientes calcula o status em série, e com filtro lê todos os clientes.
- **VEL-08** · 6 · Baixa · CORRIGIR
  - **Problema:** a ficha do cliente traz interações sem uso e busca configuração, empresa e contatos de novo.
- **LNG-01** · 2 · Alta · CORRIGIR
  - **Problema:** Endereço, Local de atendimento, Unidade e "Endereço / Unidade" para a mesma coisa.
  - **Correção:** "Local".
- **LNG-02** · 2 · Média · CORRIGIR
  - **Problema:** Gás e Fluido, Apelido e Nome, Capacidade e Capacidade térmica, Nº de série e Número de série.
- **LNG-03** · 2 · Média · CORRIGIR
  - **Problema:** QR Code e Etiqueta, e status com gênero misturado.
- **LNG-04** · 2 · Baixa · CORRIGIR
  - **Problema:** "Abrir OS", "Nova OS" e "Ordem de serviço" para a mesma ação.
- **LNG-05** · 2/5 · Baixa · COMPARTILHADO
  - **Problema:** três textos de erro de rede.
- **LNG-06** · 5 · Média · CORRIGIR
  - **Problema:** mensagens longas no cliente, no equipamento, no cadastro por foto e na conferência.
- **LNG-07** · 1/2 · Baixa · CORRIGIR
  - **Problema:** o cadastro por foto grava "leitura por IA conferida pelo técnico" nas observações.
- **TXT-01** · 3 · Média · CORRIGIR
  - **Problema:** caixa de privacidade e textos fixos no cadastro por foto.
- **TXT-02** · 3 · Média · CORRIGIR
  - **Problema:** caixas fixas em Conferir cadastro.
- **TXT-03** · 3/4 · Média · CORRIGIR
  - **Problema:** dica e parágrafo repetidos nas abas Comunicação e Portal do cliente.
- **TXT-04** · 4/3 · Média · CORRIGIR
  - **Problema:** obrigatórios ditos três vezes no Novo equipamento.
- **TXT-05** · 4 · Média · PROPOSTA
  - **Problema:** a garantia aparece em 4 lugares da ficha (print `equipamentos_equipamento-1366.jpg`). O indicador "Atendimentos 1" convive com a aba "Atendimentos 2".
- **VIS-01** · 10 · Média · CORRIGIR, e COMPARTILHADO o cabeçalho de ficha
  - **Problema:** 7 cabeçalhos diferentes. A edição do equipamento nem tem h1.
- **VIS-02** · 10 · Média · CORRIGIR
  - **Problema:** três mapas locais de cor de status de OS.
  - **Correção:** `StatusPill` com `TOM_ESTAGIO_OS`.
- **VIS-03** · 10 · Baixa · CORRIGIR
  - **Problema:** botões primários feitos à mão e tokens antigos.
- **VIS-04** · 10 · Média · CORRIGIR
  - **Problema:** o erro do equipamento aparece numa faixa, e o do cliente no próprio campo.
- **VIS-05** · 10 · Baixa · COMPARTILHADO
  - **Problema:** três estruturas de lista.
- **VIS-06** · 10 · Baixa · CORRIGIR
  - **Problema:** o equipamento inativa com botão próprio.
- **VIS-07** · 10 · Baixa · CORRIGIR
  - **Problema:** o esqueleto da lista aparece na ficha, e /qrcodes não tem carregamento.
- **MUL-01** · 9 · Baixa · CORRIGIR
  - **Problema:** listas de gás, tensão e fase duplicadas e fixas. A garantia vencendo é fixa em 30 dias.
- **GER-06** · 8 · Baixa · COMPARTILHADO
  - **Problema:** o menu "Conferir cadastro" pede editar, e a página aceita visualizar.
- **GER-07** · 1 · Baixa · CORRIGIR
  - **Problema:** código morto em `cliente-contratos.tsx` e defaults sem uso.

### 3.4 Contratos, PMOC e orçamentos

- **CT-01** · 8 · Alta · CORRIGIR
  - **Problema:** contrato Encerrado ou Cancelado aparece com "Vencido há N dias" em vermelho, e "Vence em 1 dias" (`contrato-visualizacao.tsx:437-442`).
- **CT-02** · 8 · Média · CORRIGIR
  - **Problema:** "Próxima OS" pega OS cancelada ou concluída.
- **CT-03** · 9 · Média · CORRIGIR, e PROPOSTA para tornar configurável
  - **Problema:** "Vencendo" fixo em 30 dias.
- **CT-04** · 7/9 · Média · CORRIGIR
  - **Problema:** o número do contrato nasce "CT-" e só se completa com o botão, e o exemplo ignora o formato da empresa.
- **CT-05** · 4 · Média · CORRIGIR
  - **Problema:** o total aparece três vezes, e "Valor anual" é o mensal x12.
- **CT-06** · 1 · Baixa · CORRIGIR
  - **Problema:** o filtro oferece Semanal e Quinzenal, que o formulário não aceita.
- **CT-07** · 1 · Baixa · PROPOSTA
  - **Problema:** AGUARDANDO_ASSINATURA e VENCIDO têm cor, mas não têm porta de entrada.
- **CT-08** · 1 · Baixa · PROPOSTA
  - **Problema:** campos de renovação e alertas desligados continuam no estado e no schema.
- **CT-09** · 3/5 · Média · CORRIGIR
  - **Problema:** faixa amarela fixa sobre o serviço padrão em todo contrato novo.
- **CT-10** · 3 · Baixa · CORRIGIR
  - **Problema:** parágrafos fixos de permissão e regra na automação.
- **CT-11** · 3/4 · Baixa · CORRIGIR
  - **Problema:** a explicação de aditivo aparece duas vezes.
- **CT-12** · 4 · Baixa · CORRIGIR
  - **Problema:** cliente, cobrança e vigência repetidos na ficha.
- **CT-13** · 4 · Baixa · CORRIGIR
  - **Problema:** a aba Gestão do formulário repete o histórico.
- **CT-14** · 8 · Média · CORRIGIR
  - **Problema:** excluir anexo só aparece no hover, então some no celular.
- **CT-15** · 2 · Média · CORRIGIR
  - **Problema:** "Excluir do contrato" e "Excluir do PMOC" só desvinculam.
  - **Correção:** "Remover".
- **CT-16** · 2 · Baixa · CORRIGIR
  - **Problema:** Frequência e Cobrança; Valor mensal e Valor da cobrança; três jeitos de dizer "vencendo".
- **CT-17** · 2/5 · Média · CORRIGIR
  - **Problema:** "Vem chegando", "Quem cuida de contratos decide" e "Não deu certo".
- **CT-18** · 9 · Baixa · CORRIGIR
  - **Problema:** a dica do boleto cita "Banco Inter", e "Adiar 30 dias" é fixo.
- **CT-19 a CT-22** · 6 · Média · CORRIGIR
  - **Problema:** contagens em série, clientes sem limite, equipamentos de todos os locais cortados em memória, e ficha e formulário com consultas em fila.
- **PM-01, PM-02** · 6 · Média · CORRIGIR
  - **Problema:** a lista do PMOC traz todos os vínculos só para contar, e o detalhe tem 3 etapas em série.
- **PM-03** · 8/2 · Baixa · CORRIGIR
  - **Problema:** o enum cru "(em_renovacao)" aparece no seletor.
- **PM-04** · 1/7 · Média · PROPOSTA
  - **Problema:** o RT aparece duas vezes: seletor e campos manuais.
- **PM-05** · 7 · Média · PROPOSTA
  - **Problema:** reagendar à mão depois de mudar o cronograma.
- **PM-06** · 3 · Baixa · CORRIGIR
  - **Problema:** a regra de substituição aparece três vezes, e "Atividades geradas" fala de OS.
- **PM-07** · 3/5 · Baixa · CORRIGIR
  - **Problema:** caixa fixa de inativo no PMOC e de cancelado no orçamento.
  - **Correção:** selo.
- **PM-08** · 5 · Baixa · CORRIGIR
  - **Problema:** toasts longos, e um vazio que junta dois casos.
- **PM-09** · 4 · Baixa · PROPOSTA
  - **Problema:** os laudos ficam fora das abas.
- **PM-10** · 1 · Baixa · PROPOSTA e COMPARTILHADO
  - **Problema:** a configuração do PMOC fica num modal da lista.
- **PM-11** · 7 · Baixa · CORRIGIR
  - **Problema:** o contrato único do cliente não vem escolhido.
- **PM-12** · 4 · Baixa · CORRIGIR
  - **Problema:** o lápis da linha repete o clique da linha.
- **OR-01** · 6 · Alta · CORRIGIR
  - **Problema:** o detalhe do orçamento faz cerca de 9 idas ao banco em série, e a empresa vem sem `select`.
- **OR-02 a OR-04** · 6 · Média · CORRIGIR
  - **Problema:** catálogos inteiros no formulário, consultas duplicadas na edição, equipamentos carregados sem uso e `usaPedidoCliente` duas vezes.
- **OR-05** · 4 · Média · CORRIGIR
  - **Problema:** três blocos de resumo na lista.
- **OR-06** · 4 · Média · PROPOSTA
  - **Problema:** 12 cartões antes do documento no detalhe.
- **OR-07** · 1 · Média · PROPOSTA
  - **Problema:** a proposta de contrato está pela metade: o filtro, a ajuda e a conversão existem, mas o formulário não cria.
- **OR-08** · 5 · Média · CORRIGIR
  - **Problema:** a confirmação de cancelar tem 34 palavras e está em dois lugares.
- **OR-09** · 2 · Média · CORRIGIR
  - **Problema:** orçamento e proposta misturados, e "Convertida" e "Convertido".
- **OR-10** · 2/5 · Baixa · CORRIGIR
  - **Problema:** exclamação, Title Case, e três nomes para o PDF.
- **OR-11** · 2 · Baixa · CORRIGIR
  - **Problema:** "Unidade (endereço do “Para:”)".
- **OR-12** · 10 · Baixa · CORRIGIR
  - **Problema:** o status das OS vinculadas é sempre cinza.
- **CM-01** · 8 · Média · CORRIGIR e COMPARTILHADO (prop em `ListaVazia`)
  - **Problema:** as listas vazias não têm botão de criar.
- **CM-02, CM-03** · 10 · Média · CORRIGIR
  - **Problema:** quatro cabeçalhos, três estilos de aba e nomes de aba diferentes.
- **CM-04** · 10 · Média · CORRIGIR e COMPARTILHADO (`lib/utils`)
  - **Problema:** três mapas de cor para o status do contrato.
- **CM-05** · 10 · Média · CORRIGIR
  - **Problema:** três barras de filtro e cartões feitos à mão.
- **CM-06, CM-07** · 10 · Baixa · CORRIGIR
  - **Problema:** primário verde, links com duas cores, rótulos de salvar diferentes, três seletores de RT e tabelas cruas.
- **CM-08** · 6/10 · Baixa · CORRIGIR
  - **Problema:** PMOC sem `loading.tsx`, e a ficha do contrato com o esqueleto da lista.
- **CM-09** · 2 · Baixa · CORRIGIR
  - **Problema:** quatro mensagens de rede, e três nomes para a data final.

### 3.5 Ocorrências, estoque e veículos

- **OC-1** · 6 · Alta · CORRIGIR
  - **Problema:** a lista corta em 500 em ordem crescente, então as encerradas mais recentes somem.
- **SP-1** · 6 · Alta · CORRIGIR
  - **Problema:** o sino monta as filas inteiras de separação e devolução só para contar, e a devolução varre todo material consumido.
- **NF-1** · 6 · Alta · CORRIGIR
  - **Problema:** a nota de compra faz cerca de 10 consultas em série.
- **ES-1** · 6 · Média · CORRIGIR
  - **Problema:** `ultimosCustos` faz uma consulta por produto (N+1).
- **NF-2** · 6 · Média · CORRIGIR
  - **Problema:** `listarNotas` roda duas vezes, e cada linha traz o XML inteiro.
- **VE-1** · 6 · Alta · CORRIGIR
  - **Problema:** a ficha do veículo traz todos os checklists, manutenções, fotos e anexos em base64.
- **VE-2** · 6/8 · Alta · CORRIGIR
  - **Problema:** os checklists preenchidos cortam em 200 e filtram no navegador.
- **ES-2, ES-3, VE-3, OC-2, CT-1** · 6 · Baixa · CORRIGIR
  - **Problema:** consultas em série, contagens que carregam tudo, e dispensar em lote fora de transação.
- **OC-3** · 8 · Média · CORRIGIR
  - **Problema:** a gaveta da ocorrência mostra "Carregando…" para sempre quando falha.
- **OC-4** · 8 · Média · CORRIGIR
  - **Problema:** Resolver mostra "Dados inválidos" no lugar da mensagem do campo.
- **OC-5** · 8 · Média · CORRIGIR
  - **Problema:** a ocorrência não se edita depois de registrada.
- **OC-6** · 7/8 · Média · CORRIGIR
  - **Problema:** o Registrar não tem Local, e o agrupamento por local erra.
- **OC-7** · 4/8 · Média · CORRIGIR
  - **Problema:** "Em aberto" conta até hoje também nas encerradas.
- **OC-8** · 8 · Baixa · CORRIGIR
  - **Problema:** registra "Equipamento parado" sem equipamento.
- **OC-9** · 7 · Baixa · CORRIGIR
  - **Problema:** o Registrar não traz o tipo da aba atual.
- **OC-10** · 1 · Baixa · PROPOSTA
  - **Problema:** a gravidade é gravada, mas não aparece.
- **OC-11, OC-12** · 2/5 · Baixa · CORRIGIR
  - **Problema:** o rótulo "Com" e erros longos.
- **VE-4** · 8 · Média · COMPARTILHADO
  - **Problema:** o preencher checklist não está no menu; o item "Checklists" leva aos modelos.
- **VE-5, CT-2** · 8 · Baixa · CORRIGIR
  - **Problema:** vazios sem botão de criar; contagens sem filtro e cortadas em 200.
- **VE-6** · 7 · Média · CORRIGIR
  - **Problema:** a manutenção não atualiza a quilometragem atual.
- **ES-4** · 7/2 · Baixa · CORRIGIR
  - **Problema:** "Importar NF de compra" só navega até a tela de notas.
- **ES-5** · 1 · Média · PROPOSTA
  - **Problema:** Ajuste, Inventário e Contagens fazem a mesma coisa.
- **VE-7** · 1/4 · Média · PROPOSTA
  - **Problema:** três controles para inativos: chip, select e checkbox. Na lista de colaboradores (COL-05) é o mesmo.
- **VE-8, VE-9** · 1 · Média · PROPOSTA
  - **Problema:** seguro e revisão em dois lugares, e dois caminhos para inativar.
- **ES-6** · 1/4 · Baixa · PROPOSTA
  - **Problema:** o extrato repete preço e dados fiscais.
- **CT-3** · 10/1 · Média · PROPOSTA
  - **Problema:** a contagem usa o último custo, e o estoque usa o custo médio.
- **VE-10** · 2 · Média · CORRIGIR
  - **Problema:** "Excluir" o checklist, na verdade, inativa.
- **VE-11** · 2 · Média · CORRIGIR
  - **Problema:** "Ocorrências por item" usa o nome do módulo Ocorrências.
- **VE-12** · 2 · Média · CORRIGIR
  - **Problema:** "Ativo" no selo e "Em uso" no filtro.
- **SP-2, VE-13** · 2 · Baixa · CORRIGIR
  - **Problema:** erro de conexão fora do padrão, e "Colaborador / motorista responsável".
- **VE-14** · 2/3 · Média · CORRIGIR
  - **Problema:** CRLV com "o que a IA leu", selo "Recomendado" e caixa fixa citando a Anthropic.
- **ES-7** · 5 · Baixa · CORRIGIR
  - **Problema:** dicas de 50 a 90 palavras no estoque e nas notas.
- **NF-3** · 3 · Média · CORRIGIR
  - **Problema:** parágrafo fixo no topo das notas vindas de Contas a pagar.
- **VE-15** · 3 · Média · CORRIGIR
  - **Problema:** caixa fixa de veículo inativo.
- **ES-8** · 3/5 · Média · CORRIGIR
  - **Problema:** avisos fixos de permissão em notas, preço, financeiro, pedido, veículo e checklist.
- **NF-4** · 3/5 · Baixa · CORRIGIR
  - **Problema:** textos fixos na importação e na conciliação.
- **VE-16** · 4/5 · Média · CORRIGIR
  - **Problema:** obrigatórios ditos três vezes no Novo veículo.
- **NF-5** · 4 · Média · CORRIGIR
  - **Problema:** até 5 faixas empilhadas na nota lançada.
- **VE-17, ES-9** · 4 · Baixa · CORRIGIR
  - **Problema:** o bloco do CRLV fica sempre no topo, e há três jeitos de abrir o extrato.
- **ES-10** · 9 · Baixa · CORRIGIR
  - **Problema:** "(ex.: Field Control)" na dica do estoque.
- **VE-18** · 9 · Baixa · PROPOSTA e COMPARTILHADO
  - **Problema:** aviso de veículo fixo em 30 dias.
- **CT-4** · 9 · Baixa · PROPOSTA
  - **Problema:** um único "Almoxarifado", sem cadastro de locais de estoque.
- **ES-11** · 10 · Média · CORRIGIR e COMPARTILHADO
  - **Problema:** três tipos de cabeçalho.
- **ES-12** · 10 · Média · CORRIGIR
  - **Problema:** 7 selos de status diferentes.
- **ES-13** · 10 · Média · CORRIGIR, e COMPARTILHADO o componente de segmento
  - **Problema:** abas e segmentos feitos de vários jeitos.
- **ES-14, SP-3, VE-19, CT-5** · 10 · Baixa · CORRIGIR
  - **Problema:** botões soltos; devolução diferente da separação; período fora do padrão; rodapé que cobre o menu.
- **ES-15** · 10 · Média · CORRIGIR
  - **Problema:** sem `loading.tsx` em notas, separação, devolução, contagens, ocorrências e veículo.
- **ES-16** · 10 · Baixa · CORRIGIR
  - **Problema:** sem permissão, três destinos diferentes.

### 3.6 Colaboradores, equipes e App do colaborador

- **COL-01** · 8 · Alta · CORRIGIR (PR 1)
  - **Problema:** a ficha manda ao navegador banco, agência, conta, PIX, titular, PIS, CTPS, filiação e GPS (`colaboradores/[id]/editar/page.tsx:111-117`).
- **COL-02** · 6 · Alta · CORRIGIR (PR 1)
  - **Problema:** cerca de 10 consultas em fila na ficha, `temModulo` repetido e a detecção de "sem notificação" da empresa inteira para uma pessoa.
- **COL-03** · 6 · Média · CORRIGIR (PR 1)
  - **Problema:** 5 rodadas em série na lista.
- **COL-04** · 6 · Alta · CORRIGIR (PR 1)
  - **Problema:** `/api/tecnicos` e `/api/equipes` trazem a foto base64 de todo mundo.
- **COL-05** · 1/4 · Média · PROPOSTA
  - **Problema:** quatro controles para o status na lista: chips, select e checkbox.
- **COL-06** · 1/2 · Baixa · PROPOSTA
  - **Problema:** o chip "Técnicos" repete o filtro Função, que oferece Motorista e Outro, que a ficha não grava mais.
- **COL-07** · 8 · Média · CORRIGIR (PR 1)
  - **Problema:** o vazio sem filtro não tem botão.
- **COL-08** · 1 · Baixa · CORRIGIR
  - **Problema:** a ordenação "admissão" não tem coluna.
- **COL-09** · 2/10 · Baixa · CORRIGIR
  - **Problema:** "{n} ativ." com ícone de pessoas.
- **COL-10** · 10/4 · Baixa · CORRIGIR
  - **Problema:** no cadastro rápido, o exemplo faz papel de valor, e o CREA aparece sem RT.
- **COL-11** · 7/8 · Média · PROPOSTA
  - **Problema:** depois de criar, a tela volta à lista, e as abas Documentos e Folha dizem "salve primeiro".
- **COL-12** · 1 · Média · PROPOSTA
  - **Problema:** dois jeitos de inativar: status "Inativo" e o botão.
- **COL-13** · 1 · Média · PROPOSTA
  - **Problema:** três telefones.
- **COL-14** · 4/10 · Média · PROPOSTA
  - **Problema:** Assinatura e Dados de pagamento ficam fora das abas, abaixo do Salvar.
- **COL-15** · 8 · Média · PROPOSTA
  - **Problema:** os dados da admissão não aparecem nem se editam na ficha.
- **COL-16** · 3 · Média · CORRIGIR (PR 1)
  - **Problema:** textos fixos de competências, acesso ao app, assinatura, pagamento e inativo.
- **COL-17** · 2 · Alta · CORRIGIR
  - **Problema:** "App do colaborador", "app do técnico" e "app de campo" para o mesmo app.
  - **Correção:** o PR 1 já tirou o "app do técnico" da ficha; o resto entra junto do vocabulário (seção 5.1).
- **COL-18** · 2 · Média · CORRIGIR (PR 1)
  - **Problema:** textos que citam telas que saíram: "aba Campo de Equipes" e "lista padrão" de equipes.
- **COL-19, COL-20** · 2/5 · Baixa · CORRIGIR
  - **Problema:** verbos e caminhos diferentes, e dicas longas.
- **COL-21** · 1 · Baixa · CORRIGIR (PR 1)
  - **Problema:** `somenteLeitura` e `podeEditar` não acontecem nunca na ficha.
- **COL-22** · 9/7 · Baixa · CORRIGIR
  - **Problema:** as sugestões de especialidade são fixas: Split, VRF, Chiller…
  - **Correção:** sugerir as da empresa.
- **COL-23** · 6/8 · Média · CORRIGIR (PR 1)
  - **Problema:** competências diz "Nenhum tipo de OS cadastrado" enquanto carrega.
- **COL-24** · 4 · Baixa · PROPOSTA
  - **Problema:** "Perfil de acesso" fica longe de "Acesso ao app".
- **EQP-01 (equipes)** · 1/10 · Média · PROPOSTA
  - **Problema:** o montador da gaveta e a ficha de equipe editam as mesmas coisas, com dois jeitos de escolher cor.
- **EQP-02 (equipes)** · 6/4 · Média · CORRIGIR
  - **Problema:** a ficha de equipe carrega todos com foto (resolvido pelo PR 1), e a lista de membros não tem busca.
- **EQP-03 (equipes)** · 6 · Baixa · CORRIGIR
  - **Problema:** "Salvar composição" regrava todas as equipes.
- **EQP-04 (equipes)** · 10 · Baixa · CORRIGIR
  - **Problema:** o erro da ficha de equipe aparece numa faixa, e não no campo.
- **EQP-05 (equipes)** · 1 · Baixa · CORRIGIR
  - **Problema:** `equipes-view.tsx` não tem uso fora dos testes.
- **EQP-07 (equipes)** · 8 · Baixa · CORRIGIR
  - **Problema:** "Ninguém aqui." aparece sem o atalho de cadastro.
- **APP-01** · 8 · Média · CORRIGIR
  - **Problema:** o App do colaborador tem 10 seções, um Salvar no fim e nenhum aviso de alteração não salva.
- **APP-02, APP-03** · 10/4 · Baixa · CORRIGIR
  - **Problema:** cabeçalho próprio e títulos duplos nas seções.
- **APP-04** · 2 · Baixa · PROPOSTA
  - **Problema:** "Exibir…" e "Esconder…" com sentido oposto no mesmo grupo.
- **APP-05, APP-06** · 3/5 · Baixa · CORRIGIR
  - **Problema:** textos fixos e dicas de 3 a 5 frases.
- **APP-07** · 6 · Baixa · CORRIGIR
  - **Problema:** o salvar faz 3 gravações em fila e pode salvar pela metade.
- **APP-08** · 4 · Baixa · PROPOSTA e COMPARTILHADO
  - **Problema:** Conversas e Setores dentro do App do colaborador.

### 3.7 Vistos só nos prints

- **P-01** · 10 · Baixa · COMPARTILHADO
  - **Problema:** os botões flutuantes "Frivo IA" e "Anotar" ficam empilhados sobre o conteúdo no canto da tela (`dashboard-1366.jpg`).
- **P-02** · 2 · Baixa · COMPARTILHADO
  - **Problema:** a trilha corta os nomes ("Colaborad… › Detal… › Edi…"), mesmo com espaço sobrando no cabeçalho.
- **P-03** · 9 · Média · COMPARTILHADO
  - **Problema:** o rodapé do menu diz "frivo by Termofrio" para qualquer empresa (`components/layout/frivo-logo.tsx:36`).
- **P-04** · 10 · Baixa · COMPARTILHADO
  - **Problema:** em 390, o título "Colaboradores" fica sob os botões do cabeçalho (`colaboradores-390.jpg`).

## 4. PRs de correção (passo 2)

Um PR por grupo de telas, só com itens CORRIGIR. Cada PR traz prints antes e depois, testes e a seção Multiempresa.

| PR | Grupo | Itens principais |
|---|---|---|
| 1 | Colaboradores e equipes | COL-01, 02, 03, 04, 07, 16, 18, 21, 23; EQP-02 (fotos) |
| 2 | Ordens de serviço | OS-1 a OS-8 (velocidade), OS-10 a 16, 18, 19, 21, 23, 25 a 34, 37 a 41, 43, 45 a 48, 50 |
| 3 | Clientes, equipamentos e QR | CLI-01, EQP-01 (um botão de QR), VEL-01 a 08, QR-01, QR-02, CLI-09 a 13, EQP-02, 03, 06, LNG-01 a 04, 06, 07, TXT-01 a 04, VIS-02, 04, 06, 07 |
| 4 | Contratos, PMOC e orçamentos | CT-01, 02, 04 a 06, 09 a 22; PM-01 a 03, 06 a 08, 11, 12; OR-01 a 05, 08 a 12; CM-02, 03, 05 a 09 |
| 5 | Painel, agenda, pendências, mapa e projetos | V-01 a 04, CAL-01 a 08, 10, 12, 13, PEN-02, PRJ-01 a 05, 07, 08, 11, 12, DSH-01 a 03, 07, 09, MAP-01, 02, GER-04 |
| 6 | Ocorrências, estoque e veículos | OC-1 a 9, 11, 12; SP-1 a 3; NF-1 a 5; ES-1 a 4, 7 a 16; VE-1 a 3, 5, 6, 10 a 17, 19; CT-1, 2, 5 |

Grupos grandes podem virar dois PRs, um de velocidade e outro de texto e consistência.

### 4.1 Anotações do Edione (06 e 07/12): itens decididos

Fonte: tabela `anotacoes_internas`. Entram nos PRs como decididos.

| PR | Item | Observação |
|---|---|---|
| 1 | Sem o símbolo de coroa do líder; o líder fica com o selo "Líder" | Lista de colaboradores, equipes e quadro |
| 1 | Quadro de equipes refeito: nome inteiro, uma pessoa por linha, retorno visual ao arrastar, menu para adicionar, mover, definir líder e tirar sem arrastar | |
| 1 | Usuários do sistema fora da lista de colaboradores | Aguarda a regra (seção 4.2) |
| 2, 5 | Foto do colaborador ou da equipe no calendário e na lista de OS | O avatar compartilhado é da sessão Configurações (seção 6) |
| 2 | Coluna Tipo de OS na lista | |
| 2 | Conferência de materiais dentro da OS: aviso na aba Materiais, filtro "Materiais a conferir" na lista, contador em Pendências | Tirar o item do menu é pedido (seção 6) |
| 3 | Aba QR do equipamento diz "Nenhuma ordem de serviço registrada" com atendimentos feitos | Consulta a corrigir |
| 3 | Filtro de situação Parado e Atenção na lista de equipamentos | |
| 3 | Alterações feitas pelo técnico como pendência: contador em Pendências e aviso na página do equipamento | Tirar "Conferir cadastro" do menu é pedido (seção 6) |
| 3 | Lista de clientes: visualização rápida, telefone abre o WhatsApp, CNPJ copia, status financeiro só como aviso de inadimplente, número de OS abre as OS do cliente, "Mostrar inativos" mostra só os inativos | |
| 3 | Ficha e edição do cliente: "Exige pedido de compra" com Para faturar ou Para executar e faturar; "Reembolsa as despesas de campo" sai da tela (coluna fica); texto do CEP; aba Comunicação e Histórico organizada, entre as últimas, com filtro pela data de agendamento; convite de acesso ao portal no bloco do e-mail de login | |
| 3 | Localizações: CNPJ com consulta (razão social, fantasia e endereço, sem trocar o nome dado), contato responsável, copiar endereço, compartilhar, abrir no mapa, nome da principal com a razão social | |
| 3 | "Boleto único mensal" sai da tela do cliente (a coluna fica, sem UPDATE); "Agrupa adicionais na fatura" fica no cliente por enquanto | Decidido em 07/12; ver seção 4.2 |
| 3 | Tabela de preços: a seleção fica no cliente até a tela de Tabelas de preços escolher os clientes | Decidido em 07/12; pedido na seção 6 |
| 4 | ART cadastrada no contrato e no PMOC, com os dados lidos de um lugar só | Tirar "ARTs" do menu é pedido; uso nos PDFs e no portal é pedido à sessão Relatórios |
| 5 | Painel sem saudação e sem texto, com indicadores objetivos | |
| 5 | Agendar exige horário, com sugestão de horário padrão configurável; as OS sem horário ficam no grupo "A definir horário", sem UPDATE | |
| 5 | Calendário mais compacto; todos os filtros conferidos clicando | |
| 6 | Veículo: campo Equipe só aparece se o motorista tem equipe e é só leitura | |
| 6 | Despesas do veículo com vencimento (seguro, IPVA, licenciamento) geram as contas a pagar com a função do Financeiro e avisam em Pendências X dias antes (padrão 30) | |
| 7 | Conversas: nome completo ao passar o mouse; coluna da lista redimensionável no computador, com a largura lembrada e fonte menor | |

### 4.2 Conflitos e dependências

- **Usuários na lista de colaboradores (decidido 07/12):** a regra fica como está: a lista mostra só o cadastro de colaboradores, e um login sem colaborador não aparece. Os dois cadastros de colaborador com o nome do Edione são dado dele: o código não esconde nem altera. A decisão de inativar um deles é do Edione.
- **Boleto único mensal (decidido 07/12):** nenhuma regra lê o campo. Sai só da tela do cliente (PR 3); a coluna fica, sem UPDATE.
- **Agrupa adicionais na fatura (decidido 07/12):** fica no cliente por enquanto. A troca da leitura no faturamento é combinada com a sessão Financeiro.
- **Tabela de preços (decidido 07/12):** a seleção fica no cliente até a tela de Tabelas de preços escolher os clientes (pedido à sessão Configurações, seção 6).
- **Horário padrão da agenda e dias de aviso do veículo:** a coluna e o padrão de fábrica entram aqui; o campo na tela de Configurações é pedido.
- **Foto do colaborador (PR 2):** a causa não era o avatar. A foto de perfil (Meu perfil e o primeiro acesso do app) é gravada no login, e as telas liam só a foto da ficha do colaborador. A regra agora é uma só (`lib/colaborador/foto-server.ts`): a foto da ficha ou, sem ela, a de perfil do login com o mesmo e-mail na empresa. O avatar compartilhado já mostra a foto quando recebe o endereço. O calendário passa a usar a mesma regra no PR 5.
- **Duas conferências de material na lista de OS (OS-36):** o filtro novo "Materiais a conferir" (o que o técnico usou, conferido pelo operacional) fica ao lado do "Material de campo a conferir" (o preço do material para a cobrança, PJ4.2). Os dois aparecem só com algo pendente e para quem pode conferir. Juntar os dois continua na proposta 5.2.
- **Página "Conferir materiais":** continua no endereço de sempre (favoritos e links antigos funcionam) até a sessão Configurações tirar o item do menu (seção 6). A aprovação em lote segue nela.

### 4.3 O que espera o Edione (08/12)

Os PRs de correção dos grupos 1 a 7 estão abertos ou publicados. O que falta depende de uma decisão:

1. **Custo médio na formação de preço (#633):** a regra "custo sempre pelo custo médio" vale também para o preço de venda por margem, kits e composição, margem do orçamento, comissões e sugestão de produto na nota de compra? Hoje esses partem do último custo de compra. Se valer, é um PR à parte, combinado com a sessão Financeiro (comissões).
2. **Aba QR Code da edição do equipamento (proposta 5.3, EQP-01):** tirar a aba e o cartão QR da Ficha técnica, já que o botão único da ficha (#635) cobre imprimir, baixar e vincular.
3. **Vocabulário ainda aberto (5.1):** "App do colaborador" com "técnico" só como função, e "Etiqueta" para o adesivo do QR.
4. **Propostas da seção 5 ainda sem decisão:** 5.2 (OS-9, 17, 20, 22, 24, 35, 36, 49); 5.3 (CLI-02, 03, 05, 06, 08; EQP-04, 05; TXT-05); 5.4 (PM-04, 05, 09, 10; OR-06); 5.5 (DSH-04 a 06; CAL-09, CAL-11; PRJ-06, PRJ-10); 5.6 (VE-7 a 9; ES-6; OC-10; o CT-4 já ficou para depois do lançamento); 5.7 (COL-05, 06, 11, 12, 14, 15, 24; equipes; APP-04, APP-08).
5. **Retorno programado:** o rascunho das três telas espera aprovação; depois, um PR por parte.
6. **Dado do Edione:** qual dos dois cadastros de colaborador com o nome dele fica ativo (seção 4.2). O código não mexe.

Sem decisão, mas na fila de publicação:

- **"Projeto" para "Obra" nos textos das telas de obras:** PR próprio depois que o #641 entrar (os dois mexem nos mesmos arquivos).
- **Prontos para publicar, com CI verde ou rodando:** #615, #617, #621, #627, #628, #631, #632, #633, #635, #639, #640, #641, #642.

## 5. Propostas para aprovar (passo 3, sem código)

Cada proposta diz o que muda para quem usa. Nenhuma tem código; esperam a decisão.

**Aprovadas pelo Edione em 07/12, 20:21.** Entram em PR dentro dos grupos; nada apaga dado, e UPDATE, se precisar, vai em arquivo separado. As que não estão nesta lista continuam esperando.

| Proposta | Decisão |
|---|---|
| 5.1 Vocabulário | Local, Obra, Agenda, Painel, Fluido refrigerante; Excluir só para apagar, Inativar para tirar das listas, Remover para desvincular, Cancelar para OS e orçamento. Registrado em `docs/vocabulario.md`. "App do colaborador" e "Etiqueta" continuam esperando. |
| 5.4 CT-03, CT-07, CT-08 | Renovação nunca automática: o sistema avisa antes do fim da vigência e o usuário clica em Renovar, já com o reajuste. "Aguardando assinatura" passa a funcionar. Os prazos de aviso viram configuração da empresa, com o padrão de hoje. |
| 5.4 OR-07 e PRJ-09 | Orçamento aprovado vira contrato ou obra, já preenchido. |
| 5.6 ES-5, CT-3, CT-4 | Ajuste e Inventário viram um só; custo sempre pelo custo médio; vários depósitos fica para depois do lançamento. |
| 5.3 CLI-04, CLI-07 | O Segmento volta ao formulário do cliente; o interruptor "Portal ativo" sai (o acesso é pelo convite). |
| 5.7 COL-13 | Colaborador com um telefone só e a chave "É WhatsApp". O cadastro de colaborador de teste do Edione fica como está. |

### 5.1 Vocabulário único (decidir uma vez, valer para tudo)
- **Lugar do cliente:** "Local", no lugar de Endereço, Unidade e Local de atendimento.
- **Obra:** "Projeto" ou "Obra", só um dos dois.
- **Agenda:** "Agenda" ou "Calendário", só um dos dois; e "Painel" no lugar de "Dashboard".
- **O app:** "App do colaborador"; "técnico" só como função.
- **Tirar algo:**
  - "Excluir" só para apagar;
  - "Remover" para desvincular;
  - "Inativar" para tirar das listas;
  - "Cancelar" para OS e orçamento.
- **Material:** "Etiqueta" para o adesivo físico do QR; "Fluido refrigerante" no lugar de Gás.

### 5.2 Ordens de serviço
- **OS-9:** filtrar a lista pelos mesmos estágios da coluna (Aberta, Agendada, Em execução, Concluída, Faturada).
- **OS-17:** seção "Serviço" logo depois do cliente, com tipo, descrição e prazo.
- **OS-20 e OS-22:** pendências só no "O que falta", com a ação; uma conversa só no Resumo.
- **OS-24:** o ajuste manual oferece só os estágios.
- **OS-35:** "Gerar medição" num lugar só, o cabeçalho, com uma regra só.
- **OS-36:** uma conferência de material só, com um caminho.
- **OS-49:** no celular, a lista abre com os cartões e os filtros ficam atrás de um botão.

### 5.3 Clientes e equipamentos
- **EQP-01 (parte que tira opção):** tirar a aba QR Code da edição do equipamento e o cartão duplicado da Ficha técnica. O botão único da ficha (PR 3) cobre imprimir, baixar e vincular.
- **CLI-02, CLI-05:**
  - as chaves de e-mail do cliente ganham tela na aba Comunicação, ou saem;
  - o WhatsApp some até funcionar.
- **CLI-03, CLI-04, CLI-07:**
  - telefone e e-mail do cadastro mostrados na ficha;
  - o Segmento volta ao formulário ou sai do filtro;
  - o interruptor "Portal ativo" sai.
- **CLI-06:** uma regra de salvar só no cliente.
- **CLI-08:** contagem de equipamentos por local na ficha do cliente e "Equipamento" no "Novo ▾".
- **EQP-04, EQP-05, TXT-05:**
  - edição sem a aba Atendimentos;
  - unidade externa num lugar só;
  - garantia uma vez só na ficha.

### 5.4 Contratos, PMOC e orçamentos
- **CT-03, GER-05, VE-18:** os prazos de aviso viram configuração da empresa: contratos vencendo, frota, garantia, fora da faixa e garantia da obra. O padrão de fábrica é o de hoje.
- **CT-07, CT-08:** decidir se "Aguardando assinatura" e a renovação automática existem. Se não existirem, saem do código.
- **PM-04, PM-05, PM-09, PM-10:**
  - RT só pelo cadastro;
  - reagendar ao salvar, com prévia;
  - laudos numa aba;
  - configuração do PMOC em Configurações.
- **OR-06:** o documento do orçamento no alto, e o resto em abas.
- **OR-07:** orçamento aprovado vira contrato pré-preenchido. A alternativa é tirar o tipo "Proposta de contrato".
- **PRJ-09:** "Gerar obra" a partir do orçamento aprovado.

### 5.5 Painel, agenda e projetos
- **DSH-04, DSH-05, DSH-06:**
  - Painel com os números do negócio e Pendências com a fila de ação;
  - "Personalizar" guardado por usuário.
- **CAL-09, CAL-11:**
  - a mesma regra de hora na Nova OS e no Aceitar;
  - um jeito só de ver o dia cheio.
- **PRJ-06, PRJ-10:** agrupar as 13 abas do projeto e dar prazo para tirar as medições antigas.

### 5.6 Estoque, veículos e ocorrências
- **ES-5, CT-3:**
  - Ajuste e Inventário viram um só;
  - um critério de custo só.
- **CT-4:** cadastro de locais de estoque (mais de um depósito).
- **VE-7, VE-8, VE-9:**
  - um controle de inativos;
  - seguro e revisão num lugar só;
  - inativar só pelo botão.
- **ES-6:** preço e dados fiscais saem do extrato.
- **OC-10:** mostrar a gravidade da ocorrência ou deixar de gravá-la.

### 5.7 Colaboradores e equipes
- **COL-05, COL-06, COL-12:**
  - um controle de status na lista;
  - filtro de função com os dois conceitos da ficha;
  - inativar só pelo botão.
- **COL-11, COL-14, COL-15, COL-24:**
  - depois de criar, abrir a ficha;
  - Assinatura, Pagamento e Documentos pessoais como abas;
  - Perfil de acesso na aba Acesso.
- **COL-13:** um telefone com a chave "É WhatsApp".
- **EQP-01 (equipes):** o montador como única porta de nome, membros e líder; a ficha só com veículos, observações e inativar.
- **APP-04, APP-08:**
  - "Mostrar valores" no lugar de "Esconder valor";
  - Conversas e Setores numa tela própria.

## 6. Pedidos à sessão Configurações+Velocidade (COMPARTILHADO)

| Pedido | Onde | Origem |
|---|---|---|
| Menu e trilha com o vocabulário aprovado (`docs/vocabulario.md`): "Obras", "Agenda", "Painel". Feito pela sessão Configurações em 08/12 | `components/layout/sidebar.tsx`, `mobile-bottom-nav.tsx`, `header.tsx` | GER-01, GER-02, 5.1 |
| Componentes comuns com o vocabulário: "Inativar" só para tirar das listas; o texto padrão de `InativarRegistro` e de `select-cadastro-rapido` segue o termo de cada tela | `components/ui` | 5.1 |
| App do colaborador com o vocabulário (Local, Remover, Fluido refrigerante), na sessão do app | `app/(tecnico)`, `lib/tecnico` | 5.1 |
| Variante do `PageHeader` sem "voltar", com contador e selo | `components/ui/page-header.tsx` | GER-03, VIS-01, CM-02, ES-11 |
| Um `Kpi` só | `components/ui/kpi.tsx` e `components/dashboard/ui.tsx` | DSH-08 |
| Contagens do sino em paralelo | `lib/alertas/sino-server.ts` | PEN-01 |
| Mensagem padrão de erro de rede | constante em lib comum | OS-42, LNG-05, CM-09, SP-2 |
| Link do sino "Etapas vencendo hoje" com o filtro certo; etapas no menu | `components/layout/header.tsx` | OS-44 |
| Item de menu "Checklist" para `/veiculos/checklist` | `sidebar.tsx` | VE-4 |
| "Conferir cadastro" com a mesma permissão da página | `sidebar.tsx` | GER-06 |
| `ListaVazia` com ação de criar | `components/listagem` | CM-01 |
| Um mapa de tom para o status do contrato | `lib/utils.ts` | CM-04 |
| Uma estrutura de lista (busca, filtros, paginação) | `components/listagem` | VIS-05 |
| Componente de segmento (botões de opção) | `components/ui` | ES-13 |
| Prazos de aviso configuráveis (proposta 5.4 aprovada em 07/12): o campo na tela de Configurações | Configurações | CT-03, GER-05, VE-18 |
| Configuração do PMOC em Configurações, se aprovada | Configurações | PM-10 |
| "frivo by Termofrio" no rodapé do menu | `components/layout/frivo-logo.tsx` | P-03 |
| Trilha sem cortar nomes quando há espaço | `components/layout/header.tsx` | P-02 |
| "Frivo IA" e "Anotar" sem cobrir o conteúdo | layout | P-01 |
| Título da página sem ficar sob os botões do cabeçalho em 390 (ex.: Colaboradores) | `components/ui/page-header.tsx` | P-04 |
| Tirar do menu "Conferir materiais", "Conferir cadastro" e "ARTs" quando os PRs 2, 3 e 4 levarem cada um para dentro da tela | `sidebar.tsx`, `header.tsx` | 4.1 |
| Avatar compartilhado com a cor da equipe (a foto do colaborador já aparece: a fonte foi corrigida no PR 2) | `components/ui/avatar-tecnico.tsx`, `avatar-stack.tsx` | 4.1 |
| Total da lista em um lugar só (hoje na pílula do título, na barra e na paginação), igual em todas as listas | `components/listagem`, `page-header.tsx` | OS-11 |
| Etiqueta do pedido recebido pelo portal sem o travessão antes de "conferir", igual no filtro e na etiqueta (sessão Financeiro+Portais) | `lib/pedido-cliente/lembretes.ts` | OS-14 |
| Escolha dos clientes na tela de Tabelas de preços | `components/cadastros/editores/editor-tabela-preco.tsx` | 4.2 |
| Campo "Horário padrão ao agendar" e "Avisar despesas do veículo com X dias" em Configurações | Configurações | 4.1 |
| Dados da ART do contrato e do PMOC nos PDFs e no portal (sessão Relatórios) | PDFs, portal | 4.1 |
| "Agrupa adicionais" lido do contrato no faturamento (sessão Financeiro) | `lib/faturamento` | 4.2 |
| `MultiSelect` comum com `aria-label` e largura cheia, para a Agenda deixar o próprio | `components/listagem/listagem-ui.tsx` | CAL-07 |
| "Sem dono" na tela de Atendimento igual à Agenda: "Sem atendente" (sessão de Conversas) | `components/atendimento/atendimento-tela.tsx`, `lib/whatsapp/atendimento.ts` | CAL-13 |
