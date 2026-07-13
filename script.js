// This app uses OpenStreetMap data through Nominatim and the Overpass API.
const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
let businesses = [];
let activeCallLead = null;
const $ = (s) => document.querySelector(s);
const body = $("#resultsBody");
const emptyState = $("#emptyState");
const STORAGE_KEY = "leadfinder-ai-lead-management";
const statuses = ["Not Called", "No Answer", "Interested", "Follow Up", "Not Interested"];
let leadManagement = loadLeadManagement();

function escapeHtml(value = "") { return String(value).replace(/[&<>'"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" })[c]); }
function websiteUrl(value) { return /^https?:\/\//i.test(value) ? value : `https://${value}`; }
function address(tags, locality) { return [tags["addr:housenumber"], tags["addr:street"], tags["addr:suburb"]].filter(Boolean).join(" ") || tags["addr:place"] || locality; }
function leadKey(business) { return `${business.osmType}-${business.id}`; }
function loadLeadManagement() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; } }
function leadRecord(business) { return leadManagement[leadKey(business)] || { status:"Not Called", notes:"", lastContacted:"", followUp:"" }; }
function saveLead(key, changes) { leadManagement[key] = { ...(leadManagement[key] || { status:"Not Called", notes:"", lastContacted:"", followUp:"" }), ...changes }; try { localStorage.setItem(STORAGE_KEY, JSON.stringify(leadManagement)); } catch { toast("Could not save lead changes in this browser."); } }
function today() { return new Date().toISOString().slice(0, 10); }

function toBusiness(element, locality) {
  const tags = element.tags || {};
  const type = { cafe:"Cafe", restaurant:"Restaurant", fast_food:"Restaurant", food_court:"Restaurant", bar:"Bar & Grill", pub:"Bar & Grill", bakery:"Bakery" }[tags.amenity] || "Restaurant";
  const rating = Number.parseFloat(tags.rating || tags["stars:rating"]);
  const reviews = Number.parseInt(tags.reviews || tags["review:count"], 10);
  return { id:element.id, osmType:element.type, name:tags.name || tags["name:en"] || "Unnamed business", area:address(tags, locality), rating:Number.isFinite(rating) ? rating : null, reviews:Number.isFinite(reviews) ? reviews : null, phone:tags.phone || tags["contact:phone"] || "—", website:tags.website || tags["contact:website"] || "", type };
}

function leadScore(b) {
  // OSM often does not include ratings, so website and contact gaps matter most.
  return Math.min(100, (b.website ? 0 : 55) + (b.phone === "—" ? 0 : 15) + (b.rating ? Math.min(15, Math.round(b.rating / 5 * 15)) : 8) + (b.reviews ? Math.min(15, Math.round(b.reviews / 30)) : 7));
}
function filteredBusinesses() {
  const min = Number($("#minRating").value), type = $("#businessType").value, status = $("#leadStatus").value;
  return businesses.filter(b => { const lead = leadRecord(b); return (!$("#noWebsite").checked || !b.website) && (min === 0 || (b.rating !== null && b.rating >= min)) && (type === "all" || type === b.type) && (status === "all" || lead.status === status); });
}
function setState(state, title, message) { body.innerHTML = ""; emptyState.hidden = state === "results"; emptyState.className = `empty-state ${state}`; $("#emptyTitle").textContent = title; $("#emptyMessage").textContent = message; }
function updateSummary() {
  const records = businesses.map(leadRecord), now = today();
  $("#totalLeads").textContent = businesses.length;
  $("#callsMade").textContent = records.filter(lead => lead.status !== "Not Called").length;
  $("#interestedLeads").textContent = records.filter(lead => lead.status === "Interested").length;
  $("#followUpsDue").textContent = records.filter(lead => lead.status === "Follow Up" && lead.followUp && lead.followUp <= now).length;
}
function render() {
  const leads = filteredBusinesses(); updateSummary(); $("#resultCount").textContent = leads.length;
  if (!leads.length) { setState("empty", businesses.length ? "No leads match these filters." : "Search a Bangalore locality to begin.", businesses.length ? "Try resetting a filter or choosing a different minimum rating." : "Try Jalahalli, Yeshwanthpur, Rajajinagar, or Indiranagar."); return; }
  emptyState.hidden = true;
  body.innerHTML = leads.map(b => { const score = leadScore(b), osm = `https://www.openstreetmap.org/${b.osmType}/${b.id}`, key = leadKey(b), lead = leadRecord(b), options = statuses.map(status => `<option ${lead.status === status ? "selected" : ""}>${status}</option>`).join(""); return `<tr><td class="business">${escapeHtml(b.name)}<small>OPENSTREETMAP DATA</small></td><td title="${escapeHtml(b.area)}">${escapeHtml(b.area)}</td><td>${b.rating === null ? "—" : `<span class="rating">${b.rating.toFixed(1)}</span>`}</td><td>${b.reviews ?? "—"}</td><td>${escapeHtml(b.phone)}</td><td>${b.website ? `<a class="website" href="${escapeHtml(websiteUrl(b.website))}" target="_blank" rel="noreferrer">Visit site</a>` : '<span class="no-website">NO WEBSITE</span>'}</td><td>${escapeHtml(b.type)}</td><td><span class="score"><span class="score-bar"><i style="width:${score}%"></i></span>${score}</span></td><td><select class="lead-field status-select" data-key="${key}" data-field="status" aria-label="Call status for ${escapeHtml(b.name)}">${options}</select></td><td><input class="lead-field note-field" data-key="${key}" data-field="notes" value="${escapeHtml(lead.notes)}" aria-label="Notes for ${escapeHtml(b.name)}" placeholder="Add note" /></td><td><input class="lead-field date-field" data-key="${key}" data-field="lastContacted" value="${lead.lastContacted}" type="date" aria-label="Last contacted date for ${escapeHtml(b.name)}" /></td><td><input class="lead-field date-field" data-key="${key}" data-field="followUp" value="${lead.followUp}" type="date" aria-label="Follow-up date for ${escapeHtml(b.name)}" /></td><td><a class="osm-link" href="${osm}" target="_blank" rel="noreferrer">View map ↗</a></td><td><div class="lead-actions"><button class="call-script-button" data-name="${escapeHtml(b.name)}" data-area="${escapeHtml(b.area)}" type="button">Call Script</button><button class="whatsapp-row-button" data-name="${escapeHtml(b.name)}" type="button">WhatsApp Follow-up</button></div></td></tr>`; }).join("");
}
function toast(message) { const e = $("#toast"); e.textContent = message; e.classList.add("show"); clearTimeout(toast.timer); toast.timer = setTimeout(() => e.classList.remove("show"), 2400); }
async function geocode(locality) {
  const params = new URLSearchParams({ q:`${locality}, Bengaluru, Karnataka, India`, format:"jsonv2", limit:"1" });
  const response = await fetch(`${NOMINATIM_URL}?${params}`, { headers:{ Accept:"application/json" } });
  if (!response.ok) throw new Error("Could not find that locality."); const places = await response.json();
  if (!places.length) throw new Error("We could not find that Bangalore locality. Try a nearby locality name."); return places[0];
}
async function fetchBusinesses(locality) {
  const place = await geocode(locality);
  const query = `[out:json][timeout:30];(nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|bar|pub|bakery)$"](around:2800,${place.lat},${place.lon}););out center tags;`;
  const response = await fetch(OVERPASS_URL, { method:"POST", headers:{ "Content-Type":"application/x-www-form-urlencoded;charset=UTF-8" }, body:new URLSearchParams({ data:query }) });
  if (!response.ok) throw new Error("OpenStreetMap search is temporarily unavailable. Please try again shortly."); const data = await response.json();
  const seen = new Set(); return data.elements.map(e => toBusiness(e, locality)).filter(b => { const key = `${b.name}|${b.area}`.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).sort((a,b) => leadScore(b) - leadScore(a));
}
async function search(event) {
  event.preventDefault(); const locality = $("#areaSearch").value.trim(); if (!locality) { toast("Enter a Bangalore locality first."); return; }
  const button = $("#searchForm button"); button.disabled = true; button.textContent = "Searching…"; businesses = []; $("#resultCount").textContent = "…"; $("#resultsSource").textContent = "OpenStreetMap search"; $("#dataNote").textContent = `Finding restaurants and cafés near ${locality}…`; setState("loading", "Searching OpenStreetMap…", `Looking for restaurants and cafés in or near ${locality}.`);
  try { businesses = await fetchBusinesses(locality); $("#dataNote").textContent = `Live data from OpenStreetMap near ${locality}. Ratings and review counts appear only when mapped in OpenStreetMap.`; if (businesses.length) render(); else { $("#resultCount").textContent = "0"; setState("empty", "No restaurant or café results found.", "Try a nearby Bangalore locality or a broader area name."); } }
  catch (error) { $("#resultCount").textContent = "0"; $("#dataNote").textContent = "Data is requested from OpenStreetMap via Overpass."; setState("error", "Could not load OpenStreetMap results.", error.message || "Please check your connection and try again."); }
  finally { button.disabled = false; button.innerHTML = 'Search leads <span aria-hidden="true">→</span>'; }
}
function callScript(name) { return `Introduction\nHi, good morning/afternoon. I’m [Your Name]. Is this ${name}?\n\nOwner or manager\nMay I please speak with the owner or manager for a quick minute?\n\nWhy I’m calling\nI build modern, mobile-friendly websites for local restaurants in Bangalore. I was looking at ${name} online and I couldn't find a dedicated website online.\n\nPermission to share\nWould it be alright if I showed you a quick demo of what your restaurant’s website could look like? It will only take two minutes.\n\nIf they say “Not interested”\nNo problem at all, I understand. Would it be okay if I send one short example on WhatsApp in case it’s useful later?\n\nIf they say “We already use Instagram”\nThat’s great—Instagram is excellent for discovery. A website can work alongside it, helping customers find your menu, location, and order details directly on Google.\n\nIf they say “Too expensive”\nI understand. I keep the setup simple for local restaurants, and I can first show you a demo with no commitment.\n\nIf they say “Send details on WhatsApp”\nAbsolutely, I’ll send a short message and demo link now. What is the best WhatsApp number to use?\n\nClose\nThanks for your time. I’ll share the details as discussed. Have a great day!`; }
function whatsappFollowUp(name) { return `Hi ${name} team, this is [Your Name]. Thanks for speaking with me. I build modern websites for local restaurants in Bangalore. I couldn't find a dedicated website online for ${name}, so I’d be happy to share a short demo of how your menu, location, and enquiries could look online. Would you like me to send it?`; }
function showCallModal(name, area) { activeCallLead = { name, area }; $("#callScriptTitle").textContent = `Call script for ${name}`; $("#callScriptLead").textContent = `A short, friendly conversation guide for calling this ${area} restaurant.`; $("#callScriptContent").textContent = callScript(name); $("#callModal").hidden = false; document.body.classList.add("modal-open"); $("#closeModalX").focus(); }
function closeCallModal() { $("#callModal").hidden = true; document.body.classList.remove("modal-open"); activeCallLead = null; }
async function copyText(text, message) { try { await navigator.clipboard.writeText(text); toast(message); } catch { toast("Copy wasn't available in this browser."); } }
function exportCsv() {
  const rows = filteredBusinesses().map(b => { const lead = leadRecord(b); return [b.name,b.area,b.rating ?? "",b.reviews ?? "",b.phone,b.website || "NO WEBSITE",b.type,leadScore(b),lead.status,lead.notes,lead.lastContacted,lead.followUp,`https://www.openstreetmap.org/${b.osmType}/${b.id}`,"OpenStreetMap"]; }); if (!rows.length) { toast("There are no results to export."); return; }
  const headers = ["Business Name","Address","Rating","Reviews","Phone","Website","Business Type","Lead Score","Call Status","Notes","Last Contacted","Follow-up Date","OpenStreetMap URL","Data Source"], csv = [headers,...rows].map(row => row.map(v => `"${String(v).replaceAll('"','""')}"`).join(",")).join("\n"), link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([csv], { type:"text/csv;charset=utf-8;" })); link.download = "leadfinder-ai-openstreetmap-leads.csv"; link.click(); URL.revokeObjectURL(link.href); toast("OpenStreetMap lead CSV exported.");
}
$("#searchForm").addEventListener("submit", search); [$("#noWebsite"),$("#minRating"),$("#businessType"),$("#leadStatus")].forEach(input => input.addEventListener("change", render)); body.addEventListener("click", event => { const callButton = event.target.closest(".call-script-button"); const whatsappButton = event.target.closest(".whatsapp-row-button"); if (callButton) showCallModal(callButton.dataset.name, callButton.dataset.area); if (whatsappButton) copyText(whatsappFollowUp(whatsappButton.dataset.name), "WhatsApp follow-up copied."); }); body.addEventListener("input", event => { const note = event.target.closest(".note-field"); if (note) saveLead(note.dataset.key, { notes:note.value }); }); body.addEventListener("change", event => { const field = event.target.closest(".lead-field"); if (!field) return; const existing = leadManagement[field.dataset.key] || { status:"Not Called", notes:"", lastContacted:"", followUp:"" }; const changes = { [field.dataset.field]: field.value }; if (field.dataset.field === "status" && field.value !== "Not Called" && !existing.lastContacted) changes.lastContacted = today(); saveLead(field.dataset.key, changes); if (field.dataset.field === "status") render(); else updateSummary(); }); $("#exportCsv").addEventListener("click", exportCsv); $("#closeModal").addEventListener("click", closeCallModal); $("#closeModalX").addEventListener("click", closeCallModal); $("#callModal").addEventListener("click", event => { if (event.target === $("#callModal")) closeCallModal(); }); $("#copyCallScript").addEventListener("click", () => { if (activeCallLead) copyText(callScript(activeCallLead.name), "Call script copied."); }); $("#copyWhatsApp").addEventListener("click", () => { if (activeCallLead) copyText(whatsappFollowUp(activeCallLead.name), "WhatsApp follow-up copied."); }); document.addEventListener("keydown", event => { if (event.key === "Escape" && !$("#callModal").hidden) closeCallModal(); }); render();
