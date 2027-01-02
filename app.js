"use strict";
const MARKER = "833033", PROJECT = "628476";
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NUM = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr = n => NUM.format(Math.round(n));
const F_DAY = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" });
const F_WD = new Intl.DateTimeFormat("en-IN", { weekday: "long" });
const F_DM = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const F_W = new Intl.DateTimeFormat("en-IN", { weekday: "short" });
const F_MON = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" });
const DAYMS = 864e5;
const dt = s => new Date(s + "T00:00:00");
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (s, n) => iso(new Date(dt(s).getTime() + n * DAYMS + 3600e3));
const fmtDay = s => F_DAY.format(dt(s)).replace(",", "");
const dur = m => m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : "";
const stops = n => n ? `${n} stop${n > 1 ? "s" : ""}` : "Non-stop";
function ago(s) {
  const m = Math.max(0, Math.round((Date.now() - new Date(s)) / 6e4));
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? (h === 1 ? "1 hour ago" : `${h} hours ago`) : `${Math.floor(h / 24)} days ago`;
}
const aff = t => `https://tp.media/r?marker=${MARKER}&trs=${PROJECT}&p=4114&campaign_id=100&u=${encodeURIComponent(t)}`;
const gLink = tfs => `https://www.google.com/travel/flights/search?tfs=${tfs}&hl=en-IN&curr=INR`;
const bookLink = (r, pax) => r.g ? gLink(r.g) : avLink(r.s, pax);
const avLink = (path, pax = 1) => aff(`https://www.aviasales.com${path.replace(/\d$/, String(pax))}?currency=inr&marker=${MARKER}`);
const getJSON = u => fetch(u).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });

let DEALS = [], LOWS = [], PLACES = {}, ORIGINS = {}, UPDATED = "";
const city = c => PLACES[c]?.city || c;

/* ---------- compare sites: the same route + date on each site ---------- */
const ddmmyyyy = s => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };
const SITES = [
  ["MakeMyTrip", q => `https://www.makemytrip.com/flight/search?itinerary=${q.from}-${q.to}-${ddmmyyyy(q.date)}${q.ret ? `_${q.to}-${q.from}-${ddmmyyyy(q.ret)}` : ""}&tripType=${q.ret ? "R" : "O"}&paxType=A-${q.pax}_C-0_I-0&intl=${q.intl}&cabinClass=E`],
  ["ixigo", q => `https://www.ixigo.com/search/result/flight?from=${q.from}&to=${q.to}&date=${q.date.split("-").reverse().join("")}${q.ret ? `&returnDate=${q.ret.split("-").reverse().join("")}` : ""}&adults=${q.pax}&children=0&infants=0&class=e&source=Search%20Form`],
  ["Goibibo", q => `https://www.goibibo.com/flights/air-${q.from}-${q.to}-${q.date.replaceAll("-", "")}-${q.ret ? q.ret.replaceAll("-", "") : ""}-${q.pax}-0-0-E-${q.intl ? "I" : "D"}/`],
  ["Cleartrip", q => `https://www.cleartrip.com/flights/results?adults=${q.pax}&childs=0&infants=0&class=Economy&depart_date=${ddmmyyyy(q.date)}${q.ret ? `&return_date=${ddmmyyyy(q.ret)}` : ""}&from=${q.from}&to=${q.to}&intl=${q.intl ? "y" : "n"}`],
  ["EaseMyTrip", q => `https://flight.easemytrip.com/FlightList/Index?srch=${q.from}-${encodeURIComponent(city(q.from))}-India|${q.to}-${encodeURIComponent(city(q.to))}-${encodeURIComponent(PLACES[q.to]?.country || "India")}|${ddmmyyyy(q.date)}&px=${q.pax}-0-0&cbn=0&ar=undefined&isow=${q.ret ? "false" : "true"}&isdm=${q.intl ? "false" : "true"}`],
  ["Yatra", q => `https://flight.yatra.com/air-search-ui/${q.intl ? "int2" : "dom2"}/trigger?type=${q.ret ? "R" : "O"}&viewName=normal&flexi=0&noOfSegments=${q.ret ? 2 : 1}&origin=${q.from}&originCountry=IN&destination=${q.to}&destinationCountry=${q.intl ? "" : "IN"}&flight_depart_date=${ddmmyyyy(q.date)}${q.ret ? `&arrivalDate=${ddmmyyyy(q.ret)}` : ""}&ADT=${q.pax}&CHD=0&INF=0&class=Economy`],
  ["Expedia", q => `https://www.expedia.co.in/Flights-Search?leg1=from:${q.from},to:${q.to},departure:${ddmmyyyy(q.date)}TANYT${q.ret ? `&leg2=from:${q.to},to:${q.from},departure:${ddmmyyyy(q.ret)}TANYT` : ""}&passengers=adults:${q.pax}&trip=${q.ret ? "roundtrip" : "oneway"}&mode=search`],
  ["Akbar Travels", () => `https://www.akbartravels.com/in/?lan=en`],
];
// EarnKaro links (made in the EarnKaro app, one per site). Bank offer cards open these so the
// booking earns commission. Sites without a link open their own offer page.
const EK = {
  // "EaseMyTrip": "https://ekaro.in/...",
};
let OFFERS = [];
// Cuelinks (channel 346845): wraps any shop link so bookings earn commission once that shop's
// campaign is active on the channel; untracked shops simply pass through to the same page.
const CL = u => `https://linksredirect.com/?cid=346845&source=linkkit&url=${encodeURIComponent(u)}`;
const EXT = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3h7v7M13 3 4 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

/* ---------- search box ---------- */
const picked = { from: "", to: "" };
const routeCache = {};
const loadOrigin = o => routeCache[o] ??= getJSON(`data/r/${o}.json`).catch(() => ({}));
const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function matches(pool, q) {
  q = norm(q.trim().replace(/\s*\([A-Z]{3}\)$/i, ""));
  if (!q) return [];
  const score = c => {
    const p = PLACES[c] || {}, ct = norm(p.city || ""), nm = norm(p.name || ""), co = norm(p.country || "");
    if (c.toLowerCase() === q) return 0;
    if (ct.startsWith(q)) return 1;
    if (ct.includes(q) || nm.includes(q)) return 2;
    if (co.startsWith(q)) return 3;
    return 9;
  };
  return pool.map(c => [score(c), c]).filter(x => x[0] < 9)
    .sort((a, b) => a[0] - b[0] || city(a[1]).localeCompare(city(b[1]))).slice(0, 8).map(x => x[1]);
}
function setCity(key, c) {
  picked[key] = c || "";
  $("#s-" + key).value = c ? city(c) : "";
  $("#sub-" + key).textContent = c ? `${c}, ${PLACES[c]?.name || ""}` : (key === "from" ? "Where are you starting?" : "Where to?");
  if (key === "from" && c) loadOrigin(c);
}
function setupField(key) {
  const inp = $("#s-" + key), ul = $("#sugg-" + key);
  let act = -1;
  const pool = () => key === "from" ? Object.keys(ORIGINS)
    : (picked.from ? ORIGINS[picked.from] || [] : [...new Set(Object.values(ORIGINS).flat())]);
  const close = () => { ul.innerHTML = ""; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); };
  const draw = () => {
    const m = matches(pool(), inp.value);
    act = -1;
    ul.innerHTML = m.map((c, i) => `<li id="${key}-o${i}" role="option" aria-selected="false" data-c="${c}"><b>${esc(city(c))}${PLACES[c]?.intl ? `, ${esc(PLACES[c].country)}` : ""}</b><small>${esc(PLACES[c]?.name || "")}</small><span class="code">${c}</span></li>`).join("");
    inp.setAttribute("aria-expanded", m.length ? "true" : "false");
  };
  const choose = c => { setCity(key, c); close(); $("#form-msg").textContent = ""; if (key === "from" && !picked.to) $("#s-to").focus(); };
  inp.addEventListener("input", () => { picked[key] = ""; draw(); });
  inp.addEventListener("focus", () => inp.select());
  inp.addEventListener("keydown", e => {
    const lis = [...ul.children];
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && lis.length) {
      e.preventDefault();
      act = (act + (e.key === "ArrowDown" ? 1 : -1) + lis.length) % lis.length;
      lis.forEach((l, i) => l.setAttribute("aria-selected", i === act));
      inp.setAttribute("aria-activedescendant", lis[act].id);
    } else if (e.key === "Enter" && lis.length) { e.preventDefault(); choose(lis[Math.max(act, 0)].dataset.c); }
    else if (e.key === "Escape") close();
  });
  inp.addEventListener("blur", () => setTimeout(() => {
    if (!picked[key] && inp.value.trim()) { const m = matches(pool(), inp.value); if (m.length) setCity(key, m[0]); }
    close();
  }, 150));
  ul.addEventListener("mousedown", e => { const li = e.target.closest("li"); if (li) { e.preventDefault(); choose(li.dataset.c); } });
}
setupField("from"); setupField("to");
$("#swap").onclick = () => { const f = picked.from, t = picked.to; setCity("from", t); setCity("to", f); };

const today = iso(new Date());
const dateInp = $("#s-date"), retInp = $("#s-ret");
dateInp.min = retInp.min = addDays(today, 1);
const showWd = () => { $("#sub-date").textContent = dateInp.value ? F_WD.format(dt(dateInp.value)) : ""; };
dateInp.value = addDays(today, 7); showWd();
dateInp.addEventListener("change", () => { showWd(); retInp.min = dateInp.value; if (retInp.value && retInp.value < dateInp.value) retInp.value = ""; });
const isRound = () => $('input[name="trip"]:checked').value === "R";
$$('input[name="trip"]').forEach(r => r.onchange = () => {
  $("#cell-ret").hidden = !isRound();
  if (isRound() && !retInp.value) retInp.value = addDays(dateInp.value || addDays(today, 7), 3);
});

/* ---------- results ---------- */
const S = { rows: [], date: "", sort: "price", nonstop: false, airlines: new Set() };
const query = () => ({ from: picked.from, to: picked.to, date: S.date || dateInp.value, pax: +$("#s-pax").value,
  ret: isRound() ? retInp.value : "", intl: !!PLACES[picked.to]?.intl });
function arrival(r) {
  if (!r.time || !r.duration) return null;
  const [h, m] = r.time.split(":").map(Number);
  const t = h * 60 + m + r.duration;
  return { time: `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`, plus: Math.floor(t / 1440) };
}
const logo = r => r.airline
  ? `<img class="logo" src="https://pics.avs.io/80/80/${esc(r.airline)}.png" alt="" width="40" height="40" loading="lazy" data-code="${esc(r.airline)}">`
  : `<span class="logo code" aria-hidden="true">Air</span>`;
// Airlines without a logo get a code badge instead of a broken image.
document.addEventListener("error", e => {
  const img = e.target;
  if (img.tagName === "IMG" && img.classList.contains("logo")) {
    const s = document.createElement("span"); s.className = "logo code"; s.textContent = img.dataset.code || ""; img.replaceWith(s);
  } else if (img.tagName === "IMG" && img.closest(".fchip")) img.remove();
}, true);

function renderDays() {
  const start = [addDays(today, 1), addDays(S.date, -7)].sort().pop();
  const days = Array.from({ length: 15 }, (_, i) => addDays(start, i));
  const mins = days.map(d => Math.min(...S.rows.filter(r => r.date === d).map(r => r.price)));
  const best = Math.min(...mins.filter(Number.isFinite));
  $("#days").innerHTML = days.map((d, i) => {
    const has = Number.isFinite(mins[i]);
    return `<button type="button" class="day${has && mins[i] === best ? " low" : ""}" data-d="${d}" aria-pressed="${d === S.date}" aria-label="${fmtDay(d)}, ${has ? `from ${inr(mins[i])}` : "no saved fare"}">
      <b>${F_W.format(dt(d))} ${F_DM.format(dt(d))}</b><span class="${has ? "" : "none"}">${has ? inr(mins[i]) : "No fare yet"}</span></button>`;
  }).join("");
  $$(".day").forEach(b => b.onclick = () => { S.date = dateInp.value = b.dataset.d; showWd(); renderResults(); syncURL(); });
  const on = $(".day[aria-pressed=true]");
  if (on) $("#days").scrollLeft = on.offsetLeft - $("#days").clientWidth / 2 + on.clientWidth / 2;
}

function renderResults() {
  const q = query();
  // Fares on the chosen day first, then the nearest days, up to 10, then sorted.
  let list = S.rows.map(r => ({ ...r, gap: Math.round((dt(r.date) - dt(S.date)) / DAYMS) }))
    .filter(r => (!S.nonstop || !r.stops) && (!S.airlines.size || S.airlines.has(r.airline)));
  list.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap) || a.price - b.price);
  list = list.slice(0, 10);
  const exact = list.filter(r => r.gap === 0).length;
  const byPrice = (a, b) => a.price - b.price;
  const byDur = (a, b) => (a.duration || 9e9) - (b.duration || 9e9);
  const byTime = (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time);
  const cmp = { price: byPrice, dur: byDur, time: byTime }[S.sort];
  list.sort((a, b) => (a.gap === 0) === (b.gap === 0) ? cmp(a, b) : (a.gap === 0 ? -1 : 1));

  const cheapest = Math.min(...list.map(r => r.price));
  const fastest = [...list].sort(byDur)[0];
  $("#sort-price").textContent = list.length ? inr(cheapest) : "";
  $("#sort-dur").textContent = fastest?.duration ? dur(fastest.duration) : "";
  $("#sort-time").textContent = list.length ? [...list].sort(byTime)[0].time : "";

  $("#res-title").textContent = `${city(q.from)} to ${city(q.to)}`;
  $("#res-sub").textContent = `${fmtDay(S.date)}, ${q.pax} adult${q.pax > 1 ? "s" : ""}, ${q.ret ? `return ${fmtDay(q.ret)}` : "one way"}`;
  const gapLabel = g => `${fmtDay(addDays(S.date, g))}, ${Math.abs(g)} day${Math.abs(g) > 1 ? "s" : ""} ${g > 0 ? "later" : "earlier"}`;

  $("#flights").innerHTML = list.length ? list.map(r => {
    const a = arrival(r);
    return `<li class="fl${r.price === cheapest ? " cheapest" : ""}">
      <div class="al">${logo(r)}<div><b>${esc(r.airline_name)}</b><small>${r.gap ? esc(gapLabel(r.gap)) : r.g ? `${esc(r.fl || "")}${r.fl ? ", " : ""}checked on Google Flights` : `Sold by ${esc(r.gate)}`}</small></div></div>
      <div class="times">
        <div class="t">${esc(r.time)}<small>${esc(q.from)}</small></div>
        <div class="leg">${dur(r.duration)}<i class="${r.stops ? "stop" : ""}"></i><span class="${r.stops ? "" : "ns"}">${stops(r.stops)}</span></div>
        <div class="t arr">${a ? `${a.time}${a.plus ? `<sup>+${a.plus}</sup>` : ""}` : "--:--"}<small>${esc(q.to)}</small></div>
      </div>
      <div class="buy">
        ${r.price === cheapest ? `<span class="tag">Cheapest here</span>` : ""}
        <div class="fare">${inr(r.price * q.pax)}<small>${q.pax > 1 ? `${inr(r.price)} per adult` : "per adult"}</small></div>
        <a class="book" href="${esc(bookLink(r, q.pax))}" target="_blank" rel="noopener${r.g ? "" : " sponsored"}">${r.g ? "See sellers" : "Book"}</a>
      </div>
    </li>`;
  }).join("") : `<li class="empty">We haven't seen recent fares on this route${S.nonstop || S.airlines.size ? " with these filters" : ""}. Check the live price on the sites listed here.</li>`;

  $("#res-note").textContent = list.length
    ? `${exact ? `${exact} fare${exact > 1 ? "s" : ""} on your date${list.length > exact ? ", then the nearest days" : ""}` : "No saved fares on your date, so these are the nearest days"}. ${S.rows.some(r => r.g && r.gap === 0) ? "Fares marked Google Flights were checked in the last few hours. See sellers shows which site sells each flight cheapest." : "These are fares travellers saw recently."} Compare the live price on the sites listed here before you book.`
    : "";

  const als = [...new Map(S.rows.filter(r => r.airline).map(r => [r.airline, r.airline_name])).entries()].slice(0, 8);
  $("#filters").innerHTML = `<button type="button" class="fchip" data-f="ns" aria-pressed="${S.nonstop}">Non-stop only</button>` +
    als.map(([c, n]) => `<button type="button" class="fchip" data-al="${esc(c)}" aria-pressed="${S.airlines.has(c)}"><img src="https://pics.avs.io/40/40/${esc(c)}.png" alt="" width="18" height="18">${esc(n)}</button>`).join("");
  $$(".fchip").forEach(b => b.onclick = () => {
    if (b.dataset.f) S.nonstop = !S.nonstop;
    else S.airlines.has(b.dataset.al) ? S.airlines.delete(b.dataset.al) : S.airlines.add(b.dataset.al);
    renderResults();
  });

  renderOffers(q);
  $("#sites").innerHTML = SITES.map(([n, f]) => `<a class="site" href="${esc(CL(f(q)))}" target="_blank" rel="noopener sponsored">${n}${EXT}</a>`).join("");
  renderDays();
}
$$(".sort").forEach(b => b.onclick = () => {
  S.sort = b.dataset.sort;
  $$(".sort").forEach(x => x.setAttribute("aria-pressed", x === b));
  renderResults();
});

async function runSearch(scroll = true) {
  const msg = $("#form-msg");
  if (!picked.from) { msg.textContent = "Choose where you're flying from in the list."; $("#s-from").focus(); return; }
  if (!picked.to) { msg.textContent = "Choose where you're flying to in the list."; $("#s-to").focus(); return; }
  if (picked.from === picked.to) { msg.textContent = "From and To are the same city. Pick a different destination."; $("#s-to").focus(); return; }
  if (!dateInp.value) { msg.textContent = "Pick a departure date."; dateInp.focus(); return; }
  msg.textContent = "";
  const btn = $(".go"); btn.textContent = "Searching…"; btn.disabled = true;
  const data = await loadOrigin(picked.from);
  btn.textContent = "Search flights"; btn.disabled = false;
  Object.assign(S, { rows: (data[picked.to] || []).slice(), date: dateInp.value, nonstop: false, airlines: new Set() });
  $("#results").hidden = false;
  renderResults();
  syncURL();
  if (scroll) { $("#results").scrollIntoView({ block: "start" }); $("#res-title").focus({ preventScroll: true }); }
}
$("#search-box").onsubmit = e => { e.preventDefault(); runSearch(); };

/* ---------- bank offers ---------- */
const F_TILL = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const FOREIGN_AIRLINE = /(airlines?|airways|berhad|scoot|qantas|saudia|air canada|air france|emirates|etihad|lufthansa)\b/i;
const OUR_AIRLINE = /(indigo|air india|akasa|spicejet|alliance|fly91|star air)/i;
let ofAll = false;
const ofBank = () => $("#of-bank").value;
function offersFor(q) {
  const today = iso(new Date());
  return OFFERS.filter(o => (!o.valid || o.valid >= today)
    && (q.intl || (!o.intl && !(FOREIGN_AIRLINE.test(o.title) && !OUR_AIRLINE.test(o.title))))
    && (!ofBank() || o.bank === ofBank()));
}
const ofScore = o => (o.cap || 0) + (o.pct || 0) * 300 - (FOREIGN_AIRLINE.test(o.title) || OUR_AIRLINE.test(o.title) ? 5000 : 0);
function renderOffers(q) {
  const box = $("#offers");
  if (!OFFERS.length) { box.hidden = true; return; }
  box.hidden = false;
  let list = offersFor(q).sort((a, b) => ofScore(b) - ofScore(a));
  const total = list.length;
  if (!ofBank()) {   // any bank: the best offers, at most two per site
    const per = {};
    list = list.filter(o => (per[o.site] = (per[o.site] || 0) + 1) <= 2);
  }
  const shown = ofAll ? list : list.slice(0, 6);
  $("#of-count").textContent = total ? `${total} on ${new Set(offersFor(q).map(o => o.site)).size} sites` : "";
  $("#oflist").innerHTML = shown.length ? shown.map(o => `<li><a href="${esc(EK[o.site] || CL(o.url))}" target="_blank" rel="noopener sponsored">
      <span class="ofsite">${esc(o.site)}<span>${esc(o.bank)}, ${esc(o.pay === "EMI" || o.pay === "UPI" ? o.pay : o.pay.toLowerCase())}</span></span>
      <span class="oft">${esc(o.title.replace(/\*/g, ""))}</span>
      ${o.code || o.valid ? `<span class="ofmeta">${o.code ? `<code translate="no">${esc(o.code)}</code>` : ""}${o.valid ? `Till ${F_TILL.format(dt(o.valid))}` : ""}</span>` : ""}
    </a></li>`).join("")
    : `<li class="empty">No offers for ${esc(ofBank())} cards on ${q.intl ? "international" : "domestic"} flights right now.</li>`;
  const more = $("#ofmore");
  more.hidden = list.length <= 6;
  more.textContent = ofAll ? "Show fewer" : `Show all ${list.length}`;
  $("#ofnote").textContent = "Each site has its own terms: minimum booking, card type and convenience fee. Apply the code on their payment page.";
}
$("#ofmore").onclick = () => { ofAll = !ofAll; renderOffers(query()); };
$("#of-bank").onchange = e => { ofAll = false; try { localStorage.setItem("raahi-bank", e.target.value); } catch {} renderOffers(query()); };
if (matchMedia("(max-width: 900px)").matches) $("#offers").open = false;

/* ---------- popular routes ---------- */
const POPULAR = [["DEL", "BOM"], ["BOM", "GOI"], ["BLR", "DEL"], ["AMD", "DEL"], ["HYD", "BLR"], ["DEL", "DXB"], ["BOM", "BKK"], ["MAA", "SIN"]];
function renderPopular() {
  const ok = POPULAR.filter(([o, d]) => ORIGINS[o]?.includes(d));
  $("#popular").innerHTML = ok.map(([o, d]) => `<button type="button" class="pop" data-o="${o}" data-d="${d}">${esc(city(o))} to ${esc(city(d))}</button>`).join("");
  $$(".pop").forEach(b => b.onclick = () => { setCity("from", b.dataset.o); setCity("to", b.dataset.d); runSearch(); });
}

/* ---------- low fares ---------- */
const state = { scope: "all", from: "", month: "" };
const ARROW = `<svg viewBox="0 0 34 14" aria-hidden="true"><path d="M1 7h26" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/><path d="M25 1.5 33 7l-8 5.5 2-5.5z" fill="currentColor"/></svg>`;
const routeHref = d => `./?from=${d.from}&to=${d.to}&date=${d.date}`;
function ticket(d, i) {
  const day = dt(d.date);
  return `<article class="tkt${i < 6 ? " new" : ""}" style="--i:${i}">
    <div class="tkt-head">
      <p class="route" translate="no" aria-label="${esc(d.from_city)} to ${esc(d.to_city)}">${esc(d.from)}${ARROW}${esc(d.to)}</p>
      <p class="cities">${esc(d.from_city)} to ${esc(d.to_city)}${d.intl ? `, ${esc(d.to_country)}` : ""}</p>
    </div>
    <time class="postmark" datetime="${d.date}"><b>${F_DM.format(day)}</b><span>${F_W.format(day)} ${esc(d.time)}</span></time>
    <p class="flight">${esc(d.airline_name)}, ${stops(d.stops).toLowerCase()}${d.duration ? `, ${dur(d.duration)}` : ""}</p>
    <div class="pay">
      <div><div class="price">${inr(d.price)}</div><span class="usual">One-way, ${d.checked ? "checked on Google Flights" : `seen ${ago(d.seen || UPDATED)}`}</span></div>
      <a class="book" href="${routeHref(d)}" data-o="${d.from}" data-d="${d.to}" data-date="${d.date}">Compare</a>
    </div>
  </article>`;
}
function boardRow(d) {
  return `<li><a href="${routeHref(d)}" data-o="${d.from}" data-d="${d.to}" data-date="${d.date}">
    <span class="dest">${esc(d.to_city)} ${d.intl ? `<small>${esc(d.to_country)}</small>` : ""}</span>
    <span class="bp">${inr(d.price)}</span>
    <span class="det">From ${esc(d.from_city)}, ${fmtDay(d.date)}, ${esc(d.airline_name)}, ${stops(d.stops).toLowerCase()}</span></a></li>`;
}
function renderLow(first) {
  const keep = d => (state.scope === "all" || (state.scope === "intl") === d.intl) && (!state.from || d.from === state.from) && (!state.month || d.date.startsWith(state.month));
  const list = DEALS.filter(keep), lows = LOWS.filter(keep);
  $("#deals").innerHTML = list.length ? list.map((d, i) => ticket(d, first ? i : 99)).join("")
    : `<p class="empty">No low fares match this right now. Try "All" or another city.</p>`;
  $("#lows").innerHTML = lows.length ? lows.map(boardRow).join("") : `<li class="empty">Nothing here for this filter yet.</li>`;
}
// A low fare opens its route in the search, so people can compare before booking.
document.addEventListener("click", e => {
  const a = e.target.closest("a[data-o]");
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  e.preventDefault();
  setCity("from", a.dataset.o); setCity("to", a.dataset.d);
  if (a.dataset.date >= addDays(today, 1)) { dateInp.value = a.dataset.date; showWd(); }
  runSearch();
});
function fillFilters() {
  const all = DEALS.concat(LOWS);
  const froms = [...new Set(all.map(d => d.from))].sort((a, b) => city(a).localeCompare(city(b)));
  $("#f-from").innerHTML = `<option value="">Any city</option>` + froms.map(c => `<option value="${c}">${esc(city(c))}</option>`).join("");
  const months = [...new Set(all.map(d => d.date.slice(0, 7)))].sort();
  $("#f-month").innerHTML = `<option value="">Any month</option>` + months.map(m => `<option value="${m}">${F_MON.format(dt(m + "-01"))}</option>`).join("");
}
$$(".chip").forEach(b => b.onclick = () => { $$(".chip").forEach(x => x.setAttribute("aria-pressed", x === b)); state.scope = b.dataset.scope; renderLow(); syncURL(); });
$("#f-from").onchange = e => { state.from = e.target.value; renderLow(); syncURL(); };
$("#f-month").onchange = e => { state.month = e.target.value; renderLow(); syncURL(); };

/* ---------- URL state (shareable links) ---------- */
function syncURL() {
  const q = new URLSearchParams();
  if (!$("#results").hidden && picked.from && picked.to) {
    q.set("from", picked.from); q.set("to", picked.to); q.set("date", S.date || dateInp.value);
    if ($("#s-pax").value !== "1") q.set("pax", $("#s-pax").value);
    if (isRound() && retInp.value) q.set("ret", retInp.value);
  }
  if (state.scope !== "all") q.set("scope", state.scope);
  if (state.from) q.set("dep", state.from);
  if (state.month) q.set("month", state.month);
  const s = q.toString();
  history.replaceState(null, "", location.pathname + (s ? "?" + s : ""));
}

/* ---------- load ---------- */
$("#yr").textContent = new Date().getFullYear();
getJSON("data/offers.json").then(d => {
  OFFERS = d.offers || [];
  const banks = [...new Set(OFFERS.map(o => o.bank))].sort();
  $("#of-bank").innerHTML = `<option value="">Any bank</option>` + banks.map(b => `<option>${esc(b)}</option>`).join("");
  try { const b = localStorage.getItem("raahi-bank"); if (b && banks.includes(b)) $("#of-bank").value = b; } catch {}
  if (!$("#results").hidden) renderOffers(query());
}).catch(() => {});
Promise.all([getJSON("data/deals.json"), getJSON("data/places.json")])
  .then(([d, p]) => {
    DEALS = d.deals || []; LOWS = d.lows || []; UPDATED = d.updated;
    PLACES = p.places || {}; ORIGINS = p.origins || {};
    $("#fresh").textContent = `Checked ${ago(UPDATED)}. ${DEALS.length} low fare${DEALS.length === 1 ? "" : "s"} spotted.`;
    renderPopular(); fillFilters();
    const u = new URLSearchParams(location.search);
    if (["dom", "intl"].includes(u.get("scope"))) { state.scope = u.get("scope"); $$(".chip").forEach(x => x.setAttribute("aria-pressed", x.dataset.scope === state.scope)); }
    if (u.get("dep") && ORIGINS[u.get("dep")]) { state.from = u.get("dep"); $("#f-from").value = state.from; }
    if (u.get("month")) { state.month = u.get("month"); $("#f-month").value = state.month; }
    renderLow(true);
    const qf = (u.get("from") || "").toUpperCase(), qt = (u.get("to") || "").toUpperCase();
    if (ORIGINS[qf] && PLACES[qt]) {
      setCity("from", qf); setCity("to", qt);
      if ((u.get("date") || "") >= addDays(today, 1)) { dateInp.value = u.get("date"); showWd(); }
      if (u.get("pax")) $("#s-pax").value = u.get("pax");
      if (u.get("ret")) { $('input[name="trip"][value="R"]').checked = true; $("#cell-ret").hidden = false; retInp.value = u.get("ret"); }
      runSearch();
    }
  })
  .catch(() => { $("#deals").innerHTML = `<p class="empty">Fares didn't load. Check your connection and refresh the page.</p>`; });
