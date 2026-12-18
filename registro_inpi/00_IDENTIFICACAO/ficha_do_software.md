# Ficha do software

| Campo | Informação |
|---|---|
| Nome do software | Unyx Enterprise |
| Tipo | Aplicação web (SaaS), acessada pelo navegador, sem versão para download |
| Finalidade | Sistema de gestão empresarial e operacional para supermercados, atacado e varejo, restaurantes e farmácias: operação de loja em tempo real (escalas, postos, intervalos), frente de caixa (PDV), gestão (financeiro, estoque, compras, comercial), relatórios e auditoria |
| URL de produção | https://ostrian.com.br/ |
| URL de homologação | Não há; o ambiente local (`npm run dev`) é usado para testes |
| Repositório principal | https://github.com/unyxapps26-lang/unyx_enterprise (anterior: https://github.com/unyxapp-bit/unyx_enterprise) |
| Linguagens | TypeScript (front-end e funções de servidor), SQL / PL/pgSQL (banco de dados) |
| Frameworks e bibliotecas principais | React 19, Vite 8, React Router 7, TanStack Query 5, Tailwind CSS 4, Radix UI / shadcn |
| Banco de dados | PostgreSQL gerenciado pelo Supabase (projeto `tctyxfedbbuycyvhafwk`), com Row Level Security |
| Funções de servidor | Supabase Edge Functions (Deno): `ai-agent`, `staff-admin`; e `atlas-bridge`, `ask-atlas` (integração com o Atlas) |
| Hospedagem | GitHub Pages, publicado por GitHub Actions a cada push na branch `main` |
| Tamanho | 250 arquivos TypeScript/TSX (cerca de 90 mil linhas) no front-end; 92 tabelas e 107 funções no banco |
| Início do desenvolvimento | 30/04/2026 (primeiro commit `81c86b5`, "Initial Unyx Enterprise setup") |
| Versão candidata | A definir no congelamento (ver `04_VERSAO_CONGELADA/README.md`) |
| Identificador da versão/commit | A definir no congelamento |
| Titular pretendido | Pessoa física: Marco Aurelio C. Prudente |
| Desenvolvedores | O titular, com assistentes de IA (ver `02_AUDITORIA/matriz_titularidade.md`) |
| Dependências de terceiros | Ver `02_AUDITORIA/inventario_dependencias.md` |
