"use strict";
(() => {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return;
  const host = document.getElementById("alpha-route-panel");
  if (!host) return;
  const lang = document.documentElement.lang.split("-")[0];
  const translations = {
    ja:["経路情報共有","経路名","経路を作成","保存","削除","共有","共有を解除","元記録を追加","道情報","地点情報","上に移動","下に移動","元記録を外す","OK","取得または保存できませんでした。もう一度お試しください。","非公開の経路です。共有しても元記録の閲覧範囲は変わりません。","PROモードで新しい経路を作成できます。","ブックマークした共有先","利用できる経路がありません。","経路を削除しますか？","共有できませんでした。","表示中の地図の周辺から探す","元記録をすべて閲覧できないため、並べ替えできません。"],
    en:["Route sharing","Route name","Create route","Save","Delete","Share","Unshare","Add a source record","Road record","Place report","Move up","Move down","Remove record","Done","Could not load or save. Please try again.","Routes are private. Sharing a route does not share the source records.","To create a route, switch to PRO mode.","Bookmarked recipients","No routes available.","Delete this route?","Could not share this route.","Find records near the map center","Cannot reorder because some source records are inaccessible."],
    hi:["मार्ग साझा करना","मार्ग का नाम","मार्ग बनाएँ","सहेजें","हटाएँ","साझा करें","साझा करना बंद करें","रिकॉर्ड जोड़ें","सड़क रिकॉर्ड","स्थान रिपोर्ट","ऊपर ले जाएँ","नीचे ले जाएँ","रिकॉर्ड हटाएँ","पूरा हुआ","लोड या सहेजा नहीं जा सका। फिर कोशिश करें।","मार्ग निजी हैं। मार्ग साझा करने से मूल रिकॉर्ड साझा नहीं होते।","मार्ग बनाने के लिए PRO मोड का उपयोग करें।","बुकमार्क किए हुए उपयोगकर्ता","कोई मार्ग उपलब्ध नहीं है।","क्या यह मार्ग हटाएँ?","मार्ग साझा नहीं किया जा सका।","मानचित्र के केंद्र के पास रिकॉर्ड खोजें","कुछ मूल रिकॉर्ड उपलब्ध नहीं हैं। क्रम नहीं बदल सकते।"]
  };
  const [title,nameLabel,create,save,remove,share,unshare,add,road,place,up,down,detach,
    done,failed,privacy,proOnly,recipients,noRoutes,confirmDelete,blocked,reload,hiddenItems] =
    translations[lang] || translations.en;
  const element = (tag,text) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    return el;
  };
  const json = async (path, body) => {
    const res = await window.AuthToken.authFetch(path, body ? {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
    } : {cache:"no-store"});
    const payload = await res.json();
    if (!res.ok) throw new Error(payload.error);
    return payload;
  };
  const base = "/api/alpha-sharing/";
  const routeUrl = base + "routes";
  const key = item => item.sessionId ? "s:" + item.sessionId : "p:" + item.pointId;
  const itemName = item => (item.sessionId ? road : place) + " · " + String(item.sessionId || item.pointId).slice(0,8);
  const status = element("p");
  status.setAttribute("role","status");
  const content = element("div");
  host.append(element("summary",title),element("p",privacy),status,content);
  host.hidden = false;
  let revision = 0;
  let candidates = [];
  let busy = false;
  function button(text, fn, disabled = false) {
    const el = element("button",text);
    el.type = "button";
    el.disabled = disabled;
    el.addEventListener("click",fn);
    return el;
  }
  async function loadCandidates(userOnly) {
    if (typeof map === "undefined") return [];
    const {lat,lng} = map.getCenter();
    const params = new URLSearchParams({centerLat:lat,centerLng:lng,radiusKm:10,mine:userOnly ? "1" : "0"});
    const [records,points] = await Promise.all([json("/api/records?" + params),json("/api/road-info?" + params)]);
    return [
      ...(records.paths || []).filter(row => row.session_id).map(row => ({sessionId:row.session_id})),
      ...(points.points || []).filter(row => row.id).map(row => ({pointId:String(row.id)}))
    ];
  }
  function editor(record, peers) {
    const frame = element("section");
    const name = element("input");
    name.required = true;
    name.maxLength = 100;
    name.value = record?.name || "";
    const label = element("label",nameLabel + " ");
    label.append(name);
    const list = element("ol");
    const choices = element("select");
    choices.setAttribute("aria-label",add);
    const selected = [...(record?.items || [])];
    let modified = !record;
    const render = () => {
      list.replaceChildren();
      for (const [index,item] of selected.entries()) {
        const move = by => {
          [selected[index],selected[index+by]] = [selected[index+by],selected[index]];
          modified = true;
          render();
        };
        const row = element("li",itemName(item) + " ");
        row.append(button(up,() => move(-1),index === 0),button(down,() => move(1),index+1 === selected.length),
          button(detach,() => { selected.splice(index,1); modified=true; render(); }));
        list.append(row);
      }
      choices.replaceChildren(new Option(add,""));
      const picked = new Set(selected.map(key));
      for (const item of candidates) if (!picked.has(key(item))) choices.append(new Option(itemName(item),key(item)));
    };
    choices.onchange = () => {
      const item = candidates.find(candidate => key(candidate) === choices.value);
      if (item && selected.length < 100) { selected.push(item); modified=true; render(); }
    };
    const submit = button(record ? save : create, () => {
      if (!name.reportValidity()) return;
      if (!record && !selected.length) { status.textContent = add; choices.focus(); return; }
      void mutate({action:record ? "update" : "create",routeId:record?.id,name:name.value,
        ...(modified ? {items:selected} : {})});
    });
    frame.append(label,list,choices,submit);
    if (record?.canManage) {
      frame.append(button(remove,() => {
        if (window.confirm(confirmDelete)) void mutate({action:"delete",routeId:record.id});
      }));
      const peer = element("select");
      peer.setAttribute("aria-label",recipients);
      peer.append(new Option(recipients,""));
      for (const user of peers) peer.append(new Option(user.username || String(user.id),user.id));
      frame.append(peer,button(share,() => {
        if (peer.value) void mutate({action:"share",routeId:record.id,peerId:peer.value});
      }),button(unshare,() => {
        if (peer.value) void mutate({action:"unshare",routeId:record.id,peerId:peer.value});
      }));
    }
    render();
    return {frame, render};
  }
  async function load() {
    const id = ++revision;
    try {
      const [data,defaults,contacts] = await Promise.all([
        json(routeUrl),json(base+"defaults"),json(base+"users")
      ]);
      if (id !== revision || !host.open) return;
      const peers = (contacts.users || []).filter(user => user.bookmarked);
      const editors = data.routes.map(record => editor(record,peers));
      content.replaceChildren(button(reload,async event => {
        const trigger = event.currentTarget;
        trigger.disabled = true;
        try {
          candidates = await loadCandidates(true);
          if (id === revision) {
            editors.forEach(view => view.render());
            status.textContent = candidates.length ? done : add;
          }
        } catch { if (id === revision) status.textContent = failed; }
        finally { trigger.disabled = false; }
      }));
      if (!data.routes.length) content.append(element("p",noRoutes));
      if (defaults.is_pro) editors.push(editor(null,peers));
      else content.append(element("p",proOnly));
      for (const view of editors) content.append(view.frame);
    } catch { if (id === revision) status.textContent = failed; }
  }
  async function mutate(payload) {
    if (busy) return;
    busy = true;
    try {
      const result = await json(routeUrl,payload);
      status.textContent = result.shared === false ? blocked : done;
      await load();
    } catch (error) {
      status.textContent = error.message === "route_has_hidden_items" ? hiddenItems : failed;
    } finally { busy = false; }
  }
  host.ontoggle = () => {
    if (host.open) void load();
    else { revision += 1; candidates = []; content.replaceChildren(); status.textContent = ""; }
  };
})();
