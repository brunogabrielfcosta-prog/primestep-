// Post de antes e depois para Instagram (story/status e feed), no modelo do Canva da PrimeStep.
// Usa as fotos que já estão no relatório do cliente. Não vai para o cliente: fica salvo
// na tabela `posts_antes_depois` e no bucket privado `posts`, para baixar quando quiser.
import React, { useEffect, useMemo, useState } from "react";
import fundoStory from "./assets/post/fundo-story.jpg";
import fundoFeed from "./assets/post/fundo-feed.jpg";

const BUCKET_REL = "relatorios";
const BUCKET = "posts";
const TABELA = "posts_antes_depois";
const FORMATOS = ["story", "feed"];
const NOME_FORMATO = { story: "Story / status", feed: "Feed" };

// Medidas copiadas do modelo do Canva (1080x1920). O feed (1080x1350) segue o mesmo desenho.
const LAYOUT = {
  story: {
    W: 1080, H: 1920, fundo: fundoStory,
    fotos: [
      { x: 31.8, y: 221.8, w: 494.4, h: 625.9 }, { x: 562.6, y: 216.1, w: 494.4, h: 625.9 },
      { x: 31.8, y: 960, w: 496.9, h: 612.4 }, { x: 562.6, y: 960, w: 494.4, h: 625.9 },
    ],
    rotulos: [{ t: "ANTES", x: 364.7, y: 792.4, w: 350.6, h: 100.5 }, { t: "DEPOIS", x: 353.3, y: 1548.7, w: 350.6, h: 100.5 }],
    fonte: 44, arroba: { x: 887.5, y: 1628, px: 27 },
  },
  feed: {
    W: 1080, H: 1350, fundo: fundoFeed,
    fotos: [
      { x: 32, y: 62, w: 494, h: 540 }, { x: 554, y: 58, w: 494, h: 540 },
      { x: 32, y: 690, w: 494, h: 540 }, { x: 554, y: 690, w: 494, h: 540 },
    ],
    rotulos: [{ t: "ANTES", x: 388, y: 560, w: 304, h: 84 }, { t: "DEPOIS", x: 378, y: 1190, w: 304, h: 84 }],
    fonte: 38, arroba: { x: 900, y: 1302, px: 25 },
  },
};

// Ordem de preferência das áreas do relatório para o post.
const PREFERENCIA = ["Visão geral do par", "Lateral externa", "Lateral interna", "Bico", "Calcanhar", "Entressola", "Solado"];
const ordemArea = (nome) => { const i = PREFERENCIA.indexOf(nome); return i < 0 ? 99 : i; };

export const areasCompletas = (par) => (par?.areas || []).filter((a) => a.antes && a.depois).sort((a, b) => ordemArea(a.nome) - ordemArea(b.nome));
export const paresComPost = (dados) => (dados?.pares || []).filter((p) => areasCompletas(p).length > 0);
export const escolhaPadrao = (par) => areasCompletas(par).slice(0, 2).map((a) => a.id);
const nomeTenis = (par, i) => String(par?.modelo || "").trim() || `Tênis ${i + 1}`;

// ---------------------------------------------------------------- desenho
function carregarImg(src) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }); }
async function carregarFonte() {
  if (!document.getElementById("fonte-montserrat")) {
    const l = document.createElement("link"); l.id = "fonte-montserrat"; l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800;900&display=swap";
    document.head.appendChild(l);
  }
  try { await Promise.race([Promise.all(["700 44px Montserrat", "700 27px Montserrat"].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* fonte do sistema */ }
}

// As fotos do relatório têm faixas cinza (#e6e6e2) nas bordas para ficarem 4:3. Aqui achamos onde a foto de verdade está.
function areaUtil(img) {
  const iw = img.naturalWidth, ih = img.naturalHeight, k = Math.min(1, 360 / iw);
  const w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d"); x.drawImage(img, 0, 0, w, h);
  let d; try { d = x.getImageData(0, 0, w, h).data; } catch (e) { return { sx: 0, sy: 0, sw: iw, sh: ih }; }
  const fundo = (i) => Math.abs(d[i] - 230) < 12 && Math.abs(d[i + 1] - 230) < 12 && Math.abs(d[i + 2] - 226) < 12;
  const colVazia = (cx) => { let n = 0; for (let y = 0; y < h; y++) if (!fundo((y * w + cx) * 4)) n++; return n < h * 0.03; };
  const linVazia = (cy) => { let n = 0; for (let xx = 0; xx < w; xx++) if (!fundo((cy * w + xx) * 4)) n++; return n < w * 0.03; };
  let l = 0, r = w - 1, t = 0, b = h - 1;
  while (l < r && colVazia(l)) l++;
  while (r > l && colVazia(r)) r--;
  while (t < b && linVazia(t)) t++;
  while (b > t && linVazia(b)) b--;
  if (r - l < w * 0.2 || b - t < h * 0.2) return { sx: 0, sy: 0, sw: iw, sh: ih };
  return { sx: l / k, sy: t / k, sw: (r - l + 1) / k, sh: (b - t + 1) / k };
}

function caixa(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
function textoEspacado(c, s, cx, y, esp) {
  let w = 0; for (const ch of s) w += c.measureText(ch).width + esp; w -= esp;
  let x = cx - w / 2; c.textAlign = "left";
  for (const ch of s) { c.fillText(ch, x, y); x += c.measureText(ch).width + esp; }
}

// fotos: [antes1, antes2, depois1, depois2], cada uma Image ou null.
export async function desenharArte(formato, fotos) {
  const L = LAYOUT[formato];
  const [fundo] = await Promise.all([carregarImg(L.fundo), carregarFonte()]);
  const cv = document.createElement("canvas"); cv.width = L.W; cv.height = L.H;
  const c = cv.getContext("2d");
  c.drawImage(fundo, 0, 0, L.W, L.H);
  L.fotos.forEach((f, i) => {
    const im = fotos[i];
    c.save(); caixa(c, f.x, f.y, f.w, f.h, 18); c.clip();
    c.fillStyle = "#2a2a28"; c.fillRect(f.x, f.y, f.w, f.h);
    if (im) {
      const u = areaUtil(im);
      const k = Math.max(f.w / u.sw, f.h / u.sh), sw = f.w / k, sh = f.h / k;
      c.imageSmoothingQuality = "high";
      c.drawImage(im, u.sx + (u.sw - sw) / 2, u.sy + (u.sh - sh) / 2, sw, sh, f.x, f.y, f.w, f.h);
    }
    c.restore();
    caixa(c, f.x, f.y, f.w, f.h, 18); c.strokeStyle = "#cebbac"; c.lineWidth = 2; c.stroke();
  });
  L.rotulos.forEach((r) => {
    c.fillStyle = "#e3e2dd"; c.fillRect(r.x, r.y, r.w, r.h);
    c.strokeStyle = "#cebbac"; c.lineWidth = 1; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    c.fillStyle = "#1d1d1b"; c.font = `700 ${L.fonte}px Montserrat, "Arial Black", Arial, sans-serif`; c.textBaseline = "middle";
    textoEspacado(c, r.t, r.x + r.w / 2, r.y + r.h / 2 + 2, L.fonte * 0.26);
  });
  c.fillStyle = "#e3e2dd"; c.font = `700 ${L.arroba.px}px Montserrat, Arial, sans-serif`; c.textBaseline = "middle"; c.textAlign = "center";
  c.fillText("@primestepsneakers", L.arroba.x, L.arroba.y);
  return cv;
}
const canvasParaBlob = (cv) => new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error("arte"))), "image/jpeg", 0.9));

// Baixa as fotos do relatório (bucket privado) e devolve { path: Image }.
async function carregarFotos(supabase, paths, cache = {}) {
  const falta = [...new Set(paths.filter((p) => p && !cache[p]))];
  await Promise.all(falta.map(async (p) => {
    const { data, error } = await supabase.storage.from(BUCKET_REL).download(p);
    if (error || !data) return;
    const u = URL.createObjectURL(data);
    try { cache[p] = await carregarImg(u); } catch (e) { /* foto inválida */ }
  }));
  return cache;
}
const fotosDaEscolha = (par, ids, cache) => {
  const ar = ids.map((id) => (par.areas || []).find((a) => a.id === id)).filter(Boolean);
  const a1 = ar[0] || null, a2 = ar[1] || null;
  return [a1 && cache[a1.antes], a2 && cache[a2.antes], a1 && cache[a1.depois], a2 && cache[a2.depois]].map((x) => x || null);
};

async function salvar(supabase, pedido, par, ids, formato, blob) {
  const path = `${pedido.id}/${par.id}-${formato}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (up.error) throw up.error;
  const { error } = await supabase.from(TABELA).upsert({
    id: `${pedido.id}-${par.id}-${formato}`, pedido_id: pedido.id, par_id: par.id, formato, path, areas: ids,
    modelo: String(par.modelo || "").trim() || null, cliente: pedido.cliente || null, codigo: pedido.codigo || null, criado_em: new Date().toISOString(),
  }, { onConflict: "pedido_id,par_id,formato" });
  if (error) throw error;
}

// Chamado quando o relatório gera o PDF: cria a arte dos tênis que ainda não têm, sem mexer nas que você já escolheu.
export async function salvarPostsAutomaticos(supabase, pedido, dados) {
  try {
    const pares = paresComPost(dados);
    if (!pares.length) return;
    const { data: existentes } = await supabase.from(TABELA).select("par_id").eq("pedido_id", pedido.id);
    const tem = new Set((existentes || []).map((r) => r.par_id));
    const novos = pares.filter((p) => !tem.has(p.id));
    if (!novos.length) return;
    const cache = await carregarFotos(supabase, novos.flatMap((p) => areasCompletas(p).slice(0, 2).flatMap((a) => [a.antes, a.depois])));
    for (const par of novos) {
      const ids = escolhaPadrao(par);
      for (const f of FORMATOS) await salvar(supabase, pedido, par, ids, f, await canvasParaBlob(await desenharArte(f, fotosDaEscolha(par, ids, cache))));
    }
  } catch (e) { /* o post é extra: se falhar, o relatório segue normal */ }
}

function nomeArquivo(pedido, par, formato) {
  const s = ["PrimeStep", "antes e depois", pedido.codigo, String(par?.modelo || "").trim(), formato].filter(Boolean).join(" - ");
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) + ".jpg";
}
function baixarBlob(blob, nome) {
  const u = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}
async function compartilharBlob(blob, nome) {
  const f = new File([blob], nome, { type: "image/jpeg" });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { /* cancelou */ } return true; }
  baixarBlob(blob, nome); return false;
}
const podeCompartilhar = () => typeof navigator !== "undefined" && !!navigator.canShare;

// ---------------------------------------------------------------- estilos
const S = {
  overlay: { position: "fixed", inset: 0, background: "rgba(23,20,15,.55)", zIndex: 1000, overflowY: "auto", WebkitOverflowScrolling: "touch" },
  wrap: { maxWidth: 780, margin: "0 auto", minHeight: "100%", background: "var(--paper)", fontFamily: "Inter, sans-serif", color: "var(--ink)", paddingBottom: 120 },
  head: { position: "sticky", top: 0, zIndex: 2, background: "var(--ink)", color: "var(--paper)", padding: "12px 16px", display: "flex", alignItems: "center", gap: 10 },
  card: { background: "#FFFDF8", border: "1px solid var(--paper-line)", borderRadius: 10, padding: 14, margin: "12px 12px 0" },
  h2: { fontFamily: "Manrope, Inter, sans-serif", fontSize: 17, fontWeight: 800, margin: "0 0 4px" },
  d: { fontSize: 12.5, color: "var(--muted)", margin: "0 0 12px" },
  lbl: { fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--muted)", display: "block", margin: "10px 0 6px" },
  chips: { display: "flex", flexWrap: "wrap", gap: 6 },
  chip: (on) => ({ border: `1px solid ${on ? "var(--ink)" : "var(--paper-line)"}`, background: on ? "var(--ink)" : "#fff", color: on ? "var(--paper)" : "var(--ink)", borderRadius: 99, padding: "8px 13px", minHeight: 38, fontSize: 13.5, cursor: "pointer", fontFamily: "Inter, sans-serif" }),
  acao: (prim) => ({ border: prim ? "none" : "1px solid var(--paper-line)", background: prim ? "var(--ink)" : "#fff", color: prim ? "var(--paper)" : "var(--ink)", borderRadius: 8, padding: "0 16px", minHeight: 46, fontSize: 14.5, fontWeight: 700, cursor: "pointer", fontFamily: "Inter, sans-serif" }),
  peq: { padding: "6px 10px", borderRadius: 4, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "Inter, sans-serif", border: "1px solid var(--paper-line)", background: "#FFFDF8", color: "var(--ink)" },
};

// ---------------------------------------------------------------- tela de um pedido
export function PostModal({ supabase, pedido, onClose, onSalvo }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [parIdx, setParIdx] = useState(0);
  const [escolhas, setEscolhas] = useState({}); // par.id -> [areaId, areaId]
  const [formato, setFormato] = useState("story");
  const [cache, setCache] = useState({});
  const [previa, setPrevia] = useState(null); // { url, blob, chave }
  const [salvos, setSalvos] = useState({}); // `${par_id}-${formato}` -> criado_em
  const [status, setStatus] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [{ data, error }, { data: ps }] = await Promise.all([
        supabase.from("relatorios").select("dados").eq("pedido_id", pedido.id).maybeSingle(),
        supabase.from(TABELA).select("par_id, formato, areas, criado_em").eq("pedido_id", pedido.id),
      ]);
      if (!vivo) return;
      if (error) { setErro("Não consegui abrir as fotos. Confira a internet e tente de novo."); return; }
      const d = data?.dados || { pares: [] };
      const e = {}, s = {};
      (ps || []).forEach((r) => { s[`${r.par_id}-${r.formato}`] = r.criado_em; if (Array.isArray(r.areas) && r.areas.length) e[r.par_id] = r.areas; });
      paresComPost(d).forEach((p) => { if (!e[p.id]) e[p.id] = escolhaPadrao(p); });
      setEscolhas(e); setSalvos(s); setDados(d);
      const c = await carregarFotos(supabase, paresComPost(d).flatMap((p) => areasCompletas(p).flatMap((a) => [a.antes, a.depois])));
      if (vivo) setCache({ ...c });
    })();
    return () => { vivo = false; };
  }, [pedido.id]);

  const pares = useMemo(() => paresComPost(dados), [dados]);
  const par = pares[parIdx];
  const ids = par ? escolhas[par.id] || [] : [];
  const chave = par ? `${par.id}|${ids.join(",")}|${formato}|${Object.keys(cache).length}` : "";

  useEffect(() => {
    if (!par || !Object.keys(cache).length) return;
    let vivo = true;
    (async () => {
      const cv = await desenharArte(formato, fotosDaEscolha(par, ids, cache));
      const blob = await canvasParaBlob(cv);
      if (!vivo) return;
      setPrevia((old) => { if (old) URL.revokeObjectURL(old.url); return { url: URL.createObjectURL(blob), blob, chave }; });
    })();
    return () => { vivo = false; };
  }, [chave]);

  const trocar = (slot, areaId) => setEscolhas((e) => {
    const atual = [...(e[par.id] || [])];
    const outro = atual[1 - slot];
    if (areaId === outro) atual[1 - slot] = atual[slot];
    atual[slot] = areaId;
    return { ...e, [par.id]: atual };
  });

  async function salvarPar() {
    // Salva story e feed deste tênis com as fotos escolhidas.
    for (const f of FORMATOS) {
      const blob = f === formato && previa?.chave === chave ? previa.blob : await canvasParaBlob(await desenharArte(f, fotosDaEscolha(par, ids, cache)));
      await salvar(supabase, pedido, par, ids, f, blob);
    }
    const agora = new Date().toISOString();
    setSalvos((s) => ({ ...s, [`${par.id}-story`]: agora, [`${par.id}-feed`]: agora }));
    onSalvo && onSalvo();
  }
  async function acao(tipo) {
    if (!previa || previa.chave !== chave) return;
    setOcupado(true); setStatus("Salvando…");
    try {
      await salvarPar();
      setStatus("Salvo na aba Posts");
      const nome = nomeArquivo(pedido, par, formato);
      if (tipo === "baixar") baixarBlob(previa.blob, nome);
      if (tipo === "compartilhar") await compartilharBlob(previa.blob, nome);
    } catch (e) { setStatus(""); setErro("Não consegui salvar a arte. Confira a internet e tente de novo."); setTimeout(() => setErro(""), 5000); }
    setOcupado(false);
  }

  const areas = par ? areasCompletas(par) : [];
  const salvoEm = par && salvos[`${par.id}-${formato}`];
  const semFotos = dados && !pares.length;

  return (
    <div style={S.overlay} role="dialog" aria-modal="true">
      <div style={S.wrap}>
        <div style={S.head}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, opacity: 0.7, letterSpacing: ".06em", textTransform: "uppercase" }}>Post antes e depois {pedido.codigo ? "· " + pedido.codigo : ""}</div>
            <div style={{ fontFamily: "Manrope, Inter, sans-serif", fontWeight: 800, fontSize: 17, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pedido.cliente}</div>
          </div>
          <span style={{ fontSize: 12, opacity: 0.75 }}>{status}</span>
          <button type="button" onClick={onClose} style={{ background: "none", border: "1px solid rgba(255,255,255,.35)", color: "var(--paper)", borderRadius: 8, minHeight: 40, padding: "0 12px", cursor: "pointer", fontWeight: 600 }}>Fechar</button>
        </div>

        <div style={{ ...S.card, fontSize: 13, color: "var(--muted)" }}>Só para os seus posts: esta arte não vai para o cliente. Ela usa as fotos do relatório de antes e depois.</div>
        {!dados && !erro && <div style={{ ...S.card, color: "var(--muted)" }}>Abrindo fotos…</div>}
        {semFotos && <div style={S.card}>Este par ainda não tem foto de antes e de depois da mesma parte do tênis. Coloque as fotos em “Antes e depois” e volte aqui.</div>}

        {par && (
          <>
            {pares.length > 1 && (
              <div style={{ ...S.card, ...S.chips }}>
                {pares.map((p, i) => <button key={p.id} type="button" style={S.chip(i === parIdx)} onClick={() => setParIdx(i)}>{nomeTenis(p, i).slice(0, 24)}</button>)}
              </div>
            )}
            <div style={S.card}>
              <h2 style={S.h2}>{nomeTenis(par, parIdx)}</h2>
              <p style={S.d}>Escolha as duas partes do tênis. Cada uma entra com a foto de antes em cima e a de depois embaixo.</p>
              {[0, 1].map((slot) => (
                <div key={slot}>
                  <span style={S.lbl}>Foto {slot + 1} {slot === 0 ? "(esquerda)" : "(direita)"}</span>
                  <div style={S.chips}>
                    {areas.map((a) => <button key={a.id} type="button" style={S.chip(ids[slot] === a.id)} onClick={() => trocar(slot, a.id)}>{a.nome}</button>)}
                  </div>
                </div>
              ))}
              <span style={S.lbl}>Formato</span>
              <div style={S.chips}>
                {FORMATOS.map((f) => <button key={f} type="button" style={S.chip(formato === f)} onClick={() => setFormato(f)}>{NOME_FORMATO[f]}</button>)}
              </div>
            </div>
            <div style={{ ...S.card, display: "grid", placeItems: "center", background: "#1d1d1b" }}>
              {previa && previa.chave === chave
                ? <img alt="Prévia do post" src={previa.url} style={{ width: "100%", maxWidth: formato === "story" ? 340 : 420, borderRadius: 6 }} />
                : <div style={{ color: "#bbb", padding: 40, fontSize: 13 }}>Montando a arte…</div>}
            </div>
            {salvoEm && <div style={{ ...S.card, fontSize: 13, borderColor: "var(--green)", color: "var(--green)", fontWeight: 600 }}>Salvo na aba Posts em {new Date(salvoEm).toLocaleDateString("pt-BR")}. Se trocar as fotos, salve de novo.</div>}
          </>
        )}
        {erro && <div style={{ ...S.card, borderColor: "var(--rust)", color: "var(--rust)", fontWeight: 600 }}>{erro}</div>}
      </div>

      {par && (
        <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 1001, fontFamily: "Inter, sans-serif", background: "#FFFDF8", borderTop: "1px solid var(--paper-line)", padding: "10px 12px calc(10px + env(safe-area-inset-bottom))" }}>
          <div style={{ maxWidth: 780, margin: "0 auto", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", opacity: ocupado ? 0.6 : 1 }}>
            <button type="button" disabled={ocupado} onClick={() => acao("salvar")} style={S.acao(true)}>Salvar</button>
            {podeCompartilhar() && <button type="button" disabled={ocupado} onClick={() => acao("compartilhar")} style={S.acao(false)}>Compartilhar</button>}
            <button type="button" disabled={ocupado} onClick={() => acao("baixar")} style={S.acao(false)}>Baixar</button>
            <span style={{ fontSize: 12, color: "var(--muted)", flex: "1 1 160px" }}>Salva o story e o feed deste tênis.</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- aba Posts
export function PostsTab({ supabase, pedidos = [] }) {
  const [posts, setPosts] = useState(null);
  const [rels, setRels] = useState([]);
  const [urls, setUrls] = useState({});
  const [formato, setFormato] = useState("story");
  const [aberto, setAberto] = useState(null);
  const [erro, setErro] = useState("");

  async function carregar() {
    const [{ data: ps, error }, { data: rs }] = await Promise.all([
      supabase.from(TABELA).select("*").order("criado_em", { ascending: false }),
      supabase.from("relatorios").select("pedido_id, dados, atualizado_em").order("atualizado_em", { ascending: false }),
    ]);
    if (error) { setErro("Não consegui abrir os posts. Confira a internet e recarregue."); setPosts([]); return; }
    setPosts(ps || []); setRels(rs || []);
    const paths = (ps || []).map((p) => p.path);
    if (paths.length) {
      const { data: s } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 6);
      if (s) setUrls(Object.fromEntries(s.filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl])));
    }
  }
  useEffect(() => { carregar(); }, []);

  const pedidoPorId = useMemo(() => Object.fromEntries(pedidos.map((p) => [p.id, p])), [pedidos]);
  const infoPedido = (id, post) => {
    const p = pedidoPorId[id];
    return { id, cliente: p?.cliente || post?.cliente || "", codigo: p?.codigo || post?.codigo || "" };
  };
  const lista = (posts || []).filter((p) => p.formato === formato);
  // Pedidos com fotos no relatório e tênis ainda sem arte.
  const pendentes = useMemo(() => {
    const feitos = new Set((posts || []).map((p) => `${p.pedido_id}|${p.par_id}`));
    return rels.map((r) => ({ r, n: paresComPost(r.dados).filter((par) => !feitos.has(`${r.pedido_id}|${par.id}`)).length })).filter((x) => x.n > 0);
  }, [posts, rels]);

  async function pegarBlob(post) {
    const { data, error } = await supabase.storage.from(BUCKET).download(post.path);
    if (error || !data) throw error || new Error("arte");
    return data;
  }
  async function baixar(post, compartilhar) {
    try {
      const blob = await pegarBlob(post);
      const nome = nomeArquivo(infoPedido(post.pedido_id, post), { modelo: post.modelo }, post.formato);
      if (compartilhar) await compartilharBlob(blob, nome); else baixarBlob(blob, nome);
    } catch (e) { setErro("Não consegui baixar essa arte. Tente de novo."); setTimeout(() => setErro(""), 5000); }
  }

  const card = { background: "#FFFDF8", border: "1px solid var(--paper-line)", borderRadius: 8, padding: 12, fontFamily: "Inter, sans-serif" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {aberto && <PostModal supabase={supabase} pedido={aberto} onClose={() => { setAberto(null); carregar(); }} />}
      <div style={{ ...card, fontSize: 13, color: "var(--muted)" }}>
        Artes de antes e depois para o Instagram, feitas com as fotos dos relatórios. Ficam só aqui, para você baixar ou compartilhar. Nada disso vai para o cliente.
      </div>
      {erro && <div style={{ ...card, borderColor: "var(--rust)", color: "var(--rust)", fontWeight: 600, fontSize: 13 }}>{erro}</div>}

      {pendentes.length > 0 && (
        <div style={card}>
          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>Relatórios com fotos e sem arte ainda</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {pendentes.map(({ r, n }) => {
              const p = infoPedido(r.pedido_id);
              return (
                <div key={r.pedido_id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: "var(--muted)" }}>{p.codigo || "—"}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.cliente || "Cliente"} · {n} tênis</span>
                  <button type="button" style={S.peq} onClick={() => setAberto(p)}>Criar arte</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {FORMATOS.map((f) => <button key={f} type="button" style={S.chip(formato === f)} onClick={() => setFormato(f)}>{NOME_FORMATO[f]} ({(posts || []).filter((p) => p.formato === f).length})</button>)}
      </div>

      {posts === null ? <div style={{ ...card, color: "var(--muted)", fontSize: 13 }}>Carregando posts…</div>
        : lista.length === 0 ? <div style={{ ...card, color: "var(--muted)", fontSize: 13 }}>Nenhuma arte salva ainda. Ela é criada quando você gera o PDF do relatório, ou pelo botão Post no cartão do par.</div>
        : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 10 }}>
            {lista.map((post) => {
              const p = infoPedido(post.pedido_id, post);
              return (
                <div key={post.id} style={{ ...card, padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ background: "#1d1d1b", borderRadius: 6, aspectRatio: post.formato === "story" ? "9 / 16" : "4 / 5", overflow: "hidden" }}>
                    {urls[post.path] && <img alt="" src={urls[post.path]} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{post.modelo || p.cliente || "Tênis"}</div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{[p.codigo, p.cliente].filter(Boolean).join(" · ")}</div>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {podeCompartilhar() && <button type="button" style={S.peq} onClick={() => baixar(post, true)}>Compartilhar</button>}
                    <button type="button" style={S.peq} onClick={() => baixar(post, false)}>Baixar</button>
                    <button type="button" style={S.peq} onClick={() => setAberto(p)}>Trocar fotos</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}
