// Cardápio digital: manda por e-mail o código que confirma o cadastro do cliente.
//
// POST JSON { org, email } (sem login; o cliente ainda não tem conta).
// O código é gerado e guardado (só o hash) por menu_login_start, que exige a chave de serviço;
// o envio é pela API do Resend (secret RESEND_API_KEY). A conferência do código é a função
// pública public_menu_login_verify, chamada direto pelo cardápio.
//
// Secrets: RESEND_API_KEY (obrigatório), MENU_EMAIL_FROM (opcional).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.105.1"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const FROM = Deno.env.get("MENU_EMAIL_FROM") ?? "Ostrian <nao-responda@unyxdigital.com.br>"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } })
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string)

function emailHtml(store: string, code: string) {
  const name = escapeHtml(store)
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<div style="max-width:440px;margin:24px auto;background:#ffffff;border-radius:16px;padding:28px">
  <p style="margin:0 0 4px;font-size:13px;color:#78716c">${name}</p>
  <h1 style="margin:0 0 12px;font-size:22px">Seu código de confirmação</h1>
  <p style="margin:0 0 20px;font-size:15px;line-height:1.5">Digite este código no cardápio para salvar o seu cadastro e usar em qualquer celular:</p>
  <p style="margin:0 0 20px;font-size:34px;font-weight:bold;letter-spacing:8px;text-align:center;background:#f5f5f4;border-radius:12px;padding:14px">${code}</p>
  <p style="margin:0;font-size:13px;line-height:1.5;color:#78716c">O código vale por 10 minutos. Se não foi você que pediu, é só ignorar este e-mail.</p>
</div>
<p style="text-align:center;font-size:11px;color:#a8a29e">Cardápio digital Ostrian</p>
</body></html>`
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405)

  const apiKey = Deno.env.get("RESEND_API_KEY")
  if (!apiKey) return json({ error: "O envio de e-mail do cardápio ainda não foi configurado." }, 503)

  let body: { org?: string; email?: string }
  try {
    body = await req.json()
  } catch {
    return json({ error: "Pedido inválido." }, 400)
  }
  const org = String(body.org ?? "")
  const email = String(body.email ?? "").trim().toLowerCase()
  if (!UUID.test(org) || !email) return json({ error: "Pedido inválido." }, 400)

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  })
  const { data, error } = await admin.rpc("menu_login_start", { p_org: org, p_email: email })
  if (error) return json({ error: error.message }, 400)
  const { code, store, returning } = data as { code: string; store: string; returning: boolean }

  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: [email],
      subject: `${code} é o seu código · ${store}`,
      html: emailHtml(store, code),
      text: `${store}\n\nSeu código de confirmação: ${code}\n\nO código vale por 10 minutos. Se não foi você que pediu, ignore este e-mail.`,
    }),
  })
  if (!sent.ok) {
    console.error("resend", sent.status, await sent.text())
    return json({ error: "Não foi possível mandar o e-mail agora. Tente de novo." }, 502)
  }
  return json({ ok: true, returning })
})
