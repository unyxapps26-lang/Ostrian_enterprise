-- IMO: matriz Atacado/Varejo, versão 1 (seção 5 do plano IMO). 72 requisitos.
-- Idempotente: só cria se a matriz ainda não existe.
do $$
declare v_matrix uuid;
begin
  if exists (select 1 from public.imo_matrices where code = 'retail_core') then return; end if;

  insert into public.imo_matrices (code, segment, version, title, changelog)
  values ('retail_core', 'retail_store', 1, 'Atacado / Varejo — operação', 'Versão inicial a partir do plano IMO 1.0.')
  returning id into v_matrix;

  insert into public.imo_requirements
    (matrix_id, code, dimension, area, title, priority, applicability, critical, app_route, sort)
  select v_matrix, r.* from (values
  -- Básicos
  ('VAR-B-GC-01', 'gestao', 'Gestão e cadastros', 'Cadastro do estabelecimento', 'basic', 'mandatory', false, '/app/settings', 10),
  ('VAR-B-GC-02', 'pessoas', 'Gestão e cadastros', 'Cadastro de funcionários e responsáveis', 'basic', 'mandatory', false, '/app/employees', 20),
  ('VAR-B-GC-03', 'gestao', 'Gestão e cadastros', 'Cadastro de clientes', 'basic', 'mandatory', false, '/app/customers', 30),
  ('VAR-B-GC-04', 'gestao', 'Gestão e cadastros', 'Cadastro de fornecedores', 'basic', 'mandatory', false, '/app/suppliers', 40),
  ('VAR-B-GC-05', 'processos', 'Gestão e cadastros', 'Cadastro de produtos e categorias', 'basic', 'mandatory', false, '/app/pos/products', 50),
  ('VAR-B-GC-06', 'processos', 'Gestão e cadastros', 'Cadastro de unidades de venda e embalagem', 'basic', 'mandatory', false, '/app/pos/products', 60),
  ('VAR-B-GC-07', 'gestao', 'Gestão e cadastros', 'Definição de setores e responsabilidades', 'basic', 'mandatory', false, '/app/branches', 70),
  ('VAR-B-GC-08', 'processos', 'Gestão e cadastros', 'Registro de ocorrências', 'basic', 'mandatory', false, '/app/notes', 80),
  ('VAR-B-PM-01', 'processos', 'Produtos e movimentações', 'Controle básico de entradas e saídas', 'basic', 'mandatory', false, '/app/stock', 90),
  ('VAR-B-PM-02', 'processos', 'Produtos e movimentações', 'Registro de compras e recebimentos', 'basic', 'mandatory', false, '/app/purchases', 100),
  ('VAR-B-PM-03', 'processos', 'Produtos e movimentações', 'Controle de estoque disponível', 'basic', 'mandatory', false, '/app/stock', 110),
  ('VAR-B-PM-04', 'processos', 'Produtos e movimentações', 'Identificação de produtos e embalagens', 'basic', 'mandatory', false, '/app/pos/products', 120),
  ('VAR-B-PM-05', 'processos', 'Produtos e movimentações', 'Registro de devoluções', 'basic', 'mandatory', false, '/app/pos/sales', 130),
  ('VAR-B-PM-06', 'processos', 'Produtos e movimentações', 'Registro de transferências entre filiais', 'basic', 'conditional', false, '/app/stock', 140),
  ('VAR-B-VE-01', 'financeiro', 'Vendas', 'Registro de vendas', 'basic', 'mandatory', false, '/app/pos/sell', 150),
  ('VAR-B-VE-02', 'gestao', 'Vendas', 'Identificação da modalidade de venda: atacado, varejo ou ambas', 'basic', 'mandatory', false, '/app/settings', 160),
  ('VAR-B-VE-03', 'financeiro', 'Vendas', 'Cadastro de condições comerciais (tabelas de preço e prazos)', 'basic', 'mandatory', false, '/app/commercial', 170),
  ('VAR-B-VE-04', 'financeiro', 'Vendas', 'Registro de descontos', 'basic', 'mandatory', false, '/app/pos/discounts', 180),
  ('VAR-B-VE-05', 'financeiro', 'Vendas', 'Acompanhamento básico de vendas por período', 'basic', 'mandatory', false, '/app/pos/sales', 190),
  ('VAR-B-PO-01', 'pessoas', 'Pessoas e operação', 'Cadastro e associação de funcionários às atividades', 'basic', 'mandatory', false, '/app/allocation', 200),
  ('VAR-B-PO-02', 'processos', 'Pessoas e operação', 'Organização de tarefas', 'basic', 'mandatory', false, '/app/checklists', 210),
  ('VAR-B-PO-03', 'pessoas', 'Pessoas e operação', 'Registro de presença ou escala', 'basic', 'conditional', false, '/app/schedules', 220),
  ('VAR-B-PO-04', 'pessoas', 'Pessoas e operação', 'Responsáveis por estoque, vendas e expedição definidos', 'basic', 'mandatory', false, '/app/employees', 230),
  -- Essenciais
  ('VAR-E-EA-01', 'processos', 'Estoque e armazenagem', 'Controle por unidade, caixa, fardo, pacote ou outra embalagem', 'essential', 'mandatory', false, '/app/pos/products', 240),
  ('VAR-E-EA-02', 'processos', 'Estoque e armazenagem', 'Conversão entre unidades de compra e venda', 'essential', 'mandatory', false, '/app/purchases', 250),
  ('VAR-E-EA-03', 'processos', 'Estoque e armazenagem', 'Estoque mínimo e máximo', 'essential', 'mandatory', false, '/app/stock', 260),
  ('VAR-E-EA-04', 'processos', 'Estoque e armazenagem', 'Inventários periódicos', 'essential', 'mandatory', false, '/app/stock', 270),
  ('VAR-E-EA-05', 'financeiro', 'Estoque e armazenagem', 'Controle de giro', 'essential', 'mandatory', false, '/app/reports', 280),
  ('VAR-E-EA-06', 'qualidade', 'Estoque e armazenagem', 'Identificação de divergências de estoque', 'essential', 'mandatory', false, '/app/stock', 290),
  ('VAR-E-EA-07', 'gestao', 'Estoque e armazenagem', 'Planejamento de reposição', 'essential', 'mandatory', false, '/app/purchases', 300),
  ('VAR-E-EA-08', 'recursos', 'Estoque e armazenagem', 'Organização de endereços de armazenagem', 'essential', 'conditional', false, '/app/stock', 310),
  ('VAR-E-EA-09', 'qualidade', 'Estoque e armazenagem', 'Controle de produtos próximos do vencimento', 'essential', 'conditional', false, '/app/stock', 320),
  ('VAR-E-PR-01', 'financeiro', 'Precificação e rentabilidade', 'Formação e atualização de preços', 'essential', 'mandatory', false, '/app/pos/products', 330),
  ('VAR-E-PR-02', 'financeiro', 'Precificação e rentabilidade', 'Controle de margem por produto', 'essential', 'mandatory', false, '/app/reports', 340),
  ('VAR-E-PR-03', 'financeiro', 'Precificação e rentabilidade', 'Diferenciação de preços por modalidade comercial', 'essential', 'mandatory', false, '/app/commercial', 350),
  ('VAR-E-PR-04', 'financeiro', 'Precificação e rentabilidade', 'Controle de descontos e promoções', 'essential', 'mandatory', false, '/app/pos/discounts', 360),
  ('VAR-E-PR-05', 'financeiro', 'Precificação e rentabilidade', 'Avaliação do custo de aquisição', 'essential', 'mandatory', false, '/app/purchases', 370),
  ('VAR-E-PR-06', 'financeiro', 'Precificação e rentabilidade', 'Rentabilidade por cliente ou categoria', 'essential', 'recommended', false, '/app/reports', 380),
  ('VAR-E-CF-01', 'gestao', 'Compras e fornecedores', 'Planejamento de compras', 'essential', 'mandatory', false, '/app/purchases', 390),
  ('VAR-E-CF-02', 'financeiro', 'Compras e fornecedores', 'Histórico de preços de compra', 'essential', 'mandatory', false, '/app/purchases', 400),
  ('VAR-E-CF-03', 'gestao', 'Compras e fornecedores', 'Comparação de fornecedores', 'essential', 'mandatory', false, '/app/suppliers', 410),
  ('VAR-E-CF-04', 'gestao', 'Compras e fornecedores', 'Controle de prazo de entrega', 'essential', 'mandatory', false, '/app/purchases', 420),
  ('VAR-E-CF-05', 'qualidade', 'Compras e fornecedores', 'Conferência de quantidades recebidas', 'essential', 'mandatory', false, '/app/purchases', 430),
  ('VAR-E-CF-06', 'qualidade', 'Compras e fornecedores', 'Registro de devoluções e divergências com fornecedores', 'essential', 'mandatory', false, '/app/purchases', 440),
  ('VAR-E-VC-01', 'financeiro', 'Vendas e clientes', 'Ticket médio', 'essential', 'mandatory', false, '/app/reports', 450),
  ('VAR-E-VC-02', 'financeiro', 'Vendas e clientes', 'Volume vendido por período', 'essential', 'mandatory', false, '/app/reports', 460),
  ('VAR-E-VC-03', 'financeiro', 'Vendas e clientes', 'Vendas por modalidade (atacado e varejo)', 'essential', 'conditional', false, '/app/reports', 470),
  ('VAR-E-VC-04', 'gestao', 'Vendas e clientes', 'Frequência de compra dos clientes', 'essential', 'mandatory', false, '/app/customers', 480),
  ('VAR-E-VC-05', 'financeiro', 'Vendas e clientes', 'Rentabilidade por cliente', 'essential', 'recommended', false, '/app/reports', 490),
  ('VAR-E-VC-06', 'gestao', 'Vendas e clientes', 'Acompanhamento de metas comerciais', 'essential', 'mandatory', false, '/app/commercial', 500),
  ('VAR-E-VC-07', 'qualidade', 'Vendas e clientes', 'Controle de devoluções e cancelamentos', 'essential', 'mandatory', false, '/app/pos/sales', 510),
  ('VAR-E-LE-01', 'processos', 'Logística e expedição', 'Organização da separação de pedidos', 'essential', 'conditional', false, '/app/commercial', 520),
  ('VAR-E-LE-02', 'processos', 'Logística e expedição', 'Controle de pedidos pendentes', 'essential', 'mandatory', false, '/app/commercial', 530),
  ('VAR-E-LE-03', 'qualidade', 'Logística e expedição', 'Registro de conferência', 'essential', 'conditional', false, '/app/commercial', 540),
  ('VAR-E-LE-04', 'processos', 'Logística e expedição', 'Controle de entregas', 'essential', 'conditional', false, '/app/deliveries', 550),
  ('VAR-E-LE-05', 'qualidade', 'Logística e expedição', 'Acompanhamento de atrasos e divergências', 'essential', 'conditional', false, '/app/deliveries', 560),
  ('VAR-E-PD-01', 'pessoas', 'Produtividade', 'Vendas por equipe e por vendedor', 'essential', 'mandatory', false, '/app/reports', 570),
  ('VAR-E-PD-02', 'pessoas', 'Produtividade', 'Produtividade de separação e expedição', 'essential', 'conditional', false, '/app/commercial', 580),
  ('VAR-E-PD-03', 'qualidade', 'Produtividade', 'Tempo de atendimento', 'essential', 'recommended', false, null, 590),
  ('VAR-E-PD-04', 'processos', 'Produtividade', 'Tempo de preparação de pedidos', 'essential', 'conditional', false, '/app/commercial', 600),
  ('VAR-E-PD-05', 'recursos', 'Produtividade', 'Acompanhamento da ocupação de recursos', 'essential', 'mandatory', false, '/app/allocation', 610),
  -- Indispensáveis
  ('VAR-I-01', 'conformidade', 'Controles indispensáveis', 'Controles fiscais e documentais aplicáveis', 'indispensable', 'mandatory', true, '/app/pos/fiscal', 620),
  ('VAR-I-02', 'conformidade', 'Controles indispensáveis', 'Rastreabilidade de lotes quando exigida ou necessária', 'indispensable', 'conditional', true, '/app/stock', 630),
  ('VAR-I-03', 'qualidade', 'Controles indispensáveis', 'Controle de validade e conservação dos produtos', 'indispensable', 'conditional', true, '/app/stock', 640),
  ('VAR-I-04', 'qualidade', 'Controles indispensáveis', 'Condições adequadas de armazenagem', 'indispensable', 'mandatory', true, '/app/checklists', 650),
  ('VAR-I-05', 'qualidade', 'Controles indispensáveis', 'Procedimentos para produtos danificados ou impróprios', 'indispensable', 'mandatory', true, '/app/stock', 660),
  ('VAR-I-06', 'pessoas', 'Controles indispensáveis', 'Segurança nas áreas de armazenagem e circulação', 'indispensable', 'mandatory', true, '/app/checklists', 670),
  ('VAR-I-07', 'pessoas', 'Controles indispensáveis', 'Procedimentos de prevenção de acidentes', 'indispensable', 'mandatory', true, '/app/forms', 680),
  ('VAR-I-08', 'conformidade', 'Controles indispensáveis', 'Controle de produtos sujeitos a exigências específicas', 'indispensable', 'conditional', true, '/app/pos/products', 690),
  ('VAR-I-09', 'conformidade', 'Controles indispensáveis', 'Registros de recebimento, devolução e movimentação quando exigidos', 'indispensable', 'mandatory', true, '/app/stock', 700),
  ('VAR-I-10', 'conformidade', 'Controles indispensáveis', 'Procedimento de retirada ou recolhimento de produtos', 'indispensable', 'conditional', true, null, 710),
  ('VAR-I-11', 'conformidade', 'Controles indispensáveis', 'Registro e tratamento de ocorrências críticas', 'indispensable', 'mandatory', true, '/app/notes', 720)
  ) as r(code, dimension, area, title, priority, applicability, critical, app_route, sort);

  update public.imo_matrices set status = 'published', published_at = now() where id = v_matrix;
end;
$$;
