// Relatório de antes e depois: fotos por área do tênis, o que foi feito e o resultado.
// Os dados ficam na tabela `relatorios` (um por pedido) e as fotos no bucket privado `relatorios`.
import React, { useEffect, useMemo, useRef, useState } from "react";

const P = {
  geral: ["Higienização completa", "Desodorização", "Impermeabilização", "Secagem controlada"],
  cab: ["Escovação a seco", "Limpeza com espuma", "Remoção de manchas", "Escovação de camurça", "Hidratação do couro", "Retoque de cor", "Impermeabilização"],
  mid: ["Limpeza profunda", "Remoção de manchas", "Clareamento", "Repintura", "Selagem"],
  sola: ["Escovação pesada", "Limpeza dos sulcos", "Clareamento", "Remoção de manchas"],
  int: ["Higienização interna", "Sanitização antibacteriana", "Desodorização", "Secagem controlada"],
  palm: ["Lavagem", "Sanitização", "Desodorização", "Secagem controlada"],
  cad: ["Lavagem", "Clareamento", "Substituição"],
};
const AREAS_BASE = [["Visão geral do par", "geral"], ["Lateral externa", "cab"], ["Lateral interna", "cab"], ["Bico", "cab"], ["Calcanhar", "cab"], ["Entressola", "mid"], ["Solado", "sola"], ["Interior e forro", "int"], ["Palmilha", "palm"], ["Cadarços", "cad"]];
const DIAG = ["Sujeira superficial", "Sujeira profunda", "Manchas", "Amarelamento da sola", "Amarelamento da entressola", "Mau odor", "Desbotamento", "Arranhões", "Desgaste / descascado", "Cola soltando", "Rasgo ou furo"];
const ESTADOS = ["Bom", "Regular", "Crítico"];
const RES = [["Removido", "Removido por completo"], ["Atenuado", "Atenuado"], ["Limite", "Limite do material"], ["Ok", "Manutenção"]];
const LIM = [
  ["Manchas antigas", "Manchas antigas ou penetradas na fibra podem ser atenuadas, mas não totalmente removidas sem comprometer o material."],
  ["Desgaste", "Desgaste, descascado e arranhões são danos físicos ao material: a limpeza remove a sujeira, mas não repõe material perdido."],
  ["Sola amarelada", "O amarelamento de sola e entressola é uma reação da borracha ao tempo e à luz; o clareamento atenua, mas pode não devolver a cor original."],
  ["Camurça", "Camurça e nobuck podem apresentar leve variação de tom e textura após a higienização, por causa da natureza do material."],
  ["Tinta e graxa", "Tinta, caneta e graxa que penetraram na fibra podem não sair por completo."],
];
const MATERIAIS = ["Couro", "Couro e camurça", "Camurça", "Nobuck", "Tecido / knit", "Lona", "Sintético", "Misto"];
const CUIDADOS = "Guarde o par em local arejado, longe do sol direto.\nNão use máquina de lavar nem secadora.\nTire a poeira com uma escova macia entre um uso e outro.\nSe molhar, seque à sombra com papel dentro do tênis.";
const MSG = "Obrigado por confiar seu par à PrimeStep. Qualquer dúvida sobre este relatório, é só chamar a gente no WhatsApp ou no Instagram @primestepsneakers.";
const BUCKET = "relatorios";

const rid = () => Math.random().toString(36).slice(2, 10);
const novaArea = (nome, k) => ({ id: rid(), nome, opts: [...(P[k] || P.cab)], procs: [], res: "", nota: "", antes: null, depois: null });
const novoPar = (modelo) => ({ id: rid(), modelo: modelo || "", cor: "", tamanho: "", material: "", estado: "", diag: [], diagOpts: [...DIAG], diagObs: "", areas: AREAS_BASE.map(([n, k]) => novaArea(n, k)) });
const temConteudo = (a) => a.antes || a.depois || (a.procs && a.procs.length) || (a.nota || "").trim() || a.res;

function modelosDoTexto(tenis, n) {
  const partes = String(tenis || "").split(/\s*(?:,|\+|\/|;| e )\s*/).map((s) => s.trim()).filter(Boolean);
  return Array.from({ length: n }, (_, i) => (partes.length === n ? partes[i] : i === 0 ? tenis || "" : ""));
}

// Lista de pedidos que já têm relatório (para marcar nos cartões).
export async function carregarRelatorios(supabase) {
  const { data, error } = await supabase.from("relatorios").select("pedido_id, enviado_em, atualizado_em");
  if (error) return {};
  return Object.fromEntries((data || []).map((r) => [r.pedido_id, { enviado: r.enviado_em, atualizado: r.atualizado_em }]));
}

// Converte a foto do celular em JPEG 4:3 (sem cortar nada) para ficar padronizada no PDF.
function prepararFoto(file) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const W = 1400, H = 1050, c = document.createElement("canvas");
      c.width = W; c.height = H;
      const x = c.getContext("2d");
      x.fillStyle = "#e6e6e2"; x.fillRect(0, 0, W, H);
      const k = Math.min(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      x.imageSmoothingQuality = "high";
      x.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      URL.revokeObjectURL(u);
      c.toBlob((b) => (b ? ok(b) : no(new Error("foto"))), "image/jpeg", 0.86);
    };
    im.onerror = () => { URL.revokeObjectURL(u); no(new Error("foto")); };
    im.src = u;
  });
}
const blobParaDataURL = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });

// ---------------------------------------------------------------- PDF
function montarPDF(D, base, jsPDF, imgs) {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const W = 210, H = 297, M = 14, CW = W - 2 * M;
  const INK = [17, 17, 17], MUT = [110, 110, 104], LINE = [212, 212, 206], BG = [245, 245, 242], PH = [230, 230, 226], WH = [255, 255, 255];
  const fc = (c) => doc.setFillColor(...c), dc = (c) => doc.setDrawColor(...c), tc = (c) => doc.setTextColor(...c);
  const font = (s, w) => { doc.setFont("helvetica", w || "normal"); doc.setFontSize(s); };
  const cl = (s) => String(s || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/•/g, "-").replace(/[^\x00-\xFF]/g, "").trim();
  const split = (t, w) => doc.splitTextToSize(cl(t), w);
  const fmt = (d) => { const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : cl(d); };
  let y = 0;
  const bg = () => { fc(BG); doc.rect(0, 0, W, H, "F"); };
  const logo = (x, yy, k) => {
    font(19 * k, "bold"); tc(INK); const t = "primestep", tw = doc.getTextWidth(t);
    dc(INK); doc.setLineWidth(0.55 * k); doc.rect(x, yy, tw + 8 * k, 10.5 * k); doc.text(t, x + 4 * k, yy + 7.2 * k);
    font(5.3 * k, "normal"); doc.setCharSpace(1.05 * k); doc.text("PREMIUM SNEAKER CARE", x + 0.3 * k, yy + 15 * k); doc.setCharSpace(0);
  };
  const ped = cl(base.codigo);
  const mini = () => {
    logo(M, 9, 0.55);
    if (multi) {
      // Com vários tênis, toda página tem o atalho de volta para o índice da capa.
      const t = "« Voltar aos tênis"; font(8.5, "bold"); tc(INK);
      const tw = doc.getTextWidth(t); doc.text(t, W - M, 15, { align: "right" }); doc.link(W - M - tw - 3, 9, tw + 6, 9, { pageNumber: 1 });
    } else {
      font(8, "normal"); tc(MUT);
      doc.text([ped ? "Pedido " + ped : "", cl(base.cliente)].filter(Boolean).join("  ·  "), W - M, 15, { align: "right" });
    }
    dc(LINE); doc.setLineWidth(0.3); doc.line(M, 21, W - M, 21);
  };
  const newPage = () => { doc.addPage(); bg(); mini(); y = 29; };
  const ensure = (h) => { if (y + h > H - 17) newPage(); };
  const sec = (t, need) => { ensure(need || 16); font(12.5, "bold"); tc(INK); doc.text(cl(t), M, y + 4.5); const w = doc.getTextWidth(cl(t)); dc(LINE); doc.setLineWidth(0.3); doc.line(M + w + 4, y + 3.2, W - M, y + 3.2); y += 10; };
  const label = (t, x, yy) => { font(6.8, "bold"); tc(MUT); doc.setCharSpace(0.35); doc.text(cl(t).toUpperCase(), x, yy); doc.setCharSpace(0); };
  const badge = (t, xr, yy, filled) => {
    font(7.5, "bold"); const w = doc.getTextWidth(t) + 7, x = xr - w;
    if (filled) { fc(INK); doc.roundedRect(x, yy, w, 6, 3, 3, "F"); tc(WH); } else { dc(INK); doc.setLineWidth(0.35); doc.roundedRect(x, yy, w, 6, 3, 3, "S"); tc(INK); }
    doc.text(t, x + 3.5, yy + 4.1); return w;
  };
  const chips = (list) => {
    font(8.5, "normal"); let x = M;
    list.forEach((t) => { t = cl(t); const w = doc.getTextWidth(t) + 7; if (x + w > W - M) { x = M; y += 8; }
      dc(INK); doc.setLineWidth(0.3); fc(WH); doc.roundedRect(x, y, w, 6.2, 3.1, 3.1, "FD"); tc(INK); doc.text(t, x + 3.5, y + 4.25); x += w + 2.5; });
    y += 8;
  };
  const ficha = (F) => {
    F = F.filter((f) => cl(f[1])); if (!F.length) return;
    const cols = 3, cw = (CW - 8) / cols, rows = [];
    for (let i = 0; i < F.length; i += cols) rows.push(F.slice(i, i + cols));
    font(10, "bold");
    const rh = rows.map((r) => 6 + Math.max(...r.map((f) => Math.min(2, split(f[1], cw - 4).length))) * 4.4 + 2);
    const bh = rh.reduce((a, b) => a + b, 0) + 4;
    ensure(bh + 4);
    fc(WH); dc(LINE); doc.setLineWidth(0.3); doc.roundedRect(M, y, CW, bh, 2.5, 2.5, "FD");
    let yy = y + 3;
    rows.forEach((r, ri) => { r.forEach((f, ci) => { const x = M + 4 + ci * cw; label(f[0], x, yy + 4); font(10, "bold"); tc(INK); doc.text(split(f[1], cw - 4).slice(0, 2), x, yy + 9); }); yy += rh[ri]; });
    y += bh + 8;
  };
  const pares = D.pares || [];
  const multi = pares.length > 1;
  const letra = (i) => String.fromCharCode(65 + (i % 26));
  const paginaAtual = () => doc.getCurrentPageInfo().pageNumber;
  const alvos = []; // áreas clicáveis da capa: {page, x, y, w, h, destino}
  const destinos = {};
  const areasDe = (par) => (par.areas || []).filter(temConteudo);

  // Capa
  bg(); logo(M, 14, 1);
  font(7.5, "bold"); tc(MUT); doc.text("RELATÓRIO DE SERVIÇO", W - M, 17.5, { align: "right" });
  font(12, "bold"); tc(INK); if (ped) doc.text("Pedido " + ped, W - M, 24, { align: "right" });
  font(8.5, "normal"); tc(MUT); if (D.entrega) doc.text("Entregue em " + fmt(D.entrega), W - M, 29, { align: "right" });
  y = 46; font(25, "bold"); tc(INK); doc.text("Antes e depois,", M, y); doc.text("detalhe por detalhe.", M, y + 9.5); y += 17;
  font(10, "normal"); tc(MUT);
  const nome1 = cl(base.cliente).split(" ")[0];
  const intro = split(`${nome1 ? nome1 + ", este" : "Este"} relatório mostra cada área ${multi ? "dos seus pares" : "do seu par"} como chegou e como foi entregue, o que foi feito em cada uma e o que o material permite. Assim você vê exatamente o trabalho realizado.`, CW);
  doc.text(intro, M, y); y += intro.length * 4.85 + 6;
  const p0 = pares[0] || {};
  ficha([
    ["Cliente", base.cliente],
    ...(multi ? [["Tênis", String(pares.length)]] : [["Modelo", p0.modelo], ["Cor", p0.cor], ["Tamanho", p0.tamanho], ["Material", p0.material]]),
    ["Serviço contratado", D.servico], ["Entrada", fmt(D.entrada)], ["Entrega", fmt(D.entrega)], ["Responsável", D.tecnico],
  ]);

  // Resumo
  const todas = pares.flatMap(areasDe);
  const nFotos = todas.reduce((n, a) => n + (a.antes ? 1 : 0) + (a.depois ? 1 : 0), 0);
  sec("Resumo do serviço", 40);
  const K = [[todas.length, "áreas documentadas"], [nFotos, "fotos no relatório"], [todas.filter((a) => a.res === "Removido").length, "problemas resolvidos"], [todas.filter((a) => a.res === "Atenuado").length, "pontos atenuados"]];
  const kw = (CW - 9) / 4;
  K.forEach((k, i) => {
    const x = M + i * (kw + 3); fc(i === 0 ? INK : WH); dc(i === 0 ? INK : LINE); doc.setLineWidth(0.3); doc.roundedRect(x, y, kw, 21, 2.5, 2.5, "FD");
    font(20, "bold"); tc(i === 0 ? WH : INK); doc.text(String(k[0]), x + 4, y + 10.5);
    font(7.8, "normal"); tc(i === 0 ? [210, 210, 205] : MUT); doc.text(split(k[1], kw - 8), x + 4, y + 15.5);
  });
  y += 29;

  // Índice: um cartão por tênis, com foto, que leva direto para o antes e depois dele.
  if (multi) {
    sec("Seus tênis", 52);
    font(9.5, "normal"); tc(MUT); doc.text("Toque em um tênis para abrir o antes e depois completo dele.", M, y + 1); y += 7;
    const cw2 = (CW - 6) / 2, chh = 33, tw = 36, th = 27;
    pares.forEach((par, pi) => {
      const col = pi % 2;
      if (col === 0) ensure(chh + 4);
      const x = M + col * (cw2 + 6);
      const ar = areasDe(par);
      const foto = (ar.find((a) => a.depois) || {}).depois || (ar.find((a) => a.antes) || {}).antes;
      const nf = ar.reduce((n, a) => n + (a.antes ? 1 : 0) + (a.depois ? 1 : 0), 0);
      fc(WH); dc(LINE); doc.setLineWidth(0.3); doc.roundedRect(x, y, cw2, chh, 2.5, 2.5, "FD");
      fc(PH); doc.rect(x + 3, y + 3, tw, th, "F");
      if (foto && imgs[foto]) { try { doc.addImage(imgs[foto], "JPEG", x + 3, y + 3, tw, th, undefined, "FAST"); } catch (e) { /* foto inválida */ } }
      const tx = x + tw + 7, tmax = cw2 - tw - 10;
      label(`Tênis ${letra(pi)}`, tx, y + 7.5);
      font(10.5, "bold"); tc(INK); doc.text(split(par.modelo || `Tênis ${letra(pi)}`, tmax).slice(0, 2), tx, y + 12.8);
      font(8, "normal"); tc(MUT); doc.text(`${ar.length} área${ar.length === 1 ? "" : "s"}  ·  ${nf} foto${nf === 1 ? "" : "s"}`, tx, y + 23.5);
      font(8, "bold"); tc(INK); doc.text("Ver antes e depois  »", tx, y + 29);
      alvos.push({ page: paginaAtual(), x, y, w: cw2, h: chh, destino: "t" + pi });
      if (col === 1 || pi === pares.length - 1) y += chh + 4;
    });
    if (cl(D.limites) || cl(D.cuidados) || cl(D.msg)) {
      font(9, "bold"); tc(INK); const t = "Cuidados e observações finais  »"; doc.text(t, M, y + 4);
      alvos.push({ page: paginaAtual(), x: M, y: y - 1, w: doc.getTextWidth(t) + 2, h: 7, destino: "fim" });
      y += 10;
    }
  }

  const RESL = Object.fromEntries(RES);
  const gap = 5, pw = (CW - gap) / 2, ph = pw * 0.75;
  pares.forEach((par, pi) => {
    if (multi) {
      newPage(); destinos["t" + pi] = paginaAtual();
      label(`Tênis ${letra(pi)} de ${pares.length}`, M, y + 2);
      font(21, "bold"); tc(INK); const tl = split(par.modelo || `Tênis ${letra(pi)}`, CW).slice(0, 2); doc.text(tl, M, y + 10); y += 10 + (tl.length - 1) * 8 + 4;
      const det = [par.cor, par.tamanho && "Tam. " + par.tamanho, par.material].map(cl).filter(Boolean).join("  ·  ");
      if (det) { font(10, "normal"); tc(MUT); doc.text(det, M, y + 2); y += 7; }
      const ar = areasDe(par), nf = ar.reduce((n, a) => n + (a.antes ? 1 : 0) + (a.depois ? 1 : 0), 0);
      const st = [`${ar.length} área${ar.length === 1 ? "" : "s"}`, `${nf} foto${nf === 1 ? "" : "s"}`];
      const nr = ar.filter((a) => a.res === "Removido").length, na = ar.filter((a) => a.res === "Atenuado").length;
      if (nr) st.push(`${nr} resolvido${nr === 1 ? "" : "s"}`); if (na) st.push(`${na} atenuado${na === 1 ? "" : "s"}`);
      y += 1; chips(st); y += 3;
    }
    if (par.estado || (par.diag || []).length || cl(par.diagObs)) {
      sec(multi ? "Como chegou" : "Como o par chegou");
      if (par.estado) {
        font(9.5, "normal"); tc(INK); doc.text("Estado geral na entrada:", M, y + 4.2);
        const wx = M + doc.getTextWidth("Estado geral na entrada:") + 3; font(7.5, "bold");
        badge(cl(par.estado), wx + doc.getTextWidth(cl(par.estado)) + 7, y, false); y += 10;
      }
      if ((par.diag || []).length) { label("Pontos identificados", M, y + 2); y += 5; chips(par.diag); }
      if (cl(par.diagObs)) { font(9.5, "normal"); tc(INK); const l = split(par.diagObs, CW); ensure(l.length * 4.6 + 4); font(9.5, "normal"); tc(INK); doc.text(l, M, y + 3.5); y += l.length * 4.6 + 3; }
      y += 4;
    }
    const areas = areasDe(par);
    if (!areas.length) return;
    sec("Área por área", 100);
    areas.forEach((a, i) => {
      font(9.5, "normal");
      const pl = a.procs && a.procs.length ? split(a.procs.join("  ·  "), CW) : [];
      const nl = cl(a.nota) ? split(a.nota, CW) : [];
      const hasPh = a.antes || a.depois;
      ensure(9 + (hasPh ? ph + 5 : 0) + (pl.length ? 7 + pl.length * 4.4 : 0) + (nl.length ? 7 + nl.length * 4.4 : 0) + 6);
      font(12, "bold"); tc(INK); doc.text(cl(a.nome), M, y + 4.6);
      if (a.res) badge(cl(RESL[a.res] || a.res), W - M, y, a.res === "Removido");
      y += 9;
      if (hasPh) {
        [["ANTES", a.antes], ["DEPOIS", a.depois]].forEach(([t, path], j) => {
          const x = M + j * (pw + gap), img = path && imgs[path];
          fc(PH); doc.rect(x, y, pw, ph, "F");
          if (img) { try { doc.addImage(img, "JPEG", x, y, pw, ph, undefined, "FAST"); } catch (e) { /* foto inválida */ } }
          else { font(9, "normal"); tc(MUT); doc.text("Sem foto", x + pw / 2, y + ph / 2, { align: "center" }); }
          font(6.8, "bold"); const tw = doc.getTextWidth(t) + 6; fc(j ? INK : WH); doc.rect(x + 3, y + 3, tw, 5.6, "F"); tc(j ? WH : INK);
          doc.setCharSpace(0.3); doc.text(t, x + 6, y + 6.9); doc.setCharSpace(0);
        });
        y += ph + 5;
      }
      if (pl.length) { label("O que foi feito", M, y + 1.5); y += 5; font(9.5, "normal"); tc(INK); doc.text(pl, M, y + 1); y += pl.length * 4.4 + 2; }
      if (nl.length) { label("Observação", M, y + 1.5); y += 5; font(9.5, "normal"); tc(INK); doc.text(nl, M, y + 1); y += nl.length * 4.4 + 2; }
      y += 2; dc(LINE); doc.setLineWidth(0.3); if (i < areas.length - 1) doc.line(M, y, W - M, y); y += 5;
    });
  });

  if (multi && (cl(D.limites) || cl(D.cuidados) || cl(D.msg))) { newPage(); destinos.fim = paginaAtual(); }
  if (cl(D.limites)) {
    font(9.5, "normal"); const l = split(D.limites, CW - 12), bh = l.length * 4.5 + 15;
    sec("O que o material permite", bh + 12);
    fc(WH); dc(INK); doc.setLineWidth(0.35); doc.roundedRect(M, y, CW, bh, 2.5, 2.5, "FD");
    label("Transparência sobre o resultado", M + 6, y + 6.5); font(9.5, "normal"); tc(INK); doc.text(l, M + 6, y + 12); y += bh + 8;
  }
  const cu = String(D.cuidados || "").split("\n").map(cl).filter(Boolean);
  if (cu.length) {
    font(9.5, "normal"); const items = cu.map((c) => split(c, CW - 7)), hh = items.reduce((n, l) => n + l.length * 4.4 + 2, 0);
    sec("Cuidados para manter o resultado", Math.min(hh, 60) + 12);
    items.forEach((l) => { ensure(l.length * 4.4 + 2); fc(INK); doc.circle(M + 1.4, y + 1.9, 0.9, "F"); font(9.5, "normal"); tc(INK); doc.text(l, M + 6, y + 3); y += l.length * 4.4 + 2; });
    y += 6;
  }
  if (cl(D.msg)) {
    font(11, "bold"); const l = split(D.msg, CW - 12), bh = l.length * 5 + 12; ensure(bh + 10);
    fc(INK); doc.roundedRect(M, y, CW, bh, 2.5, 2.5, "F"); font(11, "bold"); tc(WH); doc.text(l, M + 6, y + 8.5); y += bh + 6;
    if (cl(D.tecnico)) { font(8.5, "normal"); tc(MUT); doc.text("Serviço executado por " + cl(D.tecnico), M, y); }
  }
  alvos.forEach((a) => { if (destinos[a.destino]) { doc.setPage(a.page); doc.link(a.x, a.y, a.w, a.h, { pageNumber: destinos[a.destino] }); } });
  const n = doc.getNumberOfPages();
  for (let pg = 1; pg <= n; pg++) {
    doc.setPage(pg); dc(LINE); doc.setLineWidth(0.3); doc.line(M, H - 12, W - M, H - 12);
    font(7.5, "normal"); tc(MUT); doc.text("PrimeStep  ·  Premium Sneaker Care  ·  @primestepsneakers", M, H - 7.5); doc.text(`Página ${pg} de ${n}`, W - M, H - 7.5, { align: "right" });
  }
  return doc;
}

// ---------------------------------------------------------------- Tela
const S = {
  overlay: { position: "fixed", inset: 0, background: "rgba(23,20,15,.55)", zIndex: 1000, overflowY: "auto", WebkitOverflowScrolling: "touch" },
  wrap: { maxWidth: 780, margin: "0 auto", minHeight: "100%", background: "var(--paper)", fontFamily: "Inter, sans-serif", color: "var(--ink)", paddingBottom: 120 },
  head: { position: "sticky", top: 0, zIndex: 2, background: "var(--ink)", color: "var(--paper)", padding: "12px 16px", display: "flex", alignItems: "center", gap: 10 },
  card: { background: "#FFFDF8", border: "1px solid var(--paper-line)", borderRadius: 10, padding: 14, margin: "12px 12px 0" },
  h2: { fontFamily: "Manrope, Inter, sans-serif", fontSize: 17, fontWeight: 800, margin: "0 0 4px" },
  d: { fontSize: 12.5, color: "var(--muted)", margin: "0 0 12px" },
  lbl: { fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--muted)", display: "block", marginBottom: 4 },
  inp: { width: "100%", boxSizing: "border-box", fontFamily: "Inter, sans-serif", fontSize: 16, padding: "10px 11px", borderRadius: 6, border: "1px solid var(--paper-line)", background: "#fff", color: "var(--ink)" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 },
  chips: { display: "flex", flexWrap: "wrap", gap: 6 },
  btn: (on) => ({ border: `1px solid ${on ? "var(--ink)" : "var(--paper-line)"}`, background: on ? "var(--ink)" : "#fff", color: on ? "var(--paper)" : "var(--ink)", borderRadius: 99, padding: "8px 13px", minHeight: 38, fontSize: 13.5, cursor: "pointer", fontFamily: "Inter, sans-serif" }),
  acao: (prim) => ({ border: prim ? "none" : "1px solid var(--paper-line)", background: prim ? "var(--ink)" : "#fff", color: prim ? "var(--paper)" : "var(--ink)", borderRadius: 8, padding: "0 16px", minHeight: 46, fontSize: 14.5, fontWeight: 700, cursor: "pointer", fontFamily: "Inter, sans-serif", textDecoration: "none", display: "inline-flex", alignItems: "center" }),
  sub: { fontSize: 12, fontWeight: 600, color: "var(--muted)", margin: "12px 0 6px" },
};

function Chip({ on, onClick, children }) {
  return <button type="button" aria-pressed={on} onClick={onClick} style={S.btn(on)}>{children}</button>;
}
function Campo({ label, children, wide }) {
  return <label style={wide ? { gridColumn: "1 / -1" } : undefined}><span style={S.lbl}>{label}</span>{children}</label>;
}
function Adicionar({ placeholder, onAdd }) {
  const [v, setV] = useState("");
  const go = () => { if (v.trim()) { onAdd(v.trim()); setV(""); } };
  return (
    <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
      <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); go(); } }} placeholder={placeholder} style={{ ...S.inp, flex: 1, padding: "8px 10px" }} />
      <button type="button" onClick={go} style={{ ...S.acao(false), minHeight: 42, fontSize: 13 }}>Adicionar</button>
    </div>
  );
}

function Slot({ tipo, path, url, enviando, onFile, onLimpar }) {
  const dep = tipo === "depois";
  return (
    <label style={{ position: "relative", aspectRatio: "4 / 3", background: "#ECEAE4", borderRadius: 8, overflow: "hidden", display: "grid", placeItems: "center", cursor: "pointer", border: "1px dashed var(--paper-line)" }}>
      <span style={{ position: "absolute", top: 7, left: 7, zIndex: 1, fontSize: 10.5, fontWeight: 700, letterSpacing: ".06em", padding: "3px 7px", borderRadius: 3, background: dep ? "var(--ink)" : "#fff", color: dep ? "var(--paper)" : "var(--ink)" }}>{dep ? "DEPOIS" : "ANTES"}</span>
      {url ? <img alt="" src={url} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} /> : (
        <span style={{ fontSize: 13, color: "var(--muted)", textAlign: "center", padding: 8 }}>{enviando ? "Enviando…" : path ? "Carregando…" : <>Toque para<br />adicionar foto</>}</span>
      )}
      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
      {path && (
        <button type="button" aria-label="Remover foto" onClick={(e) => { e.preventDefault(); onLimpar(); }} style={{ position: "absolute", top: 4, right: 4, zIndex: 2, width: 34, height: 34, borderRadius: 99, border: "none", background: "#fff", fontSize: 18, cursor: "pointer" }}>×</button>
      )}
    </label>
  );
}

export function RelatorioModal({ supabase, pedido, nPares = 1, servicoSugerido = "", telefone = "", aviso = "", onClose, onAtualizado }) {
  const [D, setD] = useState(null);
  const [enviadoEm, setEnviadoEm] = useState(null);
  const [urls, setUrls] = useState({});
  const [enviando, setEnviando] = useState({});
  const [parIdx, setParIdx] = useState(0);
  const [status, setStatus] = useState("");
  const [erro, setErro] = useState("");
  const [pdf, setPdf] = useState(null);
  const [gerando, setGerando] = useState(false);
  const sujo = useRef(false);
  const relId = "rel-" + pedido.id;
  const base = { cliente: pedido.cliente, codigo: pedido.codigo };

  // Carrega o relatório salvo (ou cria um novo já preenchido com os dados do pedido).
  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data, error } = await supabase.from("relatorios").select("dados, enviado_em").eq("pedido_id", pedido.id).maybeSingle();
      if (!vivo) return;
      if (error) { setErro("Não consegui abrir o relatório. Confira a internet e tente de novo."); return; }
      let dados = data?.dados;
      if (!dados || !dados.pares) {
        const n = Math.max(1, nPares || 1);
        dados = { servico: servicoSugerido || "", tecnico: "", entrada: pedido.dataEntrada || "", entrega: pedido.dataEntrega || pedido.prazo || "", limites: "", cuidados: CUIDADOS, msg: MSG, pares: modelosDoTexto(pedido.tenis, n).map(novoPar) };
      }
      setD(dados); setEnviadoEm(data?.enviado_em || null);
      const paths = dados.pares.flatMap((p) => p.areas.flatMap((a) => [a.antes, a.depois])).filter(Boolean);
      if (paths.length) {
        const { data: s } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 6);
        if (vivo && s) setUrls((u) => ({ ...Object.fromEntries(s.filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl])), ...u }));
      }
    })();
    return () => { vivo = false; };
  }, [pedido.id]);

  // Salva sozinho um segundo depois de cada mudança.
  useEffect(() => {
    if (!D || !sujo.current) return;
    setStatus("Salvando…");
    const t = setTimeout(async () => {
      const { error } = await supabase.from("relatorios").upsert({ id: relId, pedido_id: pedido.id, dados: D, atualizado_em: new Date().toISOString() }, { onConflict: "pedido_id" });
      if (error) setStatus("Não salvou. Confira a internet.");
      else { sujo.current = false; setStatus("Salvo"); onAtualizado && onAtualizado(); }
    }, 1000);
    return () => clearTimeout(t);
  }, [D]);

  const upd = (fn) => { sujo.current = true; setPdf(null); setD((d) => { const c = JSON.parse(JSON.stringify(d)); fn(c); return c; }); };
  const par = D?.pares[parIdx];
  const updPar = (fn) => upd((c) => fn(c.pares[parIdx]));
  const updArea = (id, fn) => updPar((p) => { const a = p.areas.find((x) => x.id === id); if (a) fn(a); });

  async function subirFoto(area, tipo, file) {
    const chave = area.id + tipo;
    setEnviando((e) => ({ ...e, [chave]: true }));
    try {
      const blob = await prepararFoto(file);
      const path = `${pedido.id}/${rid()}${rid()}.jpg`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      setUrls((u) => ({ ...u, [path]: URL.createObjectURL(blob) }));
      const antigo = area[tipo];
      updArea(area.id, (a) => { a[tipo] = path; });
      if (antigo) supabase.storage.from(BUCKET).remove([antigo]);
    } catch (e) {
      alertar("Não consegui enviar essa foto. Tente de novo.");
    }
    setEnviando((e) => ({ ...e, [chave]: false }));
  }
  function limparFoto(area, tipo) {
    const antigo = area[tipo];
    updArea(area.id, (a) => { a[tipo] = null; });
    if (antigo) supabase.storage.from(BUCKET).remove([antigo]);
  }
  function alertar(t) { setErro(t); setTimeout(() => setErro(""), 5000); }

  const nomeArquivo = useMemo(() => {
    const s = ["PrimeStep", "Relatorio", pedido.codigo, pedido.cliente].filter(Boolean).join(" - ");
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) + ".pdf";
  }, [pedido.codigo, pedido.cliente]);

  async function gerar() {
    const paths = D.pares.flatMap((p) => p.areas.filter(temConteudo).flatMap((a) => [a.antes, a.depois])).filter(Boolean);
    if (!paths.length) { alertar("Adicione pelo menos uma foto antes de gerar o PDF."); return; }
    setGerando(true); setErro("");
    try {
      const [{ jsPDF }, imgs] = await Promise.all([
        import("jspdf"),
        Promise.all(paths.map(async (p) => {
          const { data, error } = await supabase.storage.from(BUCKET).download(p);
          return [p, error ? null : await blobParaDataURL(data)];
        })).then(Object.fromEntries),
      ]);
      const doc = montarPDF(D, base, jsPDF, imgs);
      setPdf(new File([doc.output("blob")], nomeArquivo, { type: "application/pdf" }));
    } catch (e) {
      alertar("Não consegui montar o PDF. Tente de novo.");
    }
    setGerando(false);
  }
  async function marcarEnviado() {
    const agora = new Date().toISOString();
    setEnviadoEm(agora);
    await supabase.from("relatorios").update({ enviado_em: agora }).eq("pedido_id", pedido.id);
    onAtualizado && onAtualizado();
  }
  const podeCompartilhar = pdf && typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [pdf] });
  async function compartilhar() {
    try {
      await navigator.share({ files: [pdf], title: "Relatório PrimeStep" });
      marcarEnviado();
    } catch (e) { /* cancelou */ }
  }
  function baixar() {
    const u = URL.createObjectURL(pdf), a = document.createElement("a");
    a.href = u; a.download = pdf.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    marcarEnviado();
  }
  const primeiroNome = String(pedido.cliente || "").split(" ")[0];
  const textoWhats = `Oi, ${primeiroNome}! Segue o relatório completo do seu tênis, com o antes e depois de cada detalhe e tudo o que foi feito. Qualquer dúvida é só chamar!`;

  const nFotosPar = (p) => p.areas.reduce((n, a) => n + (a.antes ? 1 : 0) + (a.depois ? 1 : 0), 0);

  return (
    <div style={S.overlay} role="dialog" aria-modal="true">
      <div style={S.wrap}>
        <div style={S.head}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, opacity: 0.7, letterSpacing: ".06em", textTransform: "uppercase" }}>Antes e depois {pedido.codigo ? "· " + pedido.codigo : ""}</div>
            <div style={{ fontFamily: "Manrope, Inter, sans-serif", fontWeight: 800, fontSize: 17, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pedido.cliente}</div>
          </div>
          <span style={{ fontSize: 12, opacity: 0.75 }}>{status}</span>
          <button type="button" onClick={onClose} style={{ background: "none", border: "1px solid rgba(255,255,255,.35)", color: "var(--paper)", borderRadius: 8, minHeight: 40, padding: "0 12px", cursor: "pointer", fontWeight: 600 }}>Fechar</button>
        </div>

        {aviso && <div style={{ ...S.card, background: "var(--ink)", color: "var(--paper)", border: "none" }}>{aviso}</div>}
        {enviadoEm && <div style={{ ...S.card, fontSize: 13, borderColor: "var(--green)", color: "var(--green)", fontWeight: 600 }}>Relatório já enviado em {new Date(enviadoEm).toLocaleDateString("pt-BR")}. Se mudar algo, gere e envie de novo.</div>}
        {!D && !erro && <div style={{ ...S.card, color: "var(--muted)" }}>Abrindo relatório…</div>}

        {D && (
          <>
            <div style={S.card}>
              <h2 style={S.h2}>Pedido</h2>
              <p style={S.d}>Já veio preenchido do sistema. Ajuste se precisar.</p>
              <div style={S.grid}>
                <Campo label="Serviço contratado" wide><input style={S.inp} value={D.servico} onChange={(e) => upd((c) => { c.servico = e.target.value; })} /></Campo>
                <Campo label="Entrada"><input type="date" style={S.inp} value={D.entrada || ""} onChange={(e) => upd((c) => { c.entrada = e.target.value; })} /></Campo>
                <Campo label="Entrega"><input type="date" style={S.inp} value={D.entrega || ""} onChange={(e) => upd((c) => { c.entrega = e.target.value; })} /></Campo>
                <Campo label="Responsável"><input style={S.inp} value={D.tecnico} placeholder="Quem fez" onChange={(e) => upd((c) => { c.tecnico = e.target.value; })} /></Campo>
              </div>
            </div>

            {/* Abas dos pares */}
            <div style={{ ...S.card, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {D.pares.map((p, i) => (
                <Chip key={p.id} on={i === parIdx} onClick={() => setParIdx(i)}>Tênis {String.fromCharCode(65 + (i % 26))}{p.modelo ? ` · ${p.modelo.slice(0, 18)}` : ""} ({nFotosPar(p)} fotos)</Chip>
              ))}
              <button type="button" onClick={() => { upd((c) => { c.pares.push(novoPar("")); }); setParIdx(D.pares.length); }} style={{ ...S.btn(false), borderStyle: "dashed" }}>+ Tênis</button>
              {D.pares.length > 1 && (
                <button type="button" onClick={() => { const i = parIdx; upd((c) => { c.pares.splice(i, 1); }); setParIdx(0); }} style={{ ...S.btn(false), color: "var(--rust)", borderColor: "transparent" }}>Remover este tênis</button>
              )}
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>Tênis {String.fromCharCode(65 + (parIdx % 26))}</h2>
              <div style={S.grid}>
                <Campo label="Modelo" wide><input style={S.inp} value={par.modelo} placeholder="Ex.: Air Jordan 1 Mid" onChange={(e) => updPar((p) => { p.modelo = e.target.value; })} /></Campo>
                <Campo label="Cor"><input style={S.inp} value={par.cor} onChange={(e) => updPar((p) => { p.cor = e.target.value; })} /></Campo>
                <Campo label="Tamanho"><input style={S.inp} inputMode="numeric" value={par.tamanho} onChange={(e) => updPar((p) => { p.tamanho = e.target.value; })} /></Campo>
                <Campo label="Material"><input style={S.inp} list="rel-mats" value={par.material} onChange={(e) => updPar((p) => { p.material = e.target.value; })} /></Campo>
              </div>
              <datalist id="rel-mats">{MATERIAIS.map((m) => <option key={m}>{m}</option>)}</datalist>
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>Como chegou</h2>
              <p style={S.d}>O diagnóstico de entrada. É o que justifica o resultado lá na frente.</p>
              <span style={S.lbl}>Estado geral</span>
              <div style={{ ...S.chips, marginBottom: 12 }}>
                {ESTADOS.map((e) => <Chip key={e} on={par.estado === e} onClick={() => updPar((p) => { p.estado = p.estado === e ? "" : e; })}>{e}</Chip>)}
              </div>
              <span style={S.lbl}>Pontos identificados</span>
              <div style={S.chips}>
                {par.diagOpts.map((t) => <Chip key={t} on={par.diag.includes(t)} onClick={() => updPar((p) => { p.diag = p.diag.includes(t) ? p.diag.filter((x) => x !== t) : [...p.diag, t]; })}>{t}</Chip>)}
              </div>
              <Adicionar placeholder="Outro ponto" onAdd={(v) => updPar((p) => { if (!p.diagOpts.includes(v)) p.diagOpts.push(v); if (!p.diag.includes(v)) p.diag.push(v); })} />
              <label style={{ display: "block", marginTop: 12 }}>
                <span style={S.lbl}>Observações da entrada</span>
                <textarea style={{ ...S.inp, minHeight: 70, resize: "vertical" }} value={par.diagObs} placeholder="Ex.: mancha escura na lateral interna do pé direito." onChange={(e) => updPar((p) => { p.diagObs = e.target.value; })} />
              </label>
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>Área por área</h2>
              <p style={S.d}>Áreas sem foto e sem marcação ficam fora do PDF. Use “Adicionar detalhe” para closes, como uma mancha específica.</p>
              {par.areas.map((a) => (
                <div key={a.id} style={{ border: "1px solid var(--paper-line)", borderRadius: 10, padding: 12, marginBottom: 10, background: "#fff" }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10 }}>
                    <input value={a.nome} aria-label="Nome da área" onChange={(e) => updArea(a.id, (x) => { x.nome = e.target.value; })} style={{ flex: 1, minWidth: 0, border: "none", fontFamily: "Manrope, Inter, sans-serif", fontWeight: 800, fontSize: 16, padding: "4px 0", background: "transparent", color: "var(--ink)" }} />
                    <button type="button" onClick={() => { [a.antes, a.depois].filter(Boolean).length && supabase.storage.from(BUCKET).remove([a.antes, a.depois].filter(Boolean)); updPar((p) => { p.areas = p.areas.filter((x) => x.id !== a.id); }); }} style={{ border: "none", background: "none", color: "var(--muted)", fontSize: 12.5, minHeight: 40, cursor: "pointer" }}>Remover</button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 8 }}>
                    {["antes", "depois"].map((t) => (
                      <Slot key={t} tipo={t} path={a[t]} url={a[t] && urls[a[t]]} enviando={enviando[a.id + t]} onFile={(f) => subirFoto(a, t, f)} onLimpar={() => limparFoto(a, t)} />
                    ))}
                  </div>
                  <div style={S.sub}>O que foi feito</div>
                  <div style={S.chips}>
                    {a.opts.map((t) => <Chip key={t} on={a.procs.includes(t)} onClick={() => updArea(a.id, (x) => { x.procs = x.procs.includes(t) ? x.procs.filter((y) => y !== t) : [...x.procs, t]; })}>{t}</Chip>)}
                  </div>
                  <Adicionar placeholder="Outro procedimento" onAdd={(v) => updArea(a.id, (x) => { if (!x.opts.includes(v)) x.opts.push(v); if (!x.procs.includes(v)) x.procs.push(v); })} />
                  <div style={S.sub}>Resultado</div>
                  <div style={S.chips}>
                    {RES.map(([k, l]) => <Chip key={k} on={a.res === k} onClick={() => updArea(a.id, (x) => { x.res = x.res === k ? "" : k; })}>{l}</Chip>)}
                  </div>
                  <div style={S.sub}>Observação para o cliente</div>
                  <textarea style={{ ...S.inp, minHeight: 60, resize: "vertical" }} value={a.nota} placeholder="Opcional." onChange={(e) => updArea(a.id, (x) => { x.nota = e.target.value; })} />
                </div>
              ))}
              <Adicionar placeholder="Ex.: Close da mancha no bico" onAdd={(v) => updPar((p) => { p.areas.push(novaArea(v, "cab")); })} />
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>O que o material permite</h2>
              <p style={S.d}>Seja transparente sobre o que não saiu e por quê. Toque numa frase pronta para inserir.</p>
              <div style={S.chips}>
                {LIM.map(([n, t]) => <Chip key={n} on={(D.limites || "").includes(t)} onClick={() => upd((c) => { if (!(c.limites || "").includes(t)) c.limites = ((c.limites || "").trim() ? c.limites.trim() + "\n" : "") + t; })}>+ {n}</Chip>)}
              </div>
              <textarea style={{ ...S.inp, minHeight: 100, marginTop: 10, resize: "vertical" }} value={D.limites} placeholder="Explique os limites deste par, se houver." onChange={(e) => upd((c) => { c.limites = e.target.value; })} />
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>Cuidados e fechamento</h2>
              <span style={S.lbl}>Cuidados (um por linha)</span>
              <textarea style={{ ...S.inp, minHeight: 110, resize: "vertical" }} value={D.cuidados} onChange={(e) => upd((c) => { c.cuidados = e.target.value; })} />
              <span style={{ ...S.lbl, marginTop: 10 }}>Mensagem final</span>
              <textarea style={{ ...S.inp, minHeight: 70, resize: "vertical" }} value={D.msg} onChange={(e) => upd((c) => { c.msg = e.target.value; })} />
            </div>
          </>
        )}

        {erro && <div style={{ ...S.card, borderColor: "var(--rust)", color: "var(--rust)", fontWeight: 600 }}>{erro}</div>}
      </div>

      {D && (
        <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 1001, fontFamily: "Inter, sans-serif", background: "#FFFDF8", borderTop: "1px solid var(--paper-line)", padding: "10px 12px calc(10px + env(safe-area-inset-bottom))" }}>
          <div style={{ maxWidth: 780, margin: "0 auto", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {!pdf ? (
              <button type="button" onClick={gerar} disabled={gerando} style={{ ...S.acao(true), opacity: gerando ? 0.6 : 1 }}>{gerando ? "Montando PDF…" : "Gerar PDF"}</button>
            ) : (
              <>
                {podeCompartilhar && <button type="button" onClick={compartilhar} style={{ ...S.acao(true), background: "#1DA851" }}>Enviar PDF (WhatsApp)</button>}
                <button type="button" onClick={baixar} style={S.acao(!podeCompartilhar)}>Baixar PDF</button>
                {telefone && <a href={`https://wa.me/${telefone}?text=${encodeURIComponent(textoWhats)}`} target="_blank" rel="noreferrer" style={S.acao(false)}>Abrir conversa</a>}
              </>
            )}
            <span style={{ fontSize: 12, color: "var(--muted)", flex: "1 1 160px" }}>
              {pdf ? (podeCompartilhar ? "Toque em Enviar e escolha o WhatsApp do cliente." : "Baixe e anexe na conversa do cliente.") : "Tudo fica salvo sozinho. Pode fechar e voltar depois."}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
